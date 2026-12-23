"""환경 변수와 backend/.env에서 설정을 읽는다. 이름은 docs/spec/16-defaults.md 표 그대로."""

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
# 테스트나 E2E에서 다른 파일(또는 없는 파일)을 가리킬 수 있게 한다.
ENV_FILE = os.environ.get("HOVERPAPER_ENV_FILE", str(BACKEND_DIR / ".env"))


class Settings(BaseSettings):
    """앱 설정. 값이 비어 있어도 로컬 모드로 돌아간다."""

    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    app_mode: Literal["local", "supabase"] = "local"
    llm_provider: Literal["ollama", "fake", "gemini"] = "ollama"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen3.5:9b"  # G2 실측(bench/results/g2.json)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash-lite"
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_publishable_key: str = ""
    allowed_email: str = ""
    local_dev_token: str = ""
    host: str = "127.0.0.1"
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,https://localhost,capacitor://localhost,"
        "tauri://localhost,http://tauri.localhost"
    )
    daily_llm_limit: int = 200
    sqlite_path: str = "data/local.db"
    upload_dir: str = "data/uploads"
    web_dir: str = "../frontend/dist"  # 빌드된 화면. 없으면 API만 준다.
    pdf_parser: Literal["mineru", "mineru-vlm", "docling", "pypdfium2"] = "mineru"
    s2_api_key: str = ""

    @model_validator(mode="after")
    def _require_supabase_values(self) -> Settings:
        # 값을 추측해 채우지 않고, 빠진 이름을 알려 주며 시작을 멈춘다.
        if self.app_mode == "supabase":
            required = {
                "SUPABASE_URL": self.supabase_url,
                "SUPABASE_SERVICE_ROLE_KEY": self.supabase_service_role_key,
                "SUPABASE_PUBLISHABLE_KEY": self.supabase_publishable_key,
                "ALLOWED_EMAIL": self.allowed_email,
            }
            missing = [name for name, value in required.items() if not value]
            if missing:
                raise ValueError(f"APP_MODE=supabase에 필요한 값이 없어요: {', '.join(missing)}")
        return self

    def resolve(self, value: str) -> Path:
        """상대 경로는 실행 위치가 아니라 backend 폴더 기준."""
        path = Path(value).expanduser()
        return path if path.is_absolute() else BACKEND_DIR / path

    @property
    def database_path(self) -> Path:
        return self.resolve(self.sqlite_path)

    @property
    def upload_path(self) -> Path:
        return self.resolve(self.upload_dir)

    @property
    def web_path(self) -> Path:
        return self.resolve(self.web_dir)

    @property
    def papers_path(self) -> Path:
        """올린 PDF와 받은 PDF 원본 보관 폴더(원본 보기용)."""
        return self.database_path.parent / "papers"

    @property
    def backups_path(self) -> Path:
        return self.database_path.parent / "backups"

    @property
    def updates_path(self) -> Path:
        """앱 설치 파일을 두는 곳(docs/spec/27a-ops-features.md)."""
        return self.database_path.parent / "updates"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def llm_model(self) -> str:
        if self.llm_provider == "gemini":
            return self.gemini_model
        return "fake-1" if self.llm_provider == "fake" else self.ollama_model


@lru_cache
def get_settings() -> Settings:
    return Settings()
