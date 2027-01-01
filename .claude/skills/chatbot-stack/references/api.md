# API (FastAPI + LangGraph)

## Dependencies (`api/requirements.txt`)

One pinned file covers every `APP_MODE`, so a single `pip install -r requirements.txt` works for all of them (the repo-root `requirements.txt` just includes it). Current pins: `langchain-core==1.9.6`, `langchain-openai==1.6.6` (local + azure), `langchain-google-genai==4.6.1` (gemini), `langgraph==1.2.12`, `langgraph-checkpoint-postgres==3.1.2`, `langchain-postgres==0.0.18`, `langchain-text-splitters==1.1.2`, plus FastAPI, uvicorn, pydantic-settings, python-multipart, psycopg and pypdf. `langchain-google-genai` 4.6.1 requires `langchain-core>=1.9.4`, which is what sets the core pin. When bumping any pin, check resolution with a `pip install --dry-run` and re-test all three modes.

## Config (`app/config.py`)

`pydantic-settings`; every setting is an env var (`env_file=".env"`, `env_ignore_empty=True`). The one global switch is **`APP_MODE=local|gemini|azure`**, required, with no auto-detection:

| `APP_MODE` | Chat | Embeddings | Required variables |
|---|---|---|---|
| `local` | OpenAI API | local Ollama (OpenAI-compatible `/v1`) | `OPENAI_API_KEY`, `OLLAMA_BASE_URL`, `OLLAMA_EMBEDDING_MODEL` |
| `gemini` | Gemini | Gemini | `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL` |
| `azure` | Azure AI Foundry | Azure AI Foundry | `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_CHAT_DEPLOYMENT`, `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` |

`settings.validate_mode()` runs at startup and fails with the missing variable **names** (never values). `settings.collection_name` gives each mode its own pgvector collection (`documents` for azure, `documents_local`, `documents_gemini`) because embedding dimensions differ. Validators: `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` must be a name, not a URL; a Foundry project URL in an endpoint is trimmed to the resource root. Optional: `AZURE_OPENAI_EMBEDDING_ENDPOINT` / `_API_KEY` for embeddings on a different resource, `OPENAI_CHAT_MODEL` (default `gpt-4o-mini`), `GEMINI_BASE_URL`. Read `api/app/config.py` for the current code.

## Provider switch (`app/llm.py`)

The only module that knows about providers; everything else calls `get_chat_model()` and `get_embeddings()`, which branch on `settings.mode`:

- `local`: chat `ChatOpenAI`; embeddings `OpenAIEmbeddings(base_url=OLLAMA_BASE_URL, api_key="ollama", check_embedding_ctx_length=False)`.
- `gemini`: chat **`ChatGoogleGenerativeAI`** (native client). Do not use Google's OpenAI-compatible endpoint for chat: Gemini needs its `thought_signature` echoed back after each tool call, `langchain-openai` drops it, and every retrieval question then fails with a 400. Embeddings use `OpenAIEmbeddings` against the compatible endpoint with `check_embedding_ctx_length=False`. Gemini preview models can return 503 under load; keep `max_retries`.
- `azure`: chat `ChatOpenAI` on `{endpoint}/openai/v1/` with `use_responses_api=True` (newer reasoning deployments reject function tools on `/chat/completions`); embeddings `AzureOpenAIEmbeddings`.

RAG is always on: every mode requires an embedding model, so the vector store and `retrieve_documents` tool are always built.

## Vector store (`app/vectorstore.py`)

```python
from langchain_postgres import PGVector
from .config import settings
from .llm import get_embeddings

def get_vectorstore() -> PGVector:
    return PGVector(
        embeddings=get_embeddings(),
        collection_name=settings.vector_collection,
        connection=settings.sqlalchemy_url,
        use_jsonb=True,
    )
```

Create it once during lifespan and store it on `app.state`. Store `source` (the filename) and `document_id` in each chunk's metadata, so a document can be listed and deleted as a unit.

## Agent graph (`app/graph.py`)

- Use `langgraph.prebuilt.create_react_agent(model, tools=[retrieve_documents], prompt=SYSTEM_PROMPT, checkpointer=checkpointer)`.
- `retrieve_documents(query: str) -> str` is a `@tool` that runs a similarity search with `k=settings.retrieval_k` and returns each chunk under a label `[source: <file>, page N]` (or `page N-M` when the chunk has `page_end`). The docstring tells the model to use the tool when a question may relate to uploaded documents.
- The system prompt tells the model to cite source filenames (and pages for PDFs, e.g. `(source: report.pdf, page 3)`) when it uses retrieved content, and to answer normally when no documents are relevant.
- **Checkpointer:** use `AsyncPostgresSaver` from `langgraph.checkpoint.postgres.aio` with a dedicated `psycopg_pool.AsyncConnectionPool` whose connection kwargs are `autocommit=True, prepare_threshold=0, row_factory=dict_row`. Call `await checkpointer.setup()` once in lifespan. Check the current `langgraph-checkpoint-postgres` docs if the API differs.
- The conversation's `thread_id` is the conversation UUID, and it provides message memory across turns automatically.

## Conversations table

LangGraph checkpoints store messages but not a listable index of conversations. Create one table at startup (or in `db/init`):

