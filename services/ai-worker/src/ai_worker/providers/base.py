from dataclasses import dataclass
from typing import Protocol

from ai_worker.contracts import (
    BriefInterpretation,
    DirectionProposal,
    GenerateImageInput,
    InterpretBriefInput,
    ProviderUsage,
)


@dataclass(frozen=True)
class InterpretResult:
    interpretation: BriefInterpretation
    directions: list[DirectionProposal]
    usage: ProviderUsage
    provider_request_id: str | None = None


@dataclass(frozen=True)
class ImageResult:
    data: bytes
    mime_type: str
    width: int
    height: int
    usage: ProviderUsage
    revised_prompt: str | None = None
    provider_request_id: str | None = None


class BriefInterpreter(Protocol):
    is_mock: bool

    async def interpret(self, request: InterpretBriefInput) -> InterpretResult: ...


class ImageGenerator(Protocol):
    is_mock: bool

    async def generate(self, request: GenerateImageInput) -> ImageResult: ...
