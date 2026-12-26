"""Pydantic mirrors of `packages/contracts/src/worker.ts`. Field names are camelCase on the wire.

`tests/test_contracts.py` validates these against the JSON Schemas generated from the TypeScript source,
so drift between the two languages fails CI.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel

AspectRatio = Literal["1:1", "16:9", "9:16", "4:3", "3:4"]


Item40 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
Item100 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Item200 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Item300 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid", frozen=True)

    def wire(self) -> dict:
        return self.model_dump(mode="json", by_alias=True)


class BriefContent(CamelModel):
    text: str = Field(min_length=1, max_length=8000)
    audience: str | None = Field(default=None, max_length=500)
    tone: str | None = Field(default=None, max_length=200)
    format: str | None = Field(default=None, max_length=200)
    aspect_ratio: AspectRatio | None = None
    must_include: list[Item200] = Field(default_factory=list, max_length=20)
    avoid: list[Item200] = Field(default_factory=list, max_length=20)


class BriefInterpretation(CamelModel):
    summary: str = Field(min_length=1, max_length=2000)
    objective: str = Field(min_length=1, max_length=1000)
    audience: str = Field(max_length=500)
    tone: list[Item100] = Field(max_length=10)
    key_elements: list[Item200] = Field(max_length=20)
    constraints: list[Item300] = Field(max_length=20)
    open_questions: list[Item300] = Field(max_length=10)


class DirectionProposal(CamelModel):
    title: str = Field(min_length=1, max_length=120)
    summary: str = Field(min_length=1, max_length=1500)
    visual_style: str = Field(max_length=500)
    mood: str = Field(max_length=300)
    palette: list[Item40] = Field(max_length=8)
    composition: str = Field(max_length=500)
    prompt_seed: str = Field(min_length=1, max_length=4000)
    rationale_summary: str = Field(max_length=1000)


class ProviderUsage(CamelModel):
    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    provider_cost_micros: int | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, min_length=3, max_length=3)


class InterpretBriefInput(CamelModel):
    agent_run_id: str
    provider: str
    model_key: str
    brief: BriefContent
    direction_count: int = Field(ge=2, le=3)


class InterpretBriefOutput(CamelModel):
    provider: str
    model_key: str
    is_mock: bool
    provider_request_id: str | None
    interpretation: BriefInterpretation
    directions: list[DirectionProposal] = Field(min_length=1, max_length=5)
    usage: ProviderUsage


class StorageTarget(CamelModel):
    bucket: str
    object_key: str


class GenerateImageInput(CamelModel):
    generation_id: str
    variation_index: int = Field(ge=0)
    provider: str
    model_key: str
    prompt: str
    negative_prompt: str | None
    aspect_ratio: AspectRatio
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    seed: int = Field(ge=0)
    storage: StorageTarget


class GenerateImageOutput(CamelModel):
    provider: str
    model_key: str
    is_mock: bool
    provider_request_id: str | None
    object_key: str
    mime_type: str
    size_bytes: int = Field(gt=0)
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    revised_prompt: str | None
    usage: ProviderUsage


class RationalTime(CamelModel):
    numerator: int
    denominator: int = Field(gt=0)


class TimelineClipSnapshot(CamelModel):
    id: str
    track_id: str
    track_kind: Literal["VIDEO", "AUDIO"]
    asset_id: str
    sort_index: int = Field(ge=0)
    start: RationalTime
    duration: RationalTime
    asset_kind: str
    label: str | None


class EditProposalPayload(CamelModel):
    rationale_summary: str = Field(min_length=1, max_length=2000)
    actions: list[dict] = Field(min_length=1, max_length=40)


class ProposeTimelineEditsInput(CamelModel):
    agent_run_id: str
    provider: str
    model_key: str
    instruction: str = Field(min_length=1, max_length=2000)
    clips: list[TimelineClipSnapshot]
    asset_ids: list[str]


class ProposeTimelineEditsOutput(CamelModel):
    provider: str
    model_key: str
    is_mock: bool
    provider_request_id: str | None
    proposal: EditProposalPayload
    usage: ProviderUsage
