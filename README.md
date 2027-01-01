# ms-foundry-chatbot

Chatbot with a React UI, a FastAPI + LangGraph API, and Postgres/pgvector for RAG.
The models come from one of three setups chosen by a single `APP_MODE` setting: `local` (OpenAI + local Ollama
embeddings), `gemini` (Google Gemini) or `azure` (Azure AI Foundry). Everything runs as containers via docker compose.

## Quick start (Docker Desktop)

```bash
cp .env.example .env      # set a unique POSTGRES_PASSWORD, APP_MODE, and that mode's credentials
docker compose up --build -d
```

- UI: http://localhost:3000
- API docs: http://localhost:8000/docs
- Postgres: localhost:5432 (credentials from `.env`)
- pgAdmin: http://localhost:5050 (no login; the "chatbot (pgvector)" server is pre-registered, localhost only)

## Choosing the mode

Set one global switch, `APP_MODE`, in `.env` (required):

| `APP_MODE` | Chat | Embeddings | Required variables |
|---|---|---|---|
| `local` | OpenAI API | local Ollama | `OPENAI_API_KEY` (+ `OLLAMA_*`, defaulted) |
| `gemini` | Google Gemini | Google Gemini | `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL` |
| `azure` | Azure AI Foundry | Azure AI Foundry | `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_CHAT_DEPLOYMENT`, `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` |

The API refuses to start (see `docker compose logs api`) if the selected mode is missing required settings.
Each mode has its own pgvector collection, so switching modes does not mix incompatible embeddings
(documents ingested in one mode are not visible in the other: re-upload them after switching).

Local mode needs [Ollama](https://ollama.com) running on the host with the embedding model pulled
(`ollama pull embeddinggemma-2`); the API reaches it at `host.docker.internal:11434`.

`.env` holds real secrets and is git-ignored; never commit it. `.env.example` has placeholders only.

After editing `.env`, recreate the API container: `docker compose up -d api`.

## Data persistence

Postgres data (vectors, chat history) lives in the named volume `pgdata`, mounted at
`/var/lib/postgresql/data` in the `db` container. It survives `docker compose down` and rebuilds;
`docker compose down -v` deletes it.

## Services

| Service | Port | Image |
|---|---|---|
| ui  | 3000 → 8080 | `ms-foundry-chatbot-ui:local` |
| api | 8000 | `ms-foundry-chatbot-api:local` |
| db  | 5432 | `ms-foundry-chatbot-db:local` (based on `pgvector/pgvector:pg16`) |
| pgadmin | 127.0.0.1:5050 → 80 | `ms-foundry-chatbot-pgadmin:local` (based on `dpage/pgadmin4:9.18`) |

Compose builds all four app images with the `ms-foundry-chatbot-` prefix and adds
`com.ms-foundry-chatbot.project` and service-specific labels to the images and containers.

## Security

This is a localhost-only dev setup with no login. See [docs/security-and-assumptions.md](docs/security-and-assumptions.md) for the assumptions it relies on and what to change before exposing it.

## Dependencies

All Python dependencies for every mode are pinned in `api/requirements.txt` (the root `requirements.txt` includes it):
`langchain-core` 1.9.6, `langchain-openai` 1.6.6 (local and azure), `langchain-google-genai` 4.6.1 (gemini),
`langgraph` 1.2.12, `langchain-postgres` 0.0.18. `langchain-google-genai` 4.6.1 needs `langchain-core` 1.9.4 or newer,
which is why core is pinned at 1.9.6.

## Local development without Docker

```bash
docker compose up -d db
cd api && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt   # one file covers all three modes
APP_MODE=local DATABASE_URL=postgresql://chatbot:change-me@localhost:5432/chatbot uvicorn app.main:app --reload
cd ui && npm ci && npm run dev    # http://localhost:5173, proxies /api to :8000
```
