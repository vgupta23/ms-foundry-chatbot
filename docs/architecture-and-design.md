# Foundry Chatbot — Architecture & Design

Updated 2026-12-26 · multi-provider (`APP_MODE`: local, gemini, azure)

## Overview

The chatbot runs as containers on Docker Desktop: a React UI, a FastAPI + LangGraph API, Postgres with pgvector, and a pgAdmin dev tool. One global setting, `APP_MODE` in `.env`, decides where the models come from:

| `APP_MODE` | Chat | Embeddings |
| --- | --- | --- |
| `local` | OpenAI API (`OPENAI_API_KEY`) | Local Ollama model on the host |
| `gemini` | Google Gemini | Google Gemini |
| `azure` | Azure AI Foundry deployment | Azure AI Foundry deployment |

- **Working in all modes:** streamed chat, per-conversation memory, conversation history in a sidebar, markdown rendering, document upload and retrieval (RAG) with citations. All three modes were tested end to end (upload a file, ask about it, answer cites the file).
- **Out of scope for now:** login, Kubernetes manifests, CI/CD. The containers are already built to move to a cluster later.

## Architecture

![Deployment architecture: containers plus the model provider chosen by APP_MODE](images/architecture.svg)

The UI container serves the React app and forwards every `/api` call to the API container, so the browser never calls the API or a model provider directly. The API talks to exactly one provider set at a time, chosen by `APP_MODE`; the other boxes in the diagram are inactive. Ollama runs on the host (reached as `host.docker.internal:11434`), not in compose.

## UI components

The UI is a React 18 + TypeScript app built by Vite and served as static files by unprivileged nginx on port 8080. There is no global state library: `App.tsx` holds all state and passes it down as props.

| Component | File | Responsibility |
| --- | --- | --- |
| App | `src/App.tsx` | Holds conversations, messages, documents, active conversation, streaming flag; wires every handler |
| Sidebar | `src/components/Sidebar.tsx` | New chat, conversation list (title + relative time, delete), document list |
| UploadButton | `src/components/UploadButton.tsx` | File picker for .pdf/.txt/.md, busy state; hidden when `rag_enabled` is false |
| ChatWindow | `src/components/ChatWindow.tsx` | Message list, empty state, auto-scroll unless the user scrolled up |
| MessageBubble | `src/components/MessageBubble.tsx` | User text as plain text; assistant text as Markdown (GFM + highlight.js), copy button on code blocks, no raw HTML |
| ModeBadge | `src/components/ModeBadge.tsx` | Top-right pill showing the active `APP_MODE` (Local / Gemini / Azure, colour-coded, tooltip lists chat and embedding source). Read once at start from `/api/healthz` (`provider`) |
| Composer | `src/components/Composer.tsx` | Textarea (Enter sends, Shift+Enter newline), Send / Stop buttons |
| API client | `src/api/client.ts` | `fetch` wrappers for every endpoint and the SSE stream parser |
| nginx config | `nginx/default.conf.template` | Serves the bundle with SPA fallback; proxies `/api/` to `${API_UPSTREAM}` with buffering off |

The bundle has no API URL baked in: every call uses the relative path `/api`. In development, the Vite dev server proxies `/api` to `localhost:8000` the same way.

## API components

The API is a FastAPI app on Python 3.12 whose startup builds one LangGraph agent and shares it with every request. Only `llm.py` knows which model provider is in use (it branches on `settings.mode`).

| Module | File | Responsibility |
| --- | --- | --- |
| App + lifespan | `app/main.py` | Validates the selected mode's config (`validate_mode()`), opens the Postgres pool, sets up the checkpointer and `conversations` table, builds the vector store and graph |
| Settings | `app/config.py` | Reads env vars / `.env` (pydantic-settings), reads `APP_MODE` (required, no auto-detect), validates the mode's variables, names the vector collection, normalizes a Foundry project URL to the resource root |
| Model factory | `app/llm.py` | `get_chat_model()` and `get_embeddings()` for `local`, `gemini` or `azure` |
| Vector store | `app/vectorstore.py` | `PGVector` store (langchain-postgres) on a per-mode collection (`documents`, `documents_local`, `documents_gemini`) |
| Agent graph | `app/graph.py` | `create_react_agent` with the `retrieve_documents` tool and the system prompt; the tool is omitted only if no vector store is given (all current modes provide one) |
| Ingestion | `app/ingest.py` | PDF/TXT/MD load, smart chunking via `app/chunking.py` (chunks end on paragraph boundaries, start at headings, and break where adjacent-paragraph embeddings show a topic shift; max 1,000 characters, no overlap; each chunk is prefixed with its heading path), embed and store with `document_id` + `source` metadata |
| Dependencies | `app/deps.py` | Hands the pool, graph, checkpointer and vector store to routes; the single place to add auth later |
| Chat router | `app/routers/chat.py` | `POST /api/chat`, streams the agent's tokens as SSE |
| Conversations router | `app/routers/conversations.py` | List, read messages, delete |
| Documents router | `app/routers/documents.py` | Upload, list, delete |
| Health router | `app/routers/health.py` | `/api/healthz` (liveness + mode + `rag_enabled`), `/api/readyz` (DB check) |

