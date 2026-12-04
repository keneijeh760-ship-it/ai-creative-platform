import json
from pathlib import Path

import pytest

from ai_worker.config import Settings

SCHEMA_DIR = Path(__file__).resolve().parents[3] / "packages" / "contracts" / "generated"


@pytest.fixture
def schemas() -> dict[str, dict]:
    return {
        p.name.removesuffix(".schema.json"): json.loads(p.read_text("utf-8")) for p in SCHEMA_DIR.glob("*.schema.json")
    }


@pytest.fixture
def settings() -> Settings:
    return Settings(
        S3_ENDPOINT="http://storage.test",
        S3_ACCESS_KEY_ID="test",
        S3_SECRET_ACCESS_KEY="test",
        OPENAI_API_KEY="",
        _env_file=None,
    )  # type: ignore[call-arg]


class MemoryStorage:
    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], tuple[bytes, str, str]] = {}

    async def put(self, bucket: str, key: str, data: bytes, content_type: str, sha256: str) -> None:
        self.objects[(bucket, key)] = (data, content_type, sha256)


@pytest.fixture
def storage() -> MemoryStorage:
    return MemoryStorage()


BRIEF = {
    "text": "A launch visual for a solar-powered phone charger aimed at students in Lagos. Bright and outdoors.",
    "audience": "University students",
    "tone": "Optimistic, energetic",
    "format": "Social post",
    "aspectRatio": "1:1",
    "mustInclude": ["the charger"],
    "avoid": ["clutter"],
}


def interpret_input(**overrides) -> dict:
    return {
        "agentRunId": "7d9f5c8e-2a7b-4c3f-9a51-0b6f1f0f3c11",
        "provider": "mock",
        "modelKey": "mock-creative-director-v1",
        "brief": BRIEF,
        "directionCount": 3,
        **overrides,
    }


def image_input(**overrides) -> dict:
    return {
        "generationId": "0f7c2b8a-4f1e-4d7a-9a6b-2c3d4e5f6a7b",
        "variationIndex": 0,
        "provider": "mock",
        "modelKey": "mock-image-v1",
        "prompt": "A solar charger on a sunny campus lawn",
        "negativePrompt": None,
        "aspectRatio": "16:9",
        "width": 672,
        "height": 384,
        "seed": 42,
        "storage": {"bucket": "media", "objectKey": "tenants/a/projects/b/generations/c/v0"},
        **overrides,
    }
