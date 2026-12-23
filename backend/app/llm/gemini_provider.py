"""Google Gemini(클라우드). 기본은 끔이고, 사용자가 .env에서 켜야 쓴다."""

from typing import Any

from google import genai

from app.llm.base import TEMPERATURE, TIMEOUT_SECONDS, LLMError, parse_json_object


class GeminiProvider:
    name = "gemini"

    def __init__(self, api_key: str, model: str) -> None:
        self.model = model
        self._api_key = api_key

    def _client(self) -> genai.Client:
        if not self._api_key:
            raise LLMError("GEMINI_API_KEY가 비어 있어요.")
        return genai.Client(
            api_key=self._api_key, http_options={"timeout": int(TIMEOUT_SECONDS * 1000)}
        )

    async def analyze(self, prompt: str, schema: dict[str, Any]) -> dict[str, Any]:
        client = self._client()
        try:
            response = await client.aio.models.generate_content(
                model=self.model,
                contents=prompt,
                config={
                    "temperature": TEMPERATURE,
                    "response_mime_type": "application/json",
                    "response_json_schema": schema,
                },
            )
        except Exception as error:  # SDK 오류 종류가 여러 가지라 한데 묶는다.
            raise LLMError("Gemini 요청에 실패했어요.") from error
        return parse_json_object(response.text or "")

    async def ready(self) -> bool:
        return bool(self._api_key)
