# InferLek Research Lab

**Evidence-grounded, multi-document research and learning assistant.** InferLek ingests a user's sources, retrieves relevant passages, and returns answers with citations that link back to the original evidence. It also generates cited study artifacts — mind maps, quizzes, flashcards, slide decks, reports, infographics, and README diagrams.

[FastAPI](https://fastapi.tiangolo.com/) · [Next.js](https://nextjs.org/) · [PostgreSQL](https://www.postgresql.org/) · [Pinecone](https://www.pinecone.io/) · [Google Gemini](https://ai.google.dev/) · [Celery](https://docs.celeryq.dev/) · [Redis](https://redis.io/) · [Docker Compose](https://docs.docker.com/compose/)

---

## Table of contents

1. [Overview](#overview)
2. [Important features](#important-features)
3. [High-Level Design (HLD)](#high-level-design-hld)
4. [System architecture](#system-architecture)
5. [Low-Level Design (LLD)](#low-level-design-lld)
6. [Getting started](#getting-started)
7. [Environment configuration reference](#environment-configuration-reference)
8. [API overview](#api-overview)
9. [Development checks](#development-checks)
10. [Security and production notes](#security-and-production-notes)
11. [Project layout](#project-layout)

---

## Overview

InferLek is organized around three experiences:

- **Source library** — upload supported documents, search the workspace, and inspect each source's ingestion status. Open a preview to read extracted passages, select one or more sources to scope a question, or select text from a preview to ask about that passage.
- **Research conversation** — the central workspace panel. Use **Ask** for a question grounded in the selected or all workspace sources, or **Compare** to examine sources together. Answers include citations that link back to evidence in the source library. The assistant abstains when evidence is insufficient.
- **Research studio** — create source-grounded mind maps, quizzes, flashcards, slide decks, reports, infographics, and README diagrams. Generated artifacts, their citations, and quiz/flashcard/slide progress are saved in the workspace database and linked to chat sessions.

Uploads are limited by `MAX_UPLOAD_FILE_BYTES` (25 MiB by default); each user's default storage quota is 100 MiB. OCR for scanned PDFs and images uses Tesseract.

---

## Important features

| Feature | What it does | Why it matters |
|---|---|---|
| **Multi-format document ingestion** | Extracts text and structure from PDF, DOCX, PPTX, TXT, Markdown, CSV, XLSX, and common image formats. Scanned PDFs/images are OCR'd with Tesseract. | Lets users bring their existing research corpus into one workspace without manual transcription. |
| **Chunking & structure preservation** | Splits documents into overlapping chunks (`CHUNK_SIZE_CHARS` / `CHUNK_OVERLAP_CHARS`) while tracking page, slide, heading, section path, and block type. | Keeps retrieval granular and citations precise (page/slide-level evidence links). |
| **Hybrid retrieval** | Combines PostgreSQL full-text search with Pinecone dense-vector search, fused with Reciprocal Rank Fusion (RRF, `RRF_K`). | Keyword search catches exact terms and acronyms; vector search catches semantic meaning. |
| **Grounded answer generation with citations** | Gemini decomposes the question, retrieves evidence, reranks, generates an answer, and verifies claims against citations. Abstains with a reason when evidence is insufficient (`MIN_EVIDENCE_SCORE`). | Reduces hallucination: every claim is tied to a citable chunk, and the system says "I don't know" instead of fabricating. |
| **Document-scoped & cross-document Q&A** | Query all workspace sources or restrict to selected documents; supports comparisons and contradiction detection across sources. | Supports deep dives into one paper and literature-style comparisons across many papers. |
| **Research artifacts** | Generates cited mind maps, quizzes, flashcards, slide decks (PPTX export), reports (Markdown/PDF), infographics (SVG/PNG), and README diagrams (Mermaid). Artifact state is persisted. | Turns retrieved evidence into reusable learning and teaching materials. |
| **Flexible ingestion modes** | `inline` mode runs ingestion inside the API request; `celery` mode queues ingestion through Redis to a background worker. | Local development works without a worker; production scales ingestion asynchronously. |
| **Multi-tenancy by workspace** | Workspaces, documents, sessions, messages, and artifacts are all scoped to a workspace and owner. | Keeps different users' research isolated and supports per-user storage quotas. |
| **Storage quotas & limits** | Per-file cap (`MAX_UPLOAD_FILE_BYTES`) and per-user quota (`USER_STORAGE_QUOTA_BYTES`, 100 MiB default). | Prevents a single user or file from exhausting disk space. |
| **Health & observability** | `GET /api/v1/health` reports database connectivity and whether Gemini/Pinecone are configured. Structured logs for ingestion, retrieval, and provider errors. | Fast triage of configuration vs. runtime failures. |

## High-Level Design (HLD)

### Design goals

- **Evidence-first:** every answer cites its source chunks; low-confidence answers are abstained rather than fabricated.
- **Hybrid retrieval:** full-text search plus dense vector search, rank-fused with RRF.
- **Separation of concerns:** the browser talks only to the FastAPI backend; it never connects directly to PostgreSQL, Redis, or Pinecone.
- **Swappable providers:** if Gemini or Pinecone are unconfigured, the app falls back to local embeddings and extractive answers so it still runs locally.
- **Async ingestion:** heavy document processing happens behind the API via Celery + Redis (or inline for local development).

### HLD component diagram

```mermaid
graph TB
    subgraph Browser["Client (browser)"]
        UI[Next.js frontend<br/>http://localhost:3000]
    end

    subgraph API["API tier (FastAPI)"]
        BE[FastAPI backend<br/>http://localhost:8000/api/v1]
        Auth[AuthN / AuthZ<br/>JWT + optional guest mode]
        Router[API router<br/>workspaces, documents,<br/>query, artifacts, health]
    end

    subgraph Storage["Storage tier"]
        PG[(PostgreSQL 16<br/>metadata, conversations,<br/>full-text search)]
        Pinecone[(Pinecone<br/>dense vectors,<br/>namespaced by workspace)]
    end

    subgraph Providers["External providers"]
        Gemini[Google Gemini<br/>embeddings + generation]
        Tesseract[Tesseract OCR<br/>scanned PDFs / images]
    end

    subgraph Async["Async ingestion (Celery + Redis)"]
        Redis[(Redis 7<br/>broker + result backend)]
        Worker[Celery worker<br/>extract → chunk → embed → index]
    end

    subgraph Files["File storage"]
        Uploads[(upload_storage volume<br/>raw uploaded files)]
    end

    UI -->|HTTP/JSON<br/>NEXT_PUBLIC_API_URL| BE
    BE --> Auth
    BE --> Router
    Router --> PG
    Router --> Pinecone
    Router --> Gemini
    Router --> Redis
    Redis --> Worker
    Worker --> PG
    Worker --> Pinecone
    Worker --> Tesseract
    Worker --> Uploads
    BE --> Uploads
```

### Component inventory

| Component | Responsibility | Technology |
|---|---|---|
| Next.js frontend | UI, source library, chat, research studio, artifact viewers | Next.js App Router, TypeScript, React |
| FastAPI backend | API, auth, ingestion orchestration, retrieval, RAG, artifact generation | FastAPI, Python 3.11+, SQLAlchemy, Pydantic |
| PostgreSQL | Workspace/document/session/message/artifact metadata, full-text search, chunk text | PostgreSQL 16 |
| Pinecone | Dense vector embeddings per chunk, namespaced by workspace | Pinecone serverless index |
| Gemini | Embeddings, query decomposition, reranking, answer generation | Google Gemini API |
| Redis | Celery broker and result backend | Redis 7 |
| Celery worker | Background document ingestion pipeline | Celery |
| Tesseract | OCR for scanned PDFs and images | Tesseract OCR |
| Docker Compose | Local orchestration of all services | Docker Compose |

### Key data flows

**Query flow (Ask / Compare):**

1. Frontend POSTs `{ question, session_id, mode, document_ids }` to `/workspaces/{workspace_id}/query`.
2. Backend optionally decomposes the question with Gemini, embeds it, and runs hybrid retrieval (PostgreSQL FTS + Pinecone) fused with RRF.
3. Top chunks are filtered by `MIN_EVIDENCE_SCORE`, reranked, and passed to Gemini with a citation-bounded prompt.
4. The answer, citations, claims, contradictions, and verification summary are returned and persisted to the chat session.

**Ingestion flow:**

1. Frontend uploads a file to `/workspaces/{workspace_id}/documents`; the backend stores the raw file and creates a `processing` document record.
2. In `inline` mode ingestion runs in a FastAPI background task; in `celery` mode it is enqueued to Redis and processed by the worker.
3. The worker extracts text (Tesseract OCR fallback), chunks it, embeds chunks via Gemini (or local fallback), upserts vectors to Pinecone, and stores chunk text/metadata in PostgreSQL.
4. Document status transitions to `ready` or `failed` with an error message.

## System architecture

### Deployment view

```mermaid
graph LR
    subgraph Host["Host machine"]
        subgraph Compose["Docker Compose network"]
            FE[frontend<br/>:3000]
            BE[backend<br/>:8000]
            WK[celery worker]
            PG[postgres:16<br/>:5432 + pgdata volume]
            RD[redis:7<br/>:6380 + redisdata volume]
            PA[pgAdmin<br/>:5050 + pgadmin_data volume]
        end
        US[(upload_storage<br/>volume<br/>raw uploads)]
    end

    subgraph External["External services (internet)"]
        GeminiAPI[Google Gemini API]
        PineconeAPI[Pinecone API]
    end

    User[Developer / user browser] --> FE
    FE --> BE
    BE --> PG
    BE --> RD
    BE --> US
    BE -.-> GeminiAPI
    BE -.-> PineconeAPI
    WK --> PG
    WK --> RD
    WK --> US
    WK -.-> GeminiAPI
    WK -.-> PineconeAPI
    PG <--> PA
```

### Network boundaries & security zones

- **Browser zone:** only `NEXT_PUBLIC_API_URL` (the FastAPI backend). The browser must never reach PostgreSQL, Redis, Pinecone, or Gemini directly.
- **API zone:** FastAPI talks to PostgreSQL, Redis, Pinecone, Gemini, and the shared upload volume. CORS is restricted to `CORS_ORIGINS`.
- **Worker zone:** Celery worker talks to PostgreSQL, Redis, Pinecone, Gemini, Tesseract (local binary), and the upload volume.
- **Management zone:** pgAdmin is bound to localhost and must not be exposed beyond a trusted machine without credentials changes and TLS.

### Persistence

| Volume | Contents | Survives `docker compose down`? | Removed by `down -v`? |
|---|---|---|---|
| `pgdata` | PostgreSQL data directory | Yes | Yes |
| `redisdata` | Redis data | Yes | Yes |
| `upload_storage` | Uploaded source files | Yes | Yes |
| `pgadmin_data` | pgAdmin settings | Yes | Yes |

Use `docker compose down -v` only when you intend to reset the development environment and delete all uploaded files and database contents.

## Low-Level Design (LLD)

### Backend module map

```
backend/app/
├── main.py              # FastAPI app factory, CORS, lifespan (init_db)
├── api/
│   ├── router.py        # Mounts route modules under /api/v1
│   └── routes/
│       ├── health.py    # GET /health — DB + provider config status
│       ├── auth.py      # register / login / me
│       ├── workspaces.py# workspace CRUD
│       ├── documents.py # upload, list, chunks, delete
│       ├── chat.py      # query (Ask/Compare), sessions, messages
│       └── artifacts.py # generate, list, patch, delete, export PPTX
├── core/
│   ├── config.py        # Pydantic settings from .env
│   └── security.py      # JWT signing / verification
├── db/
│   ├── base.py          # SQLAlchemy declarative base
│   └── session.py       # engine, SessionLocal, init_db
├── models/              # SQLAlchemy entities: user, workspace, document,
│   │                    # chat, artifact, audit, types
├── schemas/             # Pydantic request/response schemas per route
├── services/
│   ├── ingestion_pipeline.py   # extract → chunk → embed → index orchestration
│   ├── ingestion/extractors.py # per-format text extraction
│   ├── chunking.py             # overlap-aware text chunking
│   ├── retrieval.py            # hybrid FTS + Pinecone + RRF
│   ├── rag.py                  # query decomposition, verification, generation
│   ├── gemini.py               # Gemini client (embeddings + chat)
│   ├── vector_store.py         # Pinecone index wrapper
│   ├── artifacts.py            # artifact generators (mindmap, quiz, …)
│   └── audit.py                # audit logging
└── worker/
    └── celery_app.py           # Celery app + ingestion task
```

### Database schema (ER)

```mermaid
erDiagram
    user ||--o{ workspace : owns
    user ||--o{ chat_session : creates
    workspace ||--o{ document : contains
    workspace ||--o{ chat_session : hosts
    workspace ||--o{ artifact : stores
    document ||--o{ document_chunk : "is chunked into"
    chat_session ||--o{ chat_message : contains
    chat_message ||--|| citation : "references"
    artifact ||--o{ citation : "cites"
```

**Key entities:** `user`, `workspace`, `document`, `document_chunk`, `chat_session`, `chat_message`, `artifact`, `audit_log`. Documents track status (`pending|processing|ready|failed`), page/chunk counts, and OCR usage; artifacts store a typed payload plus citations and persisted interaction state.

### API design

All routes use the `/api/v1` prefix. OpenAPI docs are at `/docs`.

| Route | Purpose |
|---|---|
| `GET /health` | Database and provider-configuration status |
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | Registration, login, current user |
| `GET /workspaces`, `POST /workspaces`, `GET /workspaces/{id}` | Workspace management |
| `GET/POST /workspaces/{id}/documents` | List or upload documents |
| `GET /workspaces/{id}/documents/{doc_id}/chunks` | Read extracted chunks |
| `POST /workspaces/{id}/query` | Ask a question or compare sources |
| `GET/POST /workspaces/{id}/artifacts` | List or generate an artifact |
| `PATCH/DELETE /workspaces/{id}/artifacts/{aid}` | Update artifact state or delete |
| `GET /workspaces/{id}/artifacts/{aid}/export.pptx` | Download slide deck |
| `GET /workspaces/{id}/sessions` | List research sessions |

### Ingestion pipeline LLD

```
Upload file
    │
    ▼
[Validator]  size ≤ MAX_UPLOAD_FILE_BYTES; user quota check; allowed MIME types
    │
    ▼
[Store]      write raw file to UPLOAD_DIR; create document record (status=pending)
    │
    ▼
[Extract]    per-format extractor (PDF/DOCX/PPTX/TXT/MD/CSV/XLSX/image)
             ├─ text-based: direct extraction
             └─ scanned/image: Tesseract OCR → extraction_method="ocr"
    │
    ▼
[Chunk]      overlap-aware splitting (CHUNK_SIZE_CHARS / CHUNK_OVERLAP_CHARS)
             preserve page, slide, heading, section_path, block_type
    │
    ▼
[Embed]      Gemini embedding (or deterministic local fallback)
    │
    ▼
[Index]      upsert vectors to Pinecone namespace = workspace_id
             store chunk text + metadata in PostgreSQL
    │
    ▼
[Complete]   document status → ready (or failed + error_message)
```

### Retrieval + RAG pipeline LLD

```
User question
    │
    ▼
[Decompose]   optional Gemini query decomposition into sub-queries
    │
    ▼
[Embed]       embed question
    │
    ▼
[Hybrid search]
    ├─ PostgreSQL full-text search (ts_rank)
    ├─ Pinecone dense vector search (top_k, workspace namespace)
    └─ RRF fusion (RRF_K=60)
    │
    ▼
[Filter]      MIN_EVIDENCE_SCORE threshold; document_id scoping if provided
    │
    ▼
[Rerank]      cross-encoder / Gemini rerank if configured
    │
    ▼
[Verify]      claim extraction → citation matching → coverage scoring
    │
    ▼
[Generate]    Gemini citation-bounded prompt → answer + citations
    │
    ▼
[Abstain?]    if evidence_sufficient == false → abstention message + reason
    │
    ▼
[Persist]     chat_message with citations, claims, contradictions, verification
```

### Artifact generation LLD

1. Frontend POSTs `{ artifact_type, session_id, document_ids, question? }`.
2. Backend retrieves source evidence for the selected documents/session.
3. Type-specific generator builds the typed payload (mind map nodes, quiz questions, flashcards, slide bullets, report sections, infographic metrics, or Mermaid README).
4. Artifact is saved with citations and linked source document IDs; frontend renders it and persists interaction state (quiz answers, flashcard index, slide index) via `PATCH`.

### Authentication & authorization LLD

- JWT access tokens signed with `SECRET_KEY`, expiry `ACCESS_TOKEN_EXPIRE_MINUTES` (1440 default).
- Endpoints: `/auth/register`, `/auth/login`, `/auth/me`.
- `ALLOW_ANONYMOUS_ACCESS=true` (default) lets the API fall back to a shared local guest user when no bearer token is supplied — intended for local development only.
- For production: set `ALLOW_ANONYMOUS_ACCESS=false`, complete the frontend login flow, rotate `SECRET_KEY`, and restrict `CORS_ORIGINS`.

### Frontend module map

```
frontend/src/
├── app/
│   ├── layout.tsx        # root layout, theme provider
│   ├── page.tsx          # landing
│   ├── login, register   # auth pages (skeleton; guest mode default)
│   ├── lab/page.tsx      # research studio (source library + conversation)
│   └── workspaces/[id]/page.tsx  # workspace conversation
├── components/
│   ├── ai-elements/      # chat, message, citations, sources, reasoning, CoT
│   ├── artifact-viewer.tsx
│   ├── studio-panel.tsx
│   ├── workspace-instrument.tsx
│   └── ui/               # shadcn-style primitives (button, badge, …)
├── lib/
│   ├── api.ts            # typed fetch client + all API interfaces
│   └── utils.ts
└── types/styles.d.ts
```

### Environment configuration reference

Copy `.env.example` to `.env` and adjust. Do not commit `.env`.

| Variable | Purpose | Default |
|---|---|---|
| `SECRET_KEY` | JWT signing secret | *(required, change in prod)* |
| `ALLOW_ANONYMOUS_ACCESS` | Guest-mode fallback when no bearer token | `true` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | JWT expiry | `1440` |
| `POSTGRES_USER/PASSWORD/DB` | PostgreSQL credentials | `inferlek` / `inferlek_dev_password` / `inferlek` |
| `DATABASE_URL` | SQLAlchemy connection string | `localhost:5432` (local) / `postgres` service (Compose) |
| `REDIS_URL` | Celery broker/backend | `localhost:6380` (local) / `redis` service (Compose) |
| `INGESTION_MODE` | `celery` queues via Redis; `inline` runs in API | `celery` |
| `GEMINI_API_KEY` | Enables Gemini embeddings/generation | *(optional)* |
| `GEMINI_CHAT_MODEL` | Generation model | `gemini-2.5-flash` |
| `GEMINI_EMBEDDING_MODEL` | Embedding model | `gemini-embedding-001` |
| `EMBEDDING_DIMENSIONS` | Vector dimension (must match Pinecone index) | `768` |
| `PINECONE_API_KEY` | Enables Pinecone vector search | *(optional)* |
| `PINECONE_INDEX_NAME` | Pinecone index name | `inferlek-chunks` |
| `PINECONE_CLOUD/REGION` | Serverless index location | `aws` / `us-east-1` |
| `PINECONE_AUTO_CREATE_INDEX` | Auto-create index if missing | `true` |
| `CHUNK_SIZE_CHARS` / `CHUNK_OVERLAP_CHARS` | Chunking window | `1200` / `180` |
| `RETRIEVAL_TOP_K` / `RRF_K` / `MIN_EVIDENCE_SCORE` | Hybrid retrieval tuning | `8` / `60` / `0.015` |
| `UPLOAD_DIR` | Uploaded file storage path | `./storage/uploads` |
| `MAX_UPLOAD_FILE_BYTES` / `USER_STORAGE_QUOTA_BYTES` | Per-file and per-user limits | `26214400` (25 MiB) / `104857600` (100 MiB) |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:3000,...` |
| `NEXT_PUBLIC_API_URL` | Browser-visible API base (baked into build) | `http://localhost:8000/api/v1` |

Fallback behavior: without Pinecone, dense vectors are stored with chunks in PostgreSQL. Without Gemini, deterministic local embeddings and an extractive answer fallback are used.

## Getting started

### Option A — Docker Compose (recommended)

Requirements: Docker Desktop with Docker Compose v2; Gemini API key and Pinecone API key for hosted embeddings and vector search.

```cmd
cd /d D:\ComputerScienceProject\InferLek
copy .env.example .env
notepad .env
REM Set SECRET_KEY, GEMINI_API_KEY, PINECONE_API_KEY

docker compose up --build -d
docker compose ps
curl.exe http://localhost:8000/api/v1/health
start "" "http://localhost:3000"
```

Available URLs:

| Service | URL |
|---|---|
| Frontend | http://localhost:3000 |
| API documentation | http://localhost:8000/docs |
| API health | http://localhost:8000/api/v1/health |
| pgAdmin | http://localhost:5050 |

Stop without deleting data: `docker compose down`. Reset everything (deletes uploads + DB): `docker compose down -v`.

### Option B — Local development

For manual development, start PostgreSQL and Redis in Docker, then run the API and frontend in separate CMD windows.

In the first CMD window, start the supporting services. Redis uses host port `6380` to avoid conflicts with other local Redis containers:

```cmd
cd /d D:\ComputerScienceProject\InferLek
docker compose up -d postgres redis
```

In a second CMD window, install the backend once, then start the API. Run the setup commands only the first time:

```cmd
cd /d D:\ComputerScienceProject\InferLek\backend
python -m venv .venv
call .venv\Scripts\activate.bat
python -m ensurepip --upgrade
python -m pip install -e ".[dev]"
```

Start the backend in that window:

```cmd
cd /d D:\ComputerScienceProject\InferLek\backend
call .venv\Scripts\activate.bat
set INGESTION_MODE=inline
set REDIS_URL=redis://localhost:6380/0
uvicorn app.main:app --reload --port 8000
```

`inline` mode avoids requiring a Celery worker for local uploads. To use background processing instead, set `INGESTION_MODE=celery`, keep Redis running, and start a worker in another backend environment:

```cmd
cd /d D:\ComputerScienceProject\InferLek\backend
call .venv\Scripts\activate.bat
set REDIS_URL=redis://localhost:6380/0
celery -A app.worker.celery_app.celery_app worker --loglevel=info
```

In a third CMD window, install frontend dependencies once, then start Next.js:

```cmd
cd /d D:\ComputerScienceProject\InferLek\frontend
npm install
```

Start the frontend in that window:

```cmd
cd /d D:\ComputerScienceProject\InferLek\frontend
set NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
npm run dev
```

Open http://localhost:3000. The API health endpoint is http://localhost:8000/api/v1/health. Stop the backend and frontend with `Ctrl+C` in their respective windows, then stop local dependencies with:

```cmd
cd /d D:\ComputerScienceProject\InferLek
docker compose stop postgres redis
```

The backend reads `.env` from the repository root when started from `backend`. Next.js does not automatically load the repository-root `.env` when started from `frontend`; set `NEXT_PUBLIC_API_URL` in the frontend process as above, or create a local `frontend/.env.local` with that variable. Restart the frontend after changing it.

## Development checks

Backend (from `backend`):

```powershell
python -m pytest
```

Frontend (from `frontend`):

```powershell
npx tsc --noEmit
npm run build
```

## Security and production notes

- The frontend currently uses the API's anonymous guest mode; registration/login endpoints exist, but the frontend login/register routes are not a complete authentication flow. Do not expose the default anonymous setup to untrusted users. Complete and test client authentication, then set `ALLOW_ANONYMOUS_ACCESS=false`.
- Replace `SECRET_KEY`, database credentials, and pgAdmin defaults. Keep provider keys in a secret manager or an untracked local `.env`.
- Restrict `CORS_ORIGINS` to the actual frontend origins; do not expose PostgreSQL, Redis, pgAdmin, or Pinecone publicly.
- Back up `upload_storage` and the PostgreSQL `pgdata` volume together.
- Before production: TLS, backups, monitoring, rate limiting, and a retention policy.

## Project layout

```text
backend/
  app/api/         FastAPI routes and health endpoint
  app/core/        Settings, JWT security, shared configuration
  app/db/          SQLAlchemy engine, sessions, schema initialization
  app/models/      PostgreSQL entities (user, workspace, document, chat, artifact, audit)
  app/schemas/     Pydantic request/response schemas
  app/services/    Extraction, ingestion, retrieval, RAG, Gemini, Pinecone, artifacts
  app/worker/      Celery worker setup
  tests/           Backend API, ingestion, and vector-store tests
frontend/
  src/app/         Next.js routes and global styles
  src/components/  Research workspace, evidence, chat, UI components
  src/lib/api.ts   Typed frontend-to-backend API client
docker-compose.yml PostgreSQL, Redis, backend, worker, pgAdmin, frontend
.env.example       Local configuration template (copy to .env)
```
