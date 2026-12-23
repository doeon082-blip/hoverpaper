"""맥에서 도는 Ollama. 구조화 출력은 format에 JSON 스키마를 줘서 강제한다."""

from typing import Any

import httpx
import ollama

from app.llm.base import TEMPERATURE, TIMEOUT_SECONDS, LLMError, parse_json_object

# Ollama의 기본 문맥은 4096토큰이라 그대로 두면 긴 섹션이 잘려 형식에 맞는 답이 안 온다.
# 가장 긴 조각(한글 12,000자 ≈ 6,200토큰)에 지시문과 답까지 넉넉히 들어가는 크기.
NUM_CTX = 16_384
_OFF_MESSAGE = "Ollama에 연결하지 못했어요. 맥에서 Ollama가 켜져 있는지 확인해 주세요."


class OllamaProvider:
    name = "ollama"

    def __init__(self, base_url: str, model: str) -> None:
        self.model = model
        self._client = ollama.AsyncClient(host=base_url, timeout=TIMEOUT_SECONDS)

    async def _chat(self, prompt: str, schema: dict[str, Any]) -> ollama.ChatResponse:
        return await self._client.chat(
            model=self.model,
            messages=[{"role": "user", "content": prompt}],
            format=schema,
            think=False,
            options={"temperature": TEMPERATURE, "num_ctx": NUM_CTX},
        )

    async def analyze(self, prompt: str, schema: dict[str, Any]) -> dict[str, Any]:
        try:
            try:
                response = await self._chat(prompt, schema)
            except httpx.ConnectError, ConnectionError:
                # 막 켜지는 중일 수 있어 1번만 더. 시간 초과(120초)는 다시 하지 않는다.
                response = await self._chat(prompt, schema)
        except ollama.ResponseError as error:
            if error.status_code == 404:
                hint = f"'ollama pull {self.model}'로 받아 주세요."
                raise LLMError(f"Ollama에 {self.model} 모델이 없어요. {hint}") from error
            raise LLMError("Ollama가 요청을 처리하지 못했어요.") from error
        except (httpx.HTTPError, ConnectionError) as error:
            raise LLMError(_OFF_MESSAGE) from error
        return parse_json_object(response.message.content or "")

    async def ready(self) -> bool:
        """서버가 켜져 있고 설정한 모델이 있는지."""
        try:
            listed = await self._client.list()
        except httpx.HTTPError, ConnectionError, ollama.ResponseError:
            return False
        names = {m.model for m in listed.models}
        return self.model in names or f"{self.model}:latest" in names
