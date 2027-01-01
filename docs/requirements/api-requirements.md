# API and platform requirements

Points, status and sprint rules are explained in [README.md](README.md).

## Baseline (already built)

### API-001: Select the model provider with APP_MODE

**Points:** 3 | **Priority:** High | **Status:** Implemented, not verified

The API shall use one provider setup, chosen by APP_MODE=local, gemini or azure, with no auto-detection. Planned change: API-039 (Azure only).

**Acceptance criteria**

- local: OpenAI chat and Ollama embeddings.
- gemini: Gemini chat and embeddings.
- azure: Azure AI Foundry chat and embeddings.
- Each mode starts and answers a message with valid credentials.

**How to test:** Start once per mode and send a message.

**Source:** api/app/config.py, api/app/llm.py

### API-002: Fail at startup on bad configuration

**Points:** 2 | **Priority:** High | **Status:** Implemented, not verified

The API shall not start with an unset mode or missing settings. Planned change: API-036 and API-039 (Azure settings only).

**Acceptance criteria**

- Unset APP_MODE aborts startup.
- Missing variables for the mode are listed by name; no values are logged.
- A URL given as AZURE_OPENAI_EMBEDDING_DEPLOYMENT is rejected.

**How to test:** Start with each bad configuration and read the logs.

**Source:** `api/app/config.py`

### API-003: Azure endpoint handling

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

Azure configuration shall accept a separate embedding resource and project endpoints. Planned change: API-039 (Azure becomes the only setup).

**Acceptance criteria**

- AZURE_OPENAI_EMBEDDING_ENDPOINT and _API_KEY, if set, are used for embeddings only.
- A Foundry project endpoint containing /api/projects/ is reduced to the resource root.

**How to test:** Unit test of settings and client construction.

**Source:** api/app/config.py, api/app/llm.py

### API-004: Liveness and readiness endpoints

**Points:** 1 | **Priority:** High | **Status:** Implemented, not verified

The API shall expose health endpoints.

**Acceptance criteria**

- GET /api/healthz returns 200 with status, provider and rag_enabled.
- GET /api/readyz returns 200 when the database answers.
- GET /api/readyz returns 503 when it does not.

**How to test:** curl with the database running and stopped.

**Source:** `api/app/routers/health.py`

### API-005: Streamed chat endpoint

**Points:** 5 | **Priority:** High | **Status:** Implemented, not verified

POST /api/chat shall stream the reply as server-sent events.

**Acceptance criteria**

- The first event is 'meta' with conversation_id.
- Text arrives as 'token' events, followed by 'done'.
- The response is text/event-stream with Cache-Control: no-cache.

**How to test:** curl -N POST /api/chat.

**Source:** `api/app/routers/chat.py`

### API-006: Validate chat requests

**Points:** 1 | **Priority:** High | **Status:** Implemented, not verified

The chat endpoint shall reject invalid input.

**Acceptance criteria**

- An empty message or one over 20,000 characters returns 422.
- A conversation_id that is not a UUID returns 422.

**How to test:** API tests at the boundaries.

**Source:** `api/app/routers/chat.py`

### API-007: Hide provider error detail

**Points:** 1 | **Priority:** High | **Status:** Implemented, not verified

Model failures shall not expose provider details to the client.

**Acceptance criteria**

- The stream ends with an 'error' event carrying a generic message.
- The full exception is written to the API log.

**How to test:** Force a provider failure with an invalid key.

**Source:** `api/app/routers/chat.py`

### API-008: Keep conversation memory

**Points:** 3 | **Priority:** High | **Status:** Implemented, not verified

The API shall remember context per conversation, stored in Postgres.

**Acceptance criteria**

- A follow-up in the same conversation can use earlier messages.
- History survives an API restart.
- A new conversation gets a title from the first 60 characters of its first message.
- updated_at changes after each exchange.

**How to test:** Two-turn chat, restart the API, ask a third turn.

**Source:** api/app/routers/chat.py, api/app/main.py

### API-009: List conversations and read messages

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

The API shall return conversations and their messages.

**Acceptance criteria**

- GET /api/conversations is ordered by updated_at, newest first.
- GET /api/conversations/{id}/messages returns only user and assistant messages with text.
- An unknown id returns 404.

**How to test:** API tests.

**Source:** `api/app/routers/conversations.py`

### API-010: Delete a conversation

**Points:** 1 | **Priority:** Medium | **Status:** Implemented, not verified

DELETE /api/conversations/{id} shall remove a conversation and its stored history.

**Acceptance criteria**

- Returns 204.
- The conversation and its checkpoint rows are gone.
- An unknown id also returns 204 (current behaviour).

**How to test:** API test plus database query.

