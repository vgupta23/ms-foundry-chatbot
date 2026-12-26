"""The only module that knows about model providers."""

from langchain_core.embeddings import Embeddings
from langchain_core.language_models import BaseChatModel
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_openai import AzureOpenAIEmbeddings, ChatOpenAI, OpenAIEmbeddings

from .config import settings


def get_chat_model() -> BaseChatModel:
    if settings.mode == "gemini":
        # Native client rather than the OpenAI-compatible endpoint: Gemini requires a thought_signature to be
        # echoed back after each tool call, and langchain-openai drops it (400 on the follow-up request).
        return ChatGoogleGenerativeAI(
            model=settings.gemini_chat_model,
            google_api_key=settings.gemini_api_key,
            max_retries=3,
        )
    if settings.mode == "azure":
        # Azure's v1 endpoint + Responses API: newer reasoning deployments (e.g. gpt-6-luna) reject function
        # tools on /chat/completions while reasoning is on. Works for older deployments (gpt-5-mini, ...) too.
        return ChatOpenAI(
            model=settings.azure_openai_chat_deployment,
            base_url=(settings.azure_openai_endpoint or "").rstrip("/") + "/openai/v1/",
            api_key=settings.azure_openai_api_key,
            use_responses_api=True,
            streaming=True,
        )
    return ChatOpenAI(model=settings.openai_chat_model, api_key=settings.openai_api_key, streaming=True)


def get_embeddings() -> Embeddings:
    if settings.mode == "gemini":
        # check_embedding_ctx_length=False sends raw strings instead of tiktoken token ids.
        return OpenAIEmbeddings(
            model=settings.gemini_embedding_model,
            base_url=settings.gemini_base_url,
            api_key=settings.gemini_api_key,
            check_embedding_ctx_length=False,
        )
    if settings.mode == "local":
        # Local mode: Ollama's OpenAI-compatible endpoint; no key needed. check_embedding_ctx_length=False sends raw
        # strings instead of tiktoken token ids, which Ollama does not accept.
        return OpenAIEmbeddings(
            model=settings.ollama_embedding_model,
            base_url=settings.ollama_base_url,
            api_key="ollama",
            check_embedding_ctx_length=False,
        )
    return AzureOpenAIEmbeddings(
        azure_endpoint=settings.azure_openai_embedding_endpoint or settings.azure_openai_endpoint,
        api_key=settings.azure_openai_embedding_api_key or settings.azure_openai_api_key,
        api_version=settings.azure_openai_api_version,
        azure_deployment=settings.azure_openai_embedding_deployment,
    )