The agent follows the ReAct loop: the model either answers or calls `retrieve_documents`, which runs a similarity search (top 4 chunks) and returns the text with source filenames for citation.

## UI ↔ API communication

The UI calls the API only through nginx at the relative path `/api`, as JSON over HTTP; chat replies come back as server-sent events (SSE) on the same POST response. nginx forwards `/api/` to `http://api:8000` on the compose network, so the browser needs no CORS and no API hostname.

| Method | Path | Used by | Returns |
| --- | --- | --- | --- |
| POST | `/api/chat` | Composer send | SSE stream (see below) |
| GET | `/api/conversations` | Sidebar load / refresh | `[{id, title, created_at, updated_at}]`, newest first |
| GET | `/api/conversations/{id}/messages` | Selecting a conversation | `[{role, content}]` |
| DELETE | `/api/conversations/{id}` | Sidebar delete | 204 |
| POST | `/api/documents` | Upload button (multipart `file`) | `{document_id, source, chunks}`; 413 / 415 / 422 / 503 on errors |
| GET | `/api/documents` | Sidebar load | `[{document_id, source, chunks}]` |
| DELETE | `/api/documents/{id}` | Document delete | 204 |
| GET | `/api/healthz` | UI start (reads `rag_enabled`); container health check | `{status, provider (= APP_MODE), rag_enabled}` |
| GET | `/api/readyz` | Operators / future k8s readiness probe | `{status}` or 503 |

![Chat turn sequence: POST + server-sent events](images/chat-sequence.svg)

The request body is `{message, conversation_id?}`; without an id the API creates a conversation. Each SSE event is one `data: <json>` line followed by a blank line:

```
data: {"type":"meta","conversation_id":"<uuid>"}
data: {"type":"token","content":"Hel"}
data: {"type":"token","content":"lo"}
data: {"type":"done"}
data: {"type":"error","message":"..."}   (instead of done, on failure)
```

For every function involved in one chat turn, see [Chat request sequence](chat-request-sequence.md).

`EventSource` only supports GET, so `client.ts` reads the `fetch` response body with a stream reader and splits on blank lines. Streaming works end to end because nginx has `proxy_buffering off` and the API sends `X-Accel-Buffering: no`. The Stop button aborts the fetch with an `AbortController`.

## API ↔ model providers

`APP_MODE` is required; there is no auto-detection. At startup `settings.validate_mode()` checks that the mode's variables are set and exits with the missing variable **names** (never values) if not. Clients are created once and shared. No network call happens at startup; the first provider call is the first chat or upload. Provider errors (bad key, missing model, throttling) reach the UI as a generic SSE `error` event; the detail stays in the API log.

| | `local` | `gemini` | `azure` |
| --- | --- | --- | --- |
| Chat client | `ChatOpenAI` → `api.openai.com` | `ChatGoogleGenerativeAI` (native Gemini API) | `ChatOpenAI` on `{endpoint}/openai/v1/` with the Responses API |
| Embeddings client | `OpenAIEmbeddings` → Ollama `/v1` | `OpenAIEmbeddings` → Google's OpenAI-compatible endpoint | `AzureOpenAIEmbeddings` |
| Required variables | `OPENAI_API_KEY`, `OLLAMA_BASE_URL`, `OLLAMA_EMBEDDING_MODEL` | `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL` | `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_CHAT_DEPLOYMENT`, `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` |
| Optional | `OPENAI_CHAT_MODEL` (default `gpt-4o-mini`) | `GEMINI_BASE_URL` | `AZURE_OPENAI_API_VERSION`, `AZURE_OPENAI_EMBEDDING_ENDPOINT` / `_API_KEY` (embeddings on another resource) |
| Vector collection | `documents_local` | `documents_gemini` | `documents` |

**Design notes**

- **Gemini chat uses the native client**, not the OpenAI-compatible endpoint. Gemini requires its `thought_signature` to be echoed back after every tool call and `langchain-openai` drops it, which made every retrieval question fail with a 400. `langchain-google-genai` handles it. Embeddings do not involve tool calls, so they use the compatible endpoint.
- **Azure** uses the v1 endpoint with the Responses API because newer reasoning deployments reject function tools on `/chat/completions`. A Foundry project URL (`.../api/projects/<proj>`) in `AZURE_OPENAI_ENDPOINT` is trimmed to the resource root by a validator, and `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` must be a deployment name, not a URL.
- **Local** sends raw strings to Ollama (`check_embedding_ctx_length=False`) because Ollama rejects tiktoken token ids; the Gemini embeddings client does the same.
- **Embedding dimensions differ by provider**, so each mode writes to its own pgvector collection. Switching modes does not break anything, but documents uploaded in one mode are not visible in another; re-upload them.
- **Latency:** Gemini preview models can return 503 "high demand". The client retries (`max_retries=3`), so a single answer can take minutes at peak.