```sql
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

The title is the first 60 characters of the first user message.

## Endpoints

All routes are prefixed with `/api`.

| Method | Path | Behaviour |
|---|---|---|
| GET | `/api/healthz` | Liveness check, with no external calls. Returns `{"status":"ok","provider":...}` |
| GET | `/api/readyz` | Runs `SELECT 1` against the DB. Returns 503 on failure |
| POST | `/api/chat` | Body `{message, conversation_id?}`. Creates a conversation when the ID is absent. Streams SSE |
| GET | `/api/conversations` | List ordered by `updated_at desc` |
| GET | `/api/conversations/{id}/messages` | Reads from `graph.aget_state({"configurable":{"thread_id":id}}).values["messages"]`, returning only human and AI messages that have non-empty text content, as `{role, content}` |
| DELETE | `/api/conversations/{id}` | Deletes the row and the checkpoints (`checkpointer.adelete_thread(id)`) |
| POST | `/api/documents` | Multipart `file`. Validates the extension (.pdf/.txt/.md) and size. Ingests, then returns `{document_id, source, chunks}` |
| GET | `/api/documents` | Distinct `document_id` and `source` values from the collection's metadata |
| DELETE | `/api/documents/{document_id}` | Deletes all chunks with that `document_id` |

### SSE contract for `POST /api/chat`

The UI depends on this contract, so keep it stable. Each event is one line, `data: <json>\n\n`:

```
data: {"type":"meta","conversation_id":"<uuid>"}
data: {"type":"token","content":"Hel"}
data: {"type":"token","content":"lo"}
data: {"type":"done"}
data: {"type":"error","message":"..."}         # sent instead of done on failure
```

Implementation:

```python
async def event_stream():
    yield sse({"type": "meta", "conversation_id": conv_id})
    try:
        async for chunk, meta in graph.astream(
            {"messages": [("user", req.message)]},
            config={"configurable": {"thread_id": conv_id}},
            stream_mode="messages",
        ):
            if isinstance(chunk, AIMessageChunk) and chunk.content and meta.get("langgraph_node") == "agent":
                yield sse({"type": "token", "content": chunk.content})
        yield sse({"type": "done"})
    except Exception as e:
        logger.exception("chat failed")
        yield sse({"type": "error", "message": str(e)})

return StreamingResponse(event_stream(), media_type="text/event-stream",
                         headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
```

Filter to the `agent` node so tool output isn't streamed to the user. Update `conversations.updated_at` after each turn.

## Ingestion (`app/ingest.py`)

1. Load the file. For PDFs, use `pypdf.PdfReader` and extract text page by page (1-based), keeping `page` in the metadata and skipping empty pages. For .txt and .md files, decode as UTF-8 with `errors="replace"`.
2. Split with `smart_split(pages, is_pdf=..., max_chars=chunk_size, min_chars=chunk_min_size, breakpoint_percentile=chunk_breakpoint_percentile, embeddings=vectorstore.embeddings)` from `app/chunking.py` (below).
3. Add `document_id` and `source` to every chunk's metadata and call `vectorstore.add_documents(chunks, ids=[f"{document_id}:{i}", ...])` in a threadpool (it is blocking).
4. Reject empty extractions, for example scanned PDFs with no text layer, by returning 422 with a clear message.

### Smart chunking (`app/chunking.py`)

Fixed-size splitting cuts sentences and mixes topics, so chunks are built from document structure and meaning instead. No overlap is needed because chunks always end on a boundary.

1. **Paragraph units.** Text files: split on blank lines. PDFs: pypdf returns one line per visual line with few blank lines, so rejoin lines, ending a paragraph at a blank line or at a line that ends a sentence and is visibly shorter than a full line. Keep markdown headings (`#`…`######`) and fenced code blocks (```` ``` ````/`~~~`) as their own units; list items stay separate. Each unit records its `page` and the current heading path.
2. **Fit.** Break any unit longer than `max_chars` at sentence boundaries, falling back to `RecursiveCharacterTextSplitter` for text with no sentence ends.
3. **Topic breaks.** Embed all units in one `embed_documents` call, compute the cosine distance between neighbours, and mark a break where the distance is above the `breakpoint_percentile` of all distances in the document. Skip this with fewer than 3 units. If embedding fails, log a warning and continue with structure only; never fail the upload because of it.
4. **Group.** Walk the units and start a new chunk when the next unit would exceed `max_chars`, at a heading (unless the chunk so far holds only headings), or at a topic break once the chunk has at least `min_chars`. Drop chunks that contain only headings.
5. **Context.** Prefix a chunk with `[Heading > Subheading]` when it doesn't start with its own heading, and set metadata `section` (the heading path), `page` (first page) and `page_end` (last page, only when it differs).

Unit tests live in `api/tests/test_chunking.py` (excluded from the image by `.dockerignore`). Use a deterministic fake `Embeddings` (one dimension per keyword topic) to test topic splits, plus a failing one to test the structure-only fallback. Cover heading splits, max size, PDF line rejoining and page ranges. Run them in the API image:

```bash
docker compose run --rm --no-deps -T -v ./api/tests:/app/tests -e DATABASE_URL=postgresql://x@db/x api \
  sh -c "pip install -q --user pytest && python -m pytest -q -p no:cacheprovider tests"
```

Changing chunking settings only affects new uploads. Re-upload documents to re-chunk them.

## Local dev without Docker (optional)

`cd api && python -m venv .venv && pip install -r requirements.txt && uvicorn app.main:app --reload`. On Windows, psycopg's async mode needs a selector event loop. Prefer running inside the container, and only add the `WindowsSelectorEventLoopPolicy` fix when running natively on Windows.
