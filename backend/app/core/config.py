from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "InferLek Research Lab"
    ENVIRONMENT: str = "development"
    API_V1_PREFIX: str = "/api/v1"

    SECRET_KEY: str = "dev-insecure-secret-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    ALLOW_ANONYMOUS_ACCESS: bool = True

    USER_STORAGE_QUOTA_BYTES: int = 104_857_600  # 100 MB
    MAX_UPLOAD_FILE_BYTES: int = 26_214_400  # 25 MB

    DATABASE_URL: str = "postgresql+psycopg://inferlek:inferlek_dev_password@localhost:5432/inferlek"
    REDIS_URL: str = "redis://localhost:6380/0"
    INGESTION_MODE: Literal["inline", "celery"] = "celery"

    GEMINI_API_KEY: str = ""
    GEMINI_CHAT_MODEL: str = "gemini-3.1-flash-lite"
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-001"
    EMBEDDING_DIMENSIONS: int = 768

    PINECONE_API_KEY: str = ""
    PINECONE_INDEX_NAME: str = "inferlek-chunks"
    PINECONE_CLOUD: str = "aws"
    PINECONE_REGION: str = "us-east-1"
    PINECONE_AUTO_CREATE_INDEX: bool = True

    CHUNK_SIZE_CHARS: int = 1200
    CHUNK_OVERLAP_CHARS: int = 180
    RETRIEVAL_TOP_K: int = 8
    RRF_K: int = 60
    MIN_EVIDENCE_SCORE: float = 0.015

    UPLOAD_DIR: str = "./storage/uploads"
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def project_root(self) -> Path:
        return Path(__file__).resolve().parents[3]

    def resolve_storage_path(self, storage_path: str | Path) -> Path:
        path = Path(storage_path).expanduser()
        if not path.is_absolute():
            path = self.project_root / path
        return path.resolve()

    @property
    def upload_path(self) -> Path:
        path = Path(self.UPLOAD_DIR).expanduser()
        if not path.is_absolute():
            path = self.project_root / path
        path = path.resolve()
        path.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
