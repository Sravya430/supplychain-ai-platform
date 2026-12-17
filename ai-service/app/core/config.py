
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    APP_NAME: str = "SupplyChain AI Intelligence Service"
    APP_ENV: str = "development"
    APP_PORT: int = 8001
    FRONTEND_ORIGIN: str = "http://localhost:5173"
    BACKEND_ORIGIN: str = "http://localhost:8081"

    DATABASE_URL: str | None = None

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
