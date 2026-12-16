from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    APP_NAME: str = "PontoCerto GPS API"
    APP_VERSION: str = "1.0.0"
    DATABASE_URL: str = "sqlite:///./pontocerto_local.db"
    JWT_SECRET_KEY: str = "change-this-dev-secret-key-at-least-32-chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    MAX_GPS_ACCURACY_METERS: float = 100.0
    SELFIE_MATCH_THRESHOLD: float = 0.72
    DEFAULT_DAILY_WORKLOAD_MINUTES: int = 480
    DEFAULT_LUNCH_MINUTES: int = 60
    TIMEZONE: str = "America/Sao_Paulo"
    SEED_DEMO_DATA: bool = True
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

