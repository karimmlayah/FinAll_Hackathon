from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


ENV_PATH = Path(__file__).resolve().parent / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    groq_api_key: str = ""
    gemini_api_key: str = ""
    tavily_api_key: str = ""
    serpapi_api_key: str = ""

    groq_vision_model: str = "qwen/qwen3.8-27b"
    gemini_vision_model: str = "gemini-3.5-flash-lite"
    groq_text_model: str = "openai/gpt-oss-120b"
    default_vision_provider: str = "auto"

    backend_host: str = "0.0.0.0"
    backend_port: int = 8000
    allowed_origins: str = (
        "http://localhost:8081,http://localhost:8082,"
        "http://localhost:19006,http://127.0.0.1:8081,http://127.0.0.1:8082"
    )

    request_timeout_seconds: float = 20.0
    max_search_concurrency: int = 4
    tavily_concurrency: int = 3
    serpapi_concurrency: int = 3
    page_fetch_concurrency: int = 6
    gemini_text_concurrency: int = 3
    groq_text_concurrency: int = 2
    default_search_api_budget: int = 8
    cache_ttl_seconds: int = 3600
    max_image_size_mb: float = 10.0
    enable_second_pass_recognition: bool = True

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    def has_groq_key(self) -> bool:
        return bool(self.groq_api_key and self.groq_api_key.strip())

    def has_gemini_key(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.strip())

    def has_tavily_key(self) -> bool:
        return bool(self.tavily_api_key and self.tavily_api_key.strip())

    def has_serpapi_key(self) -> bool:
        return bool(self.serpapi_api_key and self.serpapi_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
