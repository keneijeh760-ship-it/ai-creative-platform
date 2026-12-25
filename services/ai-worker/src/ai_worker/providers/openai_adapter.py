"""OpenAI adapters (brief interpretation and text-to-image).

UNVERIFIED: request/response handling follows the public API documentation and is covered by tests against
recorded-shape fakes only. It has not been exercised against the live API, so the catalogue marks these models
`verified: false` and they are only routable with `ALLOW_UNVERIFIED_MODELS=true`. Provider cost is not computed
here (no price table is assumed); usage tokens are passed through when the API reports them.
"""

import base64
import json
from typing import Any

import httpx
from pydantic import ValidationError

from ai_worker.contracts import (
    BriefInterpretation,
    DirectionProposal,
    GenerateImageInput,
    InterpretBriefInput,
    ProviderUsage,
)
from ai_worker.errors import (
    CONTENT_POLICY,
    INVALID_REQUEST,
    NOT_CONFIGURED,
    PROVIDER_TIMEOUT,
    PROVIDER_UNAVAILABLE,
    activity_error,
)
from ai_worker.providers.base import ImageResult, InterpretResult

_SIZES = {"1:1": (1024, 1024)}

_SYSTEM_PROMPT = (
    "You are the Creative Director for a creative production platform. Interpret the client's brief and propose "
    "distinct creative directions. Each direction needs a short title, a summary, visual style, mood, a palette of hex "
    "colours, composition notes, a detailed image prompt seed, and a one or two sentence rationale summary for the "
    "client. Do not include hidden reasoning. Respect every 'avoid' item. List open questions where the brief is "
    "unclear."
)

_STR = {"type": "string"}
_STR_LIST = {"type": "array", "items": _STR}
_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["interpretation", "directions"],
    "properties": {
        "interpretation": {
            "type": "object",
            "additionalProperties": False,
            "required": ["summary", "objective", "audience", "tone", "keyElements", "constraints", "openQuestions"],
            "properties": {
                "summary": _STR,
                "objective": _STR,
                "audience": _STR,
                "tone": _STR_LIST,
                "keyElements": _STR_LIST,
                "constraints": _STR_LIST,
                "openQuestions": _STR_LIST,
            },
        },
        "directions": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": [
                    "title",
                    "summary",
                    "visualStyle",
                    "mood",
                    "palette",
                    "composition",
                    "promptSeed",
                    "rationaleSummary",
                ],
                "properties": {
                    "title": _STR,
                    "summary": _STR,
                    "visualStyle": _STR,
                    "mood": _STR,
                    "palette": _STR_LIST,
                    "composition": _STR,
                    "promptSeed": _STR,
                    "rationaleSummary": _STR,
                },
            },
        },
    },
}


def _raise_for_status(res: httpx.Response) -> None:
    if res.is_success:
        return
    try:
        err = res.json().get("error") or {}
    except ValueError:
        err = {}
    code = str(err.get("code") or "")
    message = str(err.get("message") or f"OpenAI returned HTTP {res.status_code}")[:500]
    if res.status_code in (401, 403):
        raise activity_error(NOT_CONFIGURED, f"OpenAI rejected the credentials: {message}")
    if code in ("content_policy_violation", "moderation_blocked"):
        raise activity_error(CONTENT_POLICY, message)
    if res.status_code == 429 or res.status_code >= 500:
        raise activity_error(PROVIDER_UNAVAILABLE, message)
    raise activity_error(INVALID_REQUEST, message)


class _OpenAIBase:
    is_mock = False

    def __init__(
        self,
        api_key: str | None,
        base_url: str,
        model: str,
        timeout: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._model = model
        self._timeout = timeout
        self._transport = transport

    async def _post(self, path: str, body: dict[str, Any]) -> tuple[dict[str, Any], str | None]:
        if not self._api_key:
            raise activity_error(NOT_CONFIGURED, "OPENAI_API_KEY is not set on the AI worker")
        try:
            async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
                res = await client.post(
                    f"{self._base_url}{path}", json=body, headers={"Authorization": f"Bearer {self._api_key}"}
                )
        except httpx.TimeoutException as exc:
            raise activity_error(PROVIDER_TIMEOUT, f"OpenAI did not respond in time: {exc}") from exc
        except httpx.TransportError as exc:
            raise activity_error(PROVIDER_UNAVAILABLE, f"Could not reach OpenAI: {exc}") from exc
        _raise_for_status(res)
        return res.json(), res.headers.get("x-request-id")


class OpenAIBriefInterpreter(_OpenAIBase):
    async def interpret(self, request: InterpretBriefInput) -> InterpretResult:
        brief = request.brief.wire()
        body = {
            "model": self._model,
            "messages": [
                {"role": "system", "content": _SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": (
                        f"Propose exactly {request.direction_count} directions for this brief:\n{json.dumps(brief)}"
                    ),
                },
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": "brief_interpretation", "strict": True, "schema": _RESPONSE_SCHEMA},
            },
        }
        data, request_id = await self._post("/chat/completions", body)
        message = (data.get("choices") or [{}])[0].get("message") or {}
        if message.get("refusal"):
            raise activity_error(CONTENT_POLICY, str(message["refusal"])[:500])
        try:
            parsed = json.loads(message.get("content") or "")
            interpretation = BriefInterpretation.model_validate(parsed["interpretation"])
            directions = [DirectionProposal.model_validate(d) for d in parsed["directions"][: request.direction_count]]
        except (ValueError, KeyError, TypeError, ValidationError) as exc:
            raise activity_error(PROVIDER_UNAVAILABLE, f"OpenAI returned an unusable interpretation: {exc}") from exc
        if not directions:
            raise activity_error(PROVIDER_UNAVAILABLE, "OpenAI returned no directions")
        usage = data.get("usage") or {}
        return InterpretResult(
            interpretation=interpretation,
            directions=directions,
            usage=ProviderUsage(input_tokens=usage.get("prompt_tokens"), output_tokens=usage.get("completion_tokens")),
            provider_request_id=request_id or data.get("id"),
        )


class OpenAIImageGenerator(_OpenAIBase):
    async def generate(self, request: GenerateImageInput) -> ImageResult:
        size = _SIZES.get(request.aspect_ratio)
        if size is None:
            raise activity_error(
                INVALID_REQUEST, f"Aspect ratio {request.aspect_ratio} is not supported by this adapter"
            )
        prompt = (
            request.prompt if not request.negative_prompt else f"{request.prompt}\n\nAvoid: {request.negative_prompt}"
        )
        data, request_id = await self._post(
            "/images/generations", {"model": self._model, "prompt": prompt, "n": 1, "size": f"{size[0]}x{size[1]}"}
        )
        item = (data.get("data") or [{}])[0]
        b64 = item.get("b64_json")
        if not b64:
            raise activity_error(PROVIDER_UNAVAILABLE, "OpenAI returned no image data")
        try:
            image = base64.b64decode(b64, validate=True)
        except ValueError as exc:
            raise activity_error(PROVIDER_UNAVAILABLE, "OpenAI returned malformed image data") from exc
        usage = data.get("usage") or {}
        return ImageResult(
            data=image,
            mime_type="image/png",
            width=size[0],
            height=size[1],
            usage=ProviderUsage(input_tokens=usage.get("input_tokens"), output_tokens=usage.get("output_tokens")),
            revised_prompt=item.get("revised_prompt"),
            provider_request_id=request_id,
        )
