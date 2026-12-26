# Containers and docker compose

All base images are official images from Docker Hub with pinned tags. Docker Desktop pulls them automatically on `docker compose up --build`. Compose builds all four services under app-specific `ms-foundry-chatbot-*` image names and applies project/service labels to the images and containers. The `db` and `pgadmin` Dockerfiles are thin wrappers around their pinned upstream images.

## `api/Dockerfile`

```dockerfile
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app ./app

RUN useradd --create-home --uid 10001 appuser
USER appuser

EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8000/api/healthz').status==200 else 1)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
```

`api/.dockerignore`: `.env`, `.venv`, `__pycache__`, `*.pyc`, `.pytest_cache`, `tests`.

## `ui/Dockerfile`

This is a multi-stage build: Node builds the static bundle, and unprivileged nginx serves it on port 8080, as a non-root user, which suits a cluster.

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
ENV API_UPSTREAM=http://api:8000
EXPOSE 8080
```

`ui/.dockerignore`: `node_modules`, `dist`, `.env`, `.env.*`.

## `db/Dockerfile` and `pgadmin/Dockerfile`

These preserve the upstream images while giving the local builds consistent app-specific image names:

```dockerfile
# db/Dockerfile
FROM pgvector/pgvector:pg16

# pgadmin/Dockerfile
FROM dpage/pgadmin4:9.18
```

## `ui/nginx/default.conf.template`

When the nginx image starts, it runs `envsubst` on the files in `/etc/nginx/templates/`, substituting only variables that are defined in the environment. That means `$uri` stays intact while `${API_UPSTREAM}` is replaced. The same image therefore works in compose and in k8s: only `API_UPSTREAM` changes.

```nginx
server {
    listen 8080;
    root /usr/share/nginx/html;
    index index.html;

    location /api/ {
        proxy_pass ${API_UPSTREAM};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
        proxy_buffering off;            # required for SSE streaming
        proxy_cache off;
        proxy_read_timeout 300s;
        client_max_body_size 25m;       # keep ≥ MAX_UPLOAD_MB
    }

    location / {
        try_files $uri $uri/ /index.html;   # SPA fallback
    }
}
```

## `db/init/01-extensions.sql`

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

This runs only when the `pgdata` volume is first initialized. The API must still be idempotent: `CREATE TABLE IF NOT EXISTS` and `checkpointer.setup()`.

## `docker-compose.yml`

```yaml
name: ms-foundry-chatbot