**Source:** `api/app/routers/conversations.py`

### API-011: Upload and index a document

**Points:** 3 | **Priority:** High | **Status:** Implemented, not verified

POST /api/documents shall index PDF, TXT and MD files.

**Acceptance criteria**

- Success returns 201 with document_id, source and chunks.
- Another extension returns 415.
- A file over MAX_UPLOAD_MB (default 20) returns 413.
- A file with no extractable text returns 422.
- Directory parts are stripped from the file name.

**How to test:** API tests with sample files.

**Source:** api/app/routers/documents.py, api/app/ingest.py

### API-012: Split documents on natural boundaries

**Points:** 8 | **Priority:** High | **Status:** Implemented, verified by automated test

Documents shall be chunked by paragraph, heading and topic, without overlap.

**Acceptance criteria**

- Chunk bodies do not exceed the size limit (an added heading prefix is extra).
- Long paragraphs split at sentence boundaries.
- A markdown heading starts a new chunk and is carried as context.
- A topic change starts a new chunk.
- Code fences are not split at blank lines.
- PDF chunks record page and page_end.
- If topic embedding fails, structural chunking still works.

**How to test:** Automated: api/tests/test_chunking.py (8 tests passed on 2026-12-31).

**Source:** `api/app/chunking.py`

### API-013: Answer from documents with citations

**Points:** 3 | **Priority:** High | **Status:** Implemented, not verified

The agent shall search uploaded documents when relevant and cite them.

**Acceptance criteria**

- A question about an uploaded file is answered from it, naming the file (and page for PDFs).
- The search returns up to RETRIEVAL_K passages (default 4).
- When the documents do not cover a question, the reply says so.

**How to test:** Manual test with a known file. Model output varies, so record the transcript.

**Source:** `api/app/graph.py`

### API-014: Separate vectors by provider

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

Each mode shall use its own vector collection. Planned change: API-037 and API-039.

**Acceptance criteria**

- azure uses the configured collection name; local and gemini add a suffix.
- A document uploaded in one mode is not listed or searched in another.

**How to test:** Upload, switch mode, list documents.

**Source:** `api/app/config.py`

### API-015: List and delete documents

**Points:** 2 | **Priority:** Medium | **Status:** Implemented, not verified

The API shall list and delete indexed documents.

**Acceptance criteria**

- GET /api/documents returns document_id, source and chunk count.
- DELETE returns 204 and removes all chunks of that document.
- An unknown document returns 404.

**How to test:** API tests.

**Source:** `api/app/routers/documents.py`

### API-016: Run locally with persistent data

**Points:** 3 | **Priority:** High | **Status:** Implemented, not verified

The stack shall run with docker compose and keep its data.

**Acceptance criteria**

- docker compose up --build starts db, api, ui and pgadmin.
- The API waits for a healthy database.
- Published ports bind to 127.0.0.1 only.
- API and UI containers run as non-root.
- Data survives docker compose down followed by up.

**How to test:** Fresh-clone run and inspection of docker compose ps.

**Source:** `docker-compose.yml`

### API-032: Core: use uploaded PDFs as a reference in later questions

**Points:** 1 | **Priority:** High | **Status:** Implemented, not verified

A user shall be able to load any PDF that contains text and have later questions answered from it. This covers UI-010, API-011 and API-013. Planned change: API-039 (no mode switching).

**Acceptance criteria**

- PDFs on unrelated subjects can be uploaded; no particular document type or template is required.
- A later question, in a new conversation and after a restart, is answered from the document and names the file and page.
- The document stays available until it is deleted.
- This holds within one APP_MODE; after changing mode the document must be uploaded again.

**How to test:** Upload two unrelated PDFs, restart the stack, ask about each in new conversations and keep the transcript.

**Source:** api/app/ingest.py, api/app/graph.py

## Sprint 1: Defects and API tests

### API-017: Return a clear error for a damaged PDF

**Points:** 2 | **Priority:** High | **Status:** Planned

A PDF that cannot be parsed shall be rejected with a client error.

**Acceptance criteria**

- A corrupt or encrypted unreadable PDF returns 422 with a readable message.
- No chunks are stored.

**How to test:** API test with a damaged file.

**Source:** api/app/ingest.py (parser errors are not caught; by code reading this gives a 500)

### API-018: Correct configuration error messages

**Points:** 1 | **Priority:** Low | **Status:** Planned

Error messages shall name the settings that are actually needed.

**Acceptance criteria**

- The disabled-upload message names the Azure embedding settings.

**How to test:** Unit test.

**Source:** `api/app/deps.py`

### API-019: Automated API tests

**Points:** 8 | **Priority:** High | **Status:** Planned

