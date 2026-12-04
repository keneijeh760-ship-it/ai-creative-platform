from ai_worker.config import Settings
from ai_worker.errors import INVALID_REQUEST, NOT_CONFIGURED, activity_error
from ai_worker.providers.base import BriefInterpreter, ImageGenerator
from ai_worker.providers.mock_image import MockImageGenerator
from ai_worker.providers.mock_llm import MockBriefInterpreter
from ai_worker.providers.openai_adapter import OpenAIBriefInterpreter, OpenAIImageGenerator


class ProviderRegistry:
    """Resolves the model key chosen by the control plane's router to an adapter. Routing decisions live in the API."""

    def __init__(self, settings: Settings):
        self._settings = settings
        self._interpreters: dict[str, BriefInterpreter] = {"mock-creative-director-v1": MockBriefInterpreter()}
        self._generators: dict[str, ImageGenerator] = {"mock-image-v1": MockImageGenerator()}
        timeout = settings.provider_timeout_seconds
        self._interpreters["openai-creative-director"] = OpenAIBriefInterpreter(
            settings.openai_api_key, settings.openai_base_url, settings.openai_text_model, timeout
        )
        self._generators["openai-image"] = OpenAIImageGenerator(
            settings.openai_api_key, settings.openai_base_url, settings.openai_image_model, timeout
        )

    def interpreter(self, model_key: str) -> BriefInterpreter:
        return self._resolve(self._interpreters, model_key)

    def image_generator(self, model_key: str) -> ImageGenerator:
        return self._resolve(self._generators, model_key)

    def _resolve[T](self, table: dict[str, T], model_key: str) -> T:
        adapter = table.get(model_key)
        if adapter is None:
            raise activity_error(INVALID_REQUEST, f"Unknown model key {model_key!r} for this operation")
        if model_key.startswith("openai-") and not self._settings.openai_configured:
            raise activity_error(NOT_CONFIGURED, "OPENAI_API_KEY is not set on the AI worker")
        return adapter