## Data layer

All state lives in one Postgres 16 database (`chatbot`) with the pgvector 0.8.6 extension, so the UI and API containers stay stateless. The API reaches it at `db:5432` through a psycopg connection pool (up to 10 connections).

| Table | Owner | Holds |
| --- | --- | --- |
| `conversations` | App (`main.py`) | One row per chat: `id` (UUID), `title` (first 60 chars of the first message), `created_at`, `updated_at` |
| `checkpoints`, `checkpoint_blobs`, `checkpoint_writes`, `checkpoint_migrations` | LangGraph `AsyncPostgresSaver` | Full message state per conversation, keyed by `thread_id` = conversation id |
| `langchain_pg_collection` | langchain-postgres | Vector collections (`documents`, `documents_local`, `documents_gemini`: one per mode) |
| `langchain_pg_embedding` | langchain-postgres | One row per chunk: text, embedding vector, metadata (`document_id`, `source`, `page`, `page_end`, `section`) |

The message history shown in the UI is read from the LangGraph checkpoint, not a separate messages table. Deleting a conversation removes its row and its checkpoint thread; deleting a document removes every chunk with its `document_id`.

**Persistence.** The named Docker volume `pgdata` is mounted at `/var/lib/postgresql/data` in the `db` container. Data survives container rebuilds and `docker compose down`; only `docker compose down -v` deletes it. `db/init/01-extensions.sql` enables the `vector` extension the first time the volume is initialized.

## Deployment and configuration

One `docker-compose.yml` runs all three services on Docker Desktop, and `docker compose up --build -d` is the only command needed. Start order is enforced by health checks: `db` healthy → `api` healthy → `ui`.

| Service | Base image (Docker Hub) | Host → container port | Runs as | Health check |
| --- | --- | --- | --- | --- |
| `ui` | `node:22-alpine` (build) → `nginxinc/nginx-unprivileged:stable-alpine` | 3000 → 8080 | nginx (non-root) | — |
| `api` | `python:3.12-slim` | 8000 → 8000 | `appuser` (uid 10001) | `GET /api/healthz` every 15 s |
| `db` | `pgvector/pgvector:pg16` | 5432 → 5432 | postgres | `pg_isready` every 5 s |

**Configuration.** Compose passes `.env` to the API with `env_file`, and builds `DATABASE_URL` from the `POSTGRES_*` values so the password is defined once. `.env` is listed in both `.dockerignore` files and never enters an image; `.env.example` documents every variable with placeholders. The UI gets only `API_UPSTREAM=http://api:8000`, substituted into the nginx config at container start.

**Dependencies are pinned:** Python packages with `==` in `requirements.txt` in one file that covers all three modes (FastAPI 0.141.1, LangGraph 1.2.12, langchain-core 1.9.6, langchain-openai 1.6.6, langchain-google-genai 4.6.1, langchain-postgres 0.0.18). `langchain-google-genai` 4.6.1 requires `langchain-core` 1.9.4 or newer, which sets the core pin, npm packages with exact versions plus `package-lock.json` (React 18.3.1, Vite 8.3.1).

| URL | What |
| --- | --- |
| http://localhost:3000 | Chat UI |
| http://localhost:8000/docs | API reference (Swagger) |
| localhost:5432 | Postgres, credentials from `.env` |

After editing `.env`, run `docker compose up -d api` to recreate the API container; a restart alone does not reload it.

## Security, limitations and next steps

The setup is built for a single developer on localhost: it has no login, and ports 8000 and 5432 are published to the host alongside the UI.

- **Secrets:** provider keys live only in `.env` (git-ignored; `.env.example` holds placeholders) and container environment variables; it is not in any image, and startup errors name missing variables without printing values.
- **Rendering:** assistant markdown is rendered without raw HTML or images, so model output cannot inject markup, scripts or image-based data exfiltration. nginx adds a Content-Security-Policy that blocks remote images and scripts.
- **Error detail:** SSE `error` events carry a generic message; provider error text stays in the API log.
- **Full review:** see [security-and-assumptions.md](security-and-assumptions.md) for the design assumptions (single trusted user, loopback-only, trusted uploads) and the list of open findings, including prompt injection through documents, missing rate limits and DNS rebinding.
- **Agent API:** `create_react_agent` still works in LangGraph 1.2 but is deprecated in favour of LangChain's `create_agent`; migrating later touches only `graph.py` and the node-name filter in `chat.py`.

Next steps:

- [ ] Add authentication through `app/deps.py` before exposing the app beyond localhost
- [ ] Stop publishing ports 8000 and 5432 outside development
- [ ] Test the Azure separate-embedding-resource override (`AZURE_OPENAI_EMBEDDING_ENDPOINT`)
- [ ] Write Kubernetes manifests reusing the same images, env var names and health endpoints, with keys in k8s Secrets and Postgres as a StatefulSet or managed service
