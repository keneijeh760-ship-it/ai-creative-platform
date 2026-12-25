"""OpenAI adapter behaviour against fake HTTP responses shaped like the public API docs.

These do not prove compatibility with the live API (the adapter is catalogued as unverified).
"""

import base64
import json

import httpx
import pytest
from temporalio.exceptions import ApplicationError

from ai_worker.contracts import GenerateImageInput, InterpretBriefInput
from ai_worker.providers.openai_adapter import OpenAIBriefInterpreter, OpenAIImageGenerator
from tests.conftest import image_input, interpret_input


def transport(status: int, body: dict, headers: dict | None = None, seen: list | None = None) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return httpx.Response(status, json=body, headers=headers)

    return httpx.MockTransport(handler)


def image_request() -> GenerateImageInput:
    return GenerateImageInput.model_validate(
        image_input(
            provider="openai",
            modelKey="openai-image",
            aspectRatio="1:1",
            width=1024,
            height=1024,
            negativePrompt="text",
        )
    )


async def test_image_generation_parses_b64_and_sends_negative_prompt_as_avoid():
    seen: list[httpx.Request] = []
    png = b"\x89PNG fake"
    gen = OpenAIImageGenerator(
        "sk-test",
        "https://api.test/v1",
        "gpt-image-1",
        5,
        transport(
            200,
            {"data": [{"b64_json": base64.b64encode(png).decode()}], "usage": {"input_tokens": 12, "output_tokens": 0}},
            {"x-request-id": "req_1"},
            seen,
        ),
    )
    result = await gen.generate(image_request())
    assert result.data == png and result.provider_request_id == "req_1" and result.usage.input_tokens == 12
    assert result.usage.provider_cost_micros is None
    body = json.loads(seen[0].content)
    assert body["size"] == "1024x1024" and "Avoid: text" in body["prompt"]
    assert seen[0].headers["Authorization"] == "Bearer sk-test"


@pytest.mark.parametrize(
    ("status", "error", "expected", "non_retryable"),
    [
        (401, {"message": "bad key"}, "ProviderNotConfigured", True),
        (400, {"code": "content_policy_violation", "message": "blocked"}, "ContentPolicy", True),
        (400, {"code": "invalid_size", "message": "bad"}, "InvalidRequest", True),
        (429, {"message": "slow down"}, "ProviderUnavailable", False),
        (503, {"message": "down"}, "ProviderUnavailable", False),
    ],
)
async def test_http_errors_map_to_typed_activity_errors(status, error, expected, non_retryable):
    gen = OpenAIImageGenerator("sk-test", "https://api.test/v1", "gpt-image-1", 5, transport(status, {"error": error}))
    with pytest.raises(ApplicationError) as err:
        await gen.generate(image_request())
    assert err.value.type == expected and err.value.non_retryable is non_retryable


async def test_timeouts_are_retryable_provider_timeouts():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    gen = OpenAIImageGenerator("sk-test", "https://api.test/v1", "gpt-image-1", 5, httpx.MockTransport(handler))
    with pytest.raises(ApplicationError) as err:
        await gen.generate(image_request())
    assert err.value.type == "ProviderTimeout" and not err.value.non_retryable


async def test_brief_interpretation_validates_structured_output():
    content = {
        "interpretation": {
            "summary": "s",
            "objective": "o",
            "audience": "a",
            "tone": ["warm"],
            "keyElements": ["charger"],
            "constraints": [],
            "openQuestions": [],
        },
        "directions": [
            {
                "title": f"T{i}",
                "summary": "s",
                "visualStyle": "v",
                "mood": "m",
                "palette": ["#000000"],
                "composition": "c",
                "promptSeed": "p",
                "rationaleSummary": "r",
            }
            for i in range(4)
        ],
    }
    body = {
        "id": "chatcmpl_1",
        "choices": [{"message": {"content": json.dumps(content)}}],
        "usage": {"prompt_tokens": 50, "completion_tokens": 80},
    }
    interp = OpenAIBriefInterpreter("sk-test", "https://api.test/v1", "gpt-4.1-mini", 5, transport(200, body))
    result = await interp.interpret(
        InterpretBriefInput.model_validate(
            interpret_input(provider="openai", modelKey="openai-creative-director", directionCount=3)
        )
    )
    assert [d.title for d in result.directions] == ["T0", "T1", "T2"]
    assert result.usage.input_tokens == 50 and result.provider_request_id == "chatcmpl_1"


async def test_unusable_structured_output_is_retryable():
    body = {"choices": [{"message": {"content": "not json"}}]}
    interp = OpenAIBriefInterpreter("sk-test", "https://api.test/v1", "m", 5, transport(200, body))
    with pytest.raises(ApplicationError) as err:
        await interp.interpret(InterpretBriefInput.model_validate(interpret_input()))
    assert err.value.type == "ProviderUnavailable" and not err.value.non_retryable


async def test_refusals_are_content_policy_errors():
    body = {"choices": [{"message": {"refusal": "I can't help with that"}}]}
    interp = OpenAIBriefInterpreter("sk-test", "https://api.test/v1", "m", 5, transport(200, body))
    with pytest.raises(ApplicationError) as err:
        await interp.interpret(InterpretBriefInput.model_validate(interpret_input()))
    assert err.value.type == "ContentPolicy"