API requirements API-002 to API-011 and API-015 shall have automated tests with a stub model.

**Acceptance criteria**

- Tests run with one command and need no provider key.
- Each test names the requirement ID it covers.

**How to test:** Run the suite.

**Source:** `api/tests/`

## Sprint 2: Any PDF as a reference

### API-036: Embed documents with text-embedding-3-large hosted in Azure only

**Points:** 5 | **Priority:** High | **Status:** Planned

All document and query embeddings shall use a text-embedding-3-large deployment in Azure (Azure AI Foundry).

**Acceptance criteria**

- Upload, topic-based chunking and retrieval all use the Azure text-embedding-3-large deployment (3072 dimensions).
- No setting selects a different embedding model or provider.
- The Azure embedding endpoint, key and deployment name are required; startup fails without them.
- The deployed model is confirmed to be text-embedding-3-large and recorded.
- Ollama and Gemini embedding settings are removed from code, .env.example and documentation.

**How to test:** Start the stack, upload a PDF, ask about it, check the stored vector dimension and the Azure deployment's model.

**Source:** api/app/llm.py, api/app/config.py

### API-037: Use one document collection

**Points:** 3 | **Priority:** High | **Status:** Planned

Documents shall be stored in a single collection.

**Acceptance criteria**

- All uploads and searches use one collection.
- Documents indexed with earlier embedding models are never mixed into it.
- Users are told to upload earlier documents again.

**How to test:** Upload, restart, ask about the document and inspect the collection.

**Source:** api/app/config.py, api/app/vectorstore.py

### API-039: Use Azure only for chat

**Points:** 3 | **Priority:** High | **Status:** Planned

Chat shall use an Azure deployment only. This replaces the APP_MODE choice between local, gemini and azure.

**Acceptance criteria**

- Chat uses the configured Azure deployment.
- APP_MODE and the OpenAI, Gemini and Ollama settings, code and packages are removed.
- Startup fails with the names of any missing Azure settings.
- /api/healthz still reports the provider as azure.
- README, .env.example and project instructions describe Azure only.

**How to test:** Start with Azure settings only and send a message; search the repository for removed settings.

**Source:** api/app/llm.py, api/app/config.py, api/requirements.txt

### API-033: Read scanned PDFs

**Points:** 8 | **Priority:** High | **Status:** Planned

Pages without a text layer shall be read with OCR.

**Acceptance criteria**

- A fully scanned PDF is indexed and can be cited by page.
- In a mixed PDF, scanned pages are not silently dropped.
- If a page cannot be read, the user is told which.

**How to test:** Upload scanned and mixed samples.

**Source:** api/app/ingest.py (today a fully scanned PDF returns 422; pages without text are skipped silently)

### API-035: Check answers across varied PDFs

**Points:** 3 | **Priority:** High | **Status:** Planned

Retrieval shall be checked on different kinds of PDF.

**Acceptance criteria**

- The sample set includes reports, tables, multi-column pages and several documents at once.
- Each sample has questions with expected answers and pages.
- Results are recorded and failures logged as defects.

**How to test:** Run the question set and record results.

**Source:** api/app/chunking.py, api/app/graph.py

## Sprint 3: UI tests and verification

### API-034: Index large PDFs reliably

**Points:** 5 | **Priority:** Medium | **Status:** Planned

Indexing a large PDF shall not time out or leave the user unsure of the result.

**Acceptance criteria**

- A PDF near the size limit either completes and appears in the list, or fails with a clear message and stores nothing.
- Indexing longer than 300 seconds does not produce a gateway error.

**How to test:** Upload a large PDF through port 3000.

**Source:** api/app/routers/documents.py, ui/nginx/default.conf.template (300 s proxy timeout)

### API-020: End-to-end verification of the baseline

**Points:** 5 | **Priority:** High | **Status:** Planned

Baseline requirements, as changed by Sprint 2, shall be verified on the running stack with Azure.

**Acceptance criteria**

- A dated record lists pass or fail per requirement.
- Failures are logged as defects.
- Passing items are moved to Done.

**How to test:** Review the record.

**Source:** All baseline items

### API-021: Check the Host header

**Points:** 2 | **Priority:** Medium | **Status:** Planned

The API and UI servers shall reject unexpected Host headers (finding F6).

**Acceptance criteria**

- A request with a foreign Host is rejected.
- localhost and internal service names still work.

**How to test:** curl with a forged Host header.

**Source:** api/app/main.py, ui/nginx/default.conf.template

## Sprint 4: Hardening

### API-022: Limit request rates and cost

**Points:** 5 | **Priority:** Medium | **Status:** Planned

Chat and upload shall be rate limited (finding F4).

