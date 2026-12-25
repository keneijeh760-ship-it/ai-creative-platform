"""Cross-language contract checks against JSON Schemas generated from packages/contracts (TypeScript, zod)."""

import jsonschema
import pytest
from temporalio.testing import ActivityEnvironment

from ai_worker.activities import Activities
from ai_worker.providers.registry import ProviderRegistry
from tests.conftest import image_input, interpret_input


def test_schemas_are_present(schemas):
    assert {
        "InterpretBriefActivityInput",
        "InterpretBriefActivityOutput",
        "GenerateImageActivityInput",
        "GenerateImageActivityOutput",
    } <= schemas.keys()


def test_fixture_inputs_match_the_typescript_contract(schemas):
    jsonschema.validate(interpret_input(), schemas["InterpretBriefActivityInput"])
    jsonschema.validate(image_input(), schemas["GenerateImageActivityInput"])


@pytest.mark.parametrize("count", [2, 3])
async def test_interpret_output_matches_the_typescript_contract(schemas, settings, storage, count):
    activities = Activities(ProviderRegistry(settings), storage)
    out = await ActivityEnvironment().run(activities.interpret_brief, interpret_input(directionCount=count))
    jsonschema.validate(out, schemas["InterpretBriefActivityOutput"])
    assert len(out["directions"]) == count


async def test_generate_output_matches_the_typescript_contract(schemas, settings, storage):
    activities = Activities(ProviderRegistry(settings), storage)
    out = await ActivityEnvironment().run(activities.generate_image, image_input())
    jsonschema.validate(out, schemas["GenerateImageActivityOutput"])
