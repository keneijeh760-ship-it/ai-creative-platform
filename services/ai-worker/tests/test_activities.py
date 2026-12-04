import hashlib
import io

import pytest
from PIL import Image
from temporalio.exceptions import ApplicationError
from temporalio.testing import ActivityEnvironment

from ai_worker.activities import Activities
from ai_worker.providers.registry import ProviderRegistry
from tests.conftest import BRIEF, image_input, interpret_input


@pytest.fixture
def activities(settings, storage) -> Activities:
    return Activities(ProviderRegistry(settings), storage)


async def test_mock_interpretation_is_labelled_deterministic_and_respects_the_brief(activities):
    env = ActivityEnvironment()
    first = await env.run(activities.interpret_brief, interpret_input())
    second = await env.run(activities.interpret_brief, interpret_input())
    assert first == second
    assert first["isMock"] is True
    assert first["interpretation"]["audience"] == BRIEF["audience"]
    assert first["interpretation"]["keyElements"] == ["the charger"]
    assert "Avoid: clutter" in first["interpretation"]["constraints"]
    titles = [d["title"] for d in first["directions"]]
    assert len(set(titles)) == 3
    assert all("the charger" in d["promptSeed"] and "Avoid clutter" in d["promptSeed"] for d in first["directions"])


async def test_mock_interpretation_raises_open_questions_for_missing_context(activities):
    brief = {"text": "Something for our new coffee brand."}
    out = await ActivityEnvironment().run(activities.interpret_brief, interpret_input(brief=brief, directionCount=2))
    assert len(out["interpretation"]["openQuestions"]) == 3
    assert out["interpretation"]["audience"] == "Not specified"


async def test_mock_image_is_stored_at_the_assigned_key_with_matching_hash(activities, storage):
    out = await ActivityEnvironment().run(activities.generate_image, image_input())
    data, content_type, sha = storage.objects[("media", "tenants/a/projects/b/generations/c/v0")]
    assert content_type == "image/png" and out["mimeType"] == "image/png"
    assert out["sha256"] == sha == hashlib.sha256(data).hexdigest()
    assert out["sizeBytes"] == len(data)
    assert out["isMock"] is True
    with Image.open(io.BytesIO(data)) as img:
        assert img.size == (672, 384)


async def test_mock_image_is_deterministic_per_seed_so_retries_are_idempotent(activities):
    env = ActivityEnvironment()
    a = await env.run(activities.generate_image, image_input(seed=1))
    b = await env.run(activities.generate_image, image_input(seed=1))
    c = await env.run(activities.generate_image, image_input(seed=2))
    assert a["sha256"] == b["sha256"] != c["sha256"]


async def test_invalid_input_is_a_non_retryable_invalid_request(activities):
    with pytest.raises(ApplicationError) as err:
        await ActivityEnvironment().run(activities.generate_image, image_input(width=-1))
    assert err.value.type == "InvalidRequest" and err.value.non_retryable


async def test_unknown_model_is_rejected(activities):
    with pytest.raises(ApplicationError) as err:
        await ActivityEnvironment().run(activities.interpret_brief, interpret_input(modelKey="nope"))
    assert err.value.type == "InvalidRequest"


async def test_real_provider_without_a_key_is_not_configured(activities):
    with pytest.raises(ApplicationError) as err:
        await ActivityEnvironment().run(
            activities.generate_image, image_input(provider="openai", modelKey="openai-image", aspectRatio="1:1")
        )
    assert err.value.type == "ProviderNotConfigured" and err.value.non_retryable