services:
  db:
    build:
      context: ./db
      labels:
        com.ms-foundry-chatbot.project: ms-foundry-chatbot
        com.ms-foundry-chatbot.service: db
    image: ms-foundry-chatbot-db:local
    labels:
      com.ms-foundry-chatbot.project: ms-foundry-chatbot
      com.ms-foundry-chatbot.service: db
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-chatbot}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
      POSTGRES_DB: ${POSTGRES_DB:-chatbot}
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./db/init:/docker-entrypoint-initdb.d:ro
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 5s
      timeout: 3s
      retries: 20

  api:
    build:
      context: ./api
      labels:
        com.ms-foundry-chatbot.project: ms-foundry-chatbot
        com.ms-foundry-chatbot.service: api
    image: ms-foundry-chatbot-api:local
    labels:
      com.ms-foundry-chatbot.project: ms-foundry-chatbot
      com.ms-foundry-chatbot.service: api
    restart: unless-stopped
    env_file: .env
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-chatbot}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB:-chatbot}
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "8000:8000"

  ui:
    build:
      context: ./ui
      labels:
        com.ms-foundry-chatbot.project: ms-foundry-chatbot
        com.ms-foundry-chatbot.service: ui
    image: ms-foundry-chatbot-ui:local
    labels:
      com.ms-foundry-chatbot.project: ms-foundry-chatbot
      com.ms-foundry-chatbot.service: ui
    restart: unless-stopped
    environment:
      API_UPSTREAM: http://api:8000
    depends_on:
      api:
        condition: service_healthy
    ports:
      - "3000:8080"

  # Web UI for browsing Postgres/pgvector data. Local dev tool only: bound to 127.0.0.1,
  # runs in desktop mode (no pgAdmin login), and the "db" server is pre-registered.
  pgadmin:
    build:
      context: ./pgadmin
      labels:
        com.ms-foundry-chatbot.project: ms-foundry-chatbot
        com.ms-foundry-chatbot.service: pgadmin
    image: ms-foundry-chatbot-pgadmin:local
    labels:
      com.ms-foundry-chatbot.project: ms-foundry-chatbot
      com.ms-foundry-chatbot.service: pgadmin
    restart: unless-stopped
    environment:
      PGADMIN_DEFAULT_EMAIL: ${PGADMIN_DEFAULT_EMAIL:-admin@example.com}
      PGADMIN_DEFAULT_PASSWORD: ${PGADMIN_DEFAULT_PASSWORD:-admin}
      PGADMIN_CONFIG_SERVER_MODE: "False"
      PGADMIN_CONFIG_MASTER_PASSWORD_REQUIRED: "False"
      PGADMIN_SERVER_JSON_FILE: /pgadmin4/servers.json
      PGPASS_LINE: db:5432:*:${POSTGRES_USER:-chatbot}:${POSTGRES_PASSWORD}
    # Write a pgpass from .env so the pre-registered server connects without a prompt.
    entrypoint: ["/bin/sh", "-c", "printf '%s\\n' \"$$PGPASS_LINE\" > /var/lib/pgadmin/pgpass && chmod 600 /var/lib/pgadmin/pgpass && exec /entrypoint.sh"]
    volumes:
      - pgadmin-data:/var/lib/pgadmin
      - ./pgadmin/servers.json:/pgadmin4/servers.json:ro
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "127.0.0.1:5050:80"

volumes:
  pgdata:
  pgadmin-data:
```

## `pgadmin/servers.json`

```json
{
  "Servers": {
    "1": {
      "Name": "chatbot (pgvector)",
      "Group": "ms-foundry-chatbot",
      "Host": "db",
      "Port": 5432,
      "MaintenanceDB": "postgres",
      "Username": "chatbot",
      "SSLMode": "prefer",
      "PassFile": "/var/lib/pgadmin/pgpass"
    }
  }
}
```

`Username` must match `POSTGRES_USER`. pgAdmin imports this file only on the first start of a fresh `pgadmin-data` volume, so after changing it run `docker compose rm -sf pgadmin && docker volume rm ms-foundry-chatbot_pgadmin-data`, then `docker compose up -d pgadmin`.

Notes:
- The `api` service gets its health check from its Dockerfile `HEALTHCHECK`, which `condition: service_healthy` relies on.
- `DATABASE_URL` is composed here so the password is defined only once in `.env`. The explicit `environment:` value overrides any `DATABASE_URL` set in `.env`, so the API always reaches `db` inside the compose network.
- `db` is exposed on host port 5432 for local tools such as psql. If port 5432 is already in use on the host, change the left-hand side (for example `"5433:5432"`).
- pgAdmin is at http://localhost:5050 with no login. It reaches Postgres over the compose network (`db:5432`), not the host port. The password never goes into the repo: the entrypoint writes it from `.env` into a `0600` pgpass file inside the volume. Desktop mode with no login is acceptable only because the port is bound to `127.0.0.1`; don't publish it on `0.0.0.0` or carry it into a cluster without turning server mode and login back on.
- The app services use host ports 3000, 8000 and 5432, and pgAdmin uses 5050. Before changing one, check that the new host port is free (`docker ps`, `netstat.exe -ano | grep LISTENING` from WSL).
- Open the app at http://localhost:3000, with API docs at http://localhost:8000/docs.

## `.env.example` (commit this; real values go in `.env`)

```dotenv
# ---- Mode (required): local | gemini | azure ----
APP_MODE=local

