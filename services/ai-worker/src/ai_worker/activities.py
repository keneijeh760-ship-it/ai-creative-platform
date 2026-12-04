"""Temporal activities on task queue `ai-python`. Inputs and outputs are camelCase dicts matching the TS contracts."""

import hashlib
import logging
from typing import Any

from pydantic import ValidationError
from temporalio import activity

from ai_worker.contracts import GenerateImageInput, GenerateImageOutput, InterpretBriefInput, InterpretBriefOutput
from ai_worker.errors import INVALID_REQUEST, activity_error
from ai_worker.providers.registry import ProviderRegistry
from ai_worker.storage import ObjectStorage

log = logging.getLogger("ai_worker.activities")


def _parse[M](model: type[M], raw: Any) -> M:
    try:
        return model.model_validate(raw)  # type: ignore[attr-defined]
    except ValidationError as exc:
        raise activity_error(
            INVALID_REQUEST, f"Invalid activity input: {exc.error_count()} error(s): {exc.errors()[:3]}"
        ) from exc


class Activities:
    def __init__(self, registry: ProviderRegistry, storage: ObjectStorage):
        self._registry = registry
        self._storage = storage

    @activity.defn(name="interpret_brief")
    async def interpret_brief(self, raw: dict[str, Any]) -> dict[str, Any]:
        request = _parse(InterpretBriefInput, raw)
        interpreter = self._registry.interpreter(request.model_key)
        log.info(
            "interpret_brief run=%s model=%s mock=%s", request.agent_run_id, request.model_key, interpreter.is_mock
        )
        result = await interpreter.interpret(request)
        return InterpretBriefOutput(
            provider=request.provider,
            model_key=request.model_key,
            is_mock=interpreter.is_mock,
            provider_request_id=result.provider_request_id,
            interpretation=result.interpretation,
            directions=result.directions,
            usage=result.usage,
        ).wire()

    @activity.defn(name="generate_image")
    async def generate_image(self, raw: dict[str, Any]) -> dict[str, Any]:
        request = _parse(GenerateImageInput, raw)
        generator = self._registry.image_generator(request.model_key)
        info = activity.info()
        log.info(
            "generate_image generation=%s variation=%s model=%s attempt=%s mock=%s",
            request.generation_id,
            request.variation_index,
            request.model_key,
            info.attempt,
            generator.is_mock,
        )
        activity.heartbeat("generating")
        result = await generator.generate(request)
        digest = hashlib.sha256(result.data).hexdigest()
        activity.heartbeat("storing")
        await self._storage.put(
            request.storage.bucket, request.storage.object_key, result.data, result.mime_type, digest
        )
        return GenerateImageOutput(
            provider=request.provider,
            model_key=request.model_key,
            is_mock=generator.is_mock,
            provider_request_id=result.provider_request_id,
            object_key=request.storage.object_key,
            mime_type=result.mime_type,
            size_bytes=len(result.data),
            width=result.width,
            height=result.height,
            sha256=digest,
            revised_prompt=result.revised_prompt,
            usage=result.usage,
        ).wire()