**Acceptance criteria**

- Requests above a configured limit return 429.
- Limits are set by environment variable.

**How to test:** Load test above the limit.

**Source:** `api/app/routers/`

### API-023: Bound PDF processing

**Points:** 5 | **Priority:** Medium | **Status:** Planned

PDF parsing shall have resource limits (finding F9).

**Acceptance criteria**

- A PDF above the page limit is rejected.
- Parsing past a time limit is aborted and the API stays responsive.

**How to test:** Test with large and decompression-bomb samples.

**Source:** `api/app/ingest.py`

### API-024: Test resistance to prompt injection

**Points:** 3 | **Priority:** Medium | **Status:** Planned

The agent shall be checked against hostile document text (finding F3).

**Acceptance criteria**

- A test set of injected documents and expected safe behaviour exists.
- The agent has no tool that changes data, or such a tool asks for confirmation.

**How to test:** Run the test set and record results.

**Source:** `api/app/graph.py`

### API-025: Pin images and audit dependencies

**Points:** 3 | **Priority:** Low | **Status:** Planned

Builds shall be reproducible and dependencies audited (finding F11).

**Acceptance criteria**

- Base images are pinned by digest.
- A documented command runs pip-audit and npm audit.

**How to test:** Inspect Dockerfiles and run the command.

**Source:** `Dockerfiles`

### API-026: Harden containers

**Points:** 2 | **Priority:** Low | **Status:** Planned

Containers shall run with reduced privileges (finding F10).

**Acceptance criteria**

- cap_drop and no-new-privileges are set for api and ui.
- The stack still passes its health checks.

**How to test:** docker inspect and health checks.

**Source:** `docker-compose.yml`

## Sprint 5: Users and access

### API-040: Set up Microsoft Entra ID for sign-in

**Points:** 3 | **Priority:** High | **Status:** Planned

The application shall be registered in Microsoft Entra ID as the identity provider for the UI and API.

**Acceptance criteria**

- App registrations, redirect URIs and API scope exist for local development and Azure.
- Who may sign in is decided and enforced (named users or a group).
- Tenant and client IDs are configuration; any secret is held in an Azure secret store.
- Setup steps are documented.

**How to test:** Sign in with an allowed and a disallowed account.

**Source:** Azure configuration (none exists today)

### API-027: Authenticate API requests

**Points:** 8 | **Priority:** High | **Status:** Planned

All endpoints except health checks shall require a signed-in user, proven by a Microsoft Entra ID access token (finding F1). Depends on API-040.

**Acceptance criteria**

- Requests with no token, an expired token or a token for another application return 401.
- Health endpoints stay open.

**How to test:** API tests.

**Source:** `api/app/deps.py`

### API-028: Restrict data to its owner

**Points:** 8 | **Priority:** High | **Status:** Planned

Conversations, documents and retrieval shall be filtered by user (finding F1).

**Acceptance criteria**

- User B cannot list, read, continue or delete user A's data and receives 404.
- Retrieval never returns another user's passages.

**How to test:** Two-user API tests.

**Source:** api/app/routers/, api/app/graph.py

## Sprint 6: Exposure readiness

### API-029: Close development-only access

**Points:** 3 | **Priority:** High | **Status:** Planned

A production configuration shall not expose the database, API port or pgAdmin.

**Acceptance criteria**

- Only the UI entry point is published.
- pgAdmin is absent.

**How to test:** Inspect the configuration and scan ports.

**Source:** `docker-compose.yml`

### API-030: Serve over TLS

**Points:** 3 | **Priority:** High | **Status:** Planned

Traffic shall be encrypted when the app is exposed.

**Acceptance criteria**

- HTTPS is served and HTTP redirects to it.
- Strict-Transport-Security is set.

**How to test:** curl -I over HTTP and HTTPS.

**Source:** `ui/nginx/`

### API-038: Deploy the application to Azure

**Points:** 8 | **Priority:** High | **Status:** Planned

The UI, API and database shall run in Azure. Hosting services are to be chosen.

**Acceptance criteria**

- The UI and API run from the same container images as local development.
- The database is Postgres with pgvector, and data survives restarts and redeployments.
- Secrets are held in an Azure secret store, not in images or files.
- Health endpoints are used by the platform.
- Deployment steps are repeatable and documented.

**How to test:** Deploy to a clean environment and run the baseline checks.

**Source:** Deployment configuration (none exists today)

### API-031: Per-user quotas

**Points:** 5 | **Priority:** Medium | **Status:** Planned

Each user shall have a usage quota.

**Acceptance criteria**

- Exceeding the quota returns 429.
- Usage per user can be queried.

**How to test:** API tests.

**Source:** `api/app/`