# local: OpenAI chat + Ollama embeddings
OPENAI_API_KEY=your-openai-api-key
OPENAI_CHAT_MODEL=gpt-4o-mini
OLLAMA_BASE_URL=http://host.docker.internal:11434/v1
OLLAMA_EMBEDDING_MODEL=embeddinggemma-2:latest

# gemini: chat + embeddings
GEMINI_API_KEY=your-gemini-api-key
GEMINI_CHAT_MODEL=your-gemini-chat-model
GEMINI_EMBEDDING_MODEL=gemini-embedding-001

# azure: chat + embeddings (Azure AI Foundry)
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/
AZURE_OPENAI_API_KEY=your-azure-openai-api-key
AZURE_OPENAI_API_VERSION=2024-10-21
AZURE_OPENAI_CHAT_DEPLOYMENT=your-chat-deployment-name
# Deployment NAME (not a URL). Required in azure mode.
AZURE_OPENAI_EMBEDDING_DEPLOYMENT=text-embedding-3-small
# Optional: only if embeddings are on a different resource.
# AZURE_OPENAI_EMBEDDING_ENDPOINT=
# AZURE_OPENAI_EMBEDDING_API_KEY=

# ---- Database ----
POSTGRES_USER=chatbot
POSTGRES_PASSWORD=change-me
POSTGRES_DB=chatbot

# ---- RAG tuning ----
VECTOR_COLLECTION=documents
# Smart chunking: chunks end on paragraph boundaries and split where the topic shifts.
# CHUNK_SIZE = max characters per chunk; CHUNK_MIN_SIZE = smallest chunk closed on a topic shift;
# CHUNK_BREAKPOINT_PERCENTILE = paragraph-to-paragraph embedding distance above this percentile starts a new chunk.
CHUNK_SIZE=1000
CHUNK_MIN_SIZE=200
CHUNK_BREAKPOINT_PERCENTILE=90
RETRIEVAL_K=4
MAX_UPLOAD_MB=20
```

In the example file, leave `AZURE_OPENAI_ENDPOINT` as the placeholder shown, or blank it. If the placeholder is non-empty while the key is empty, auto-detect must still skip Azure, because detection requires **both** values.

## Common operations

```bash
docker compose up --build -d          # build and start
docker compose logs -f api            # follow API logs
docker compose up -d api              # recreate the API to pick up .env changes
docker compose down                   # stop (keeps data)
docker compose down -v                # stop and WIPE the vector DB and history
docker compose exec db psql -U chatbot -d chatbot -c "\dx"   # confirm pgvector is installed
curl -s localhost:5050/misc/ping      # pgAdmin is up (UI at http://localhost:5050)
```

Changes to `.env` require recreating the container, which `docker compose up -d` does. A restart alone is not enough.

## Troubleshooting

- **The UI shows the whole response at once instead of streaming:** check that `proxy_buffering off` is set and that the API sends `X-Accel-Buffering: no`.
- **`api` is unhealthy with "APP_MODE is not set" / "APP_MODE=<mode> is missing required settings":** `.env` is missing or its keys are empty. Run `docker compose config` to see the resolved values, and redact them before showing them to anyone.
- **`relation "langchain_pg_embedding" ... dimension` errors after changing the embedding model:** re-ingest the documents into a new `VECTOR_COLLECTION`, or run `docker compose down -v` in dev.
- **413 on upload:** raise both `client_max_body_size` and `MAX_UPLOAD_MB`.
- **Port already in use on Windows:** change the host side of the port mapping.
- **`docker` in WSL says it can't connect to `/var/run/docker.sock`:** Docker Desktop's WSL integration is off for this distro. Use `docker.exe` (same CLI, talks to Docker Desktop) or enable the integration under Settings → Resources → WSL integration.
- **pgAdmin asks for the DB password or can't connect:** check that `POSTGRES_PASSWORD` is set in `.env`, then `docker compose up -d pgadmin` to recreate it, which rewrites the pgpass. `docker compose logs pgadmin` should show `Added 1 Server Group(s) and 1 Server(s)` on the first start.
