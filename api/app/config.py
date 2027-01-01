from typing import Literal
from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# gemini = Google Gemini for both chat and embeddings.
# local = OpenAI API key for chat + local Ollama for embeddings. azure = Azure for both chat and embeddings.
Mode = Literal["local", "azure", "gemini"]


class Settings(BaseSettings):
    # env_ignore_empty: `APP_MODE=` in .env means "not set", not an empty string.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", env_ignore_empty=True)

    # The one global switch. Required: there is deliberately no auto-detection.
    app_mode: Mode | None = None

    openai_api_key: str | None = None
    openai_chat_model: str = "gpt-4o-mini"

    azure_openai_endpoint: str | None = None
    azure_openai_api_key: str | None = None
    azure_openai_api_version: str = "2024-10-21"
    azure_openai_chat_deployment: str | None = None
    azure_openai_embedding_deployment: str | None = None
    # Optional: only when the embedding deployment lives on a different resource than the chat deployment.
    azure_openai_embedding_endpoint: str | None = None
    azure_openai_embedding_api_key: str | None = None

    # Used only when APP_MODE=gemini. Reached through Google's OpenAI-compatible endpoint.
    gemini_api_key: str | None = None
    gemini_chat_model: str | None = None
    gemini_embedding_model: str | None = None
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"

    # Used only when APP_MODE=local.
    ollama_base_url: str = "http://host.docker.internal:11434/v1"
    ollama_embedding_model: str = "embeddinggemma-2:latest"

    database_url: str
    vector_collection: str = "documents"
    # Smart chunking (see chunking.py): chunks end on paragraph boundaries and break on topic shifts.
    chunk_size: int = 1000  # max characters per chunk
    chunk_min_size: int = 200  # don't close a chunk on a topic shift before it reaches this size
    chunk_breakpoint_percentile: float = 90  # adjacent-paragraph distance above this percentile = new topic
    retrieval_k: int = 4
    max_upload_mb: int = 20

    @field_validator("azure_openai_embedding_deployment")
    @classmethod
    def _deployment_name(cls, v: str | None) -> str | None:
        if v and "://" in v:
            raise ValueError(
                "AZURE_OPENAI_EMBEDDING_DEPLOYMENT must be the deployment name (e.g. text-embedding-3-small), "
                "not a URL. Put a different resource's URL in AZURE_OPENAI_EMBEDDING_ENDPOINT instead."
            )
        return v

    @field_validator("azure_openai_endpoint", "azure_openai_embedding_endpoint")
    @classmethod
    def _resource_root(cls, v: str | None) -> str | None:
        # A Foundry project endpoint (https://<res>.services.ai.azure.com/api/projects/<proj>) is not the
        # OpenAI-compatible endpoint; the Azure OpenAI client needs the resource root.
        if v and "/api/projects/" in v:
            parts = urlsplit(v)
            return f"{parts.scheme}://{parts.netloc}/"
        return v

    @property
    def mode(self) -> Mode:
        if not self.app_mode:
            raise RuntimeError("APP_MODE is not set. Set APP_MODE=local or APP_MODE=azure in .env.")
        return self.app_mode

    @property
    def collection_name(self) -> str:
        # Local (768-dim), Gemini and Azure (1536/3072-dim) embeddings are incompatible, so each mode gets its own collection.
        if self.mode == "azure":
            return self.vector_collection
        return f"{self.vector_collection}_{self.mode}"

    @property
    def sqlalchemy_url(self) -> str:
        # PGVector uses SQLAlchemy and needs the psycopg3 driver prefix.
        return self.database_url.replace("postgresql://", "postgresql+psycopg://", 1)

    def validate_mode(self) -> Mode:
        """Resolve the mode and make sure all of its variables are set (names only, never values)."""
        mode = self.mode
        required = {
            "local": {
                "OPENAI_API_KEY": self.openai_api_key,
                "OLLAMA_BASE_URL": self.ollama_base_url,
                "OLLAMA_EMBEDDING_MODEL": self.ollama_embedding_model,
            },
            "gemini": {
                "GEMINI_API_KEY": self.gemini_api_key,
                "GEMINI_CHAT_MODEL": self.gemini_chat_model,
                "GEMINI_EMBEDDING_MODEL": self.gemini_embedding_model,
            },
            "azure": {
                "AZURE_OPENAI_ENDPOINT": self.azure_openai_endpoint,
                "AZURE_OPENAI_API_KEY": self.azure_openai_api_key,
                "AZURE_OPENAI_CHAT_DEPLOYMENT": self.azure_openai_chat_deployment,
                "AZURE_OPENAI_EMBEDDING_DEPLOYMENT": self.azure_openai_embedding_deployment,
            },
        }[mode]
        missing = [name for name, value in required.items() if not value]
        if missing:
            raise RuntimeError(f"APP_MODE={mode} is missing required settings: {', '.join(missing)}")
        return mode


settings = Settings()
