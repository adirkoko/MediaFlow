# Development

## Requirements

Python 3.11+, Node.js 20.19+, and FFmpeg on `PATH`. On Windows you can instead place `ffmpeg.exe` in `backend/bin/`.

## Run locally

Backend (port 8000, Swagger UI at `/docs`):

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env              # ENV=dev allows a placeholder JWT secret
uvicorn app.main:app --reload
```

Frontend (port 5173; proxies `/api/*` to `127.0.0.1:8000`):

```bash
cd frontend
npm install
npm run dev
```

To create a local user, follow [First admin](deployment.md#first-admin) with `DB_PATH=data/app.sqlite`.

## Tests

```bash
cd backend
python -m unittest discover -s tests
```

Each test uses its own temporary SQLite database and calls the route functions directly, without HTTP.

## Code layout

```text
backend/app/
  api/             HTTP routes (routes_*.py), thin: validation, auth, response mapping
  services/        Business logic: jobs, worker, quotas, usage, login protection, yt-dlp processing
  infrastructure/  SQLite access (db.py holds the schema and additive migrations), one repository per table group
  core/            Settings, JWT/password helpers, auth dependencies, error helpers
  models/          Pydantic request/response schemas
frontend/src/
  main.js          Entry for the user app; admin/ is the /admin dashboard
  api/client.js    fetch wrapper; turns the backend's `detail` field into error messages
  jobs/, preview.js, auth.js, access_request.js   UI features
```

## How a job flows

1. `POST /jobs` checks, in this order: rate limit, an identical in-flight request (returns it with `reused: true`), a full queue (`503`), and quotas (`429`). Then it stores the job and adds it to the in-memory queue.
2. `Worker` takes jobs off the queue, up to `MAX_PARALLEL_JOBS` at a time, and runs `youtube_processor` in a thread. It retries transient errors with backoff.
3. Progress is written to the `jobs` row; `GET /jobs/{id}/events` (SSE) streams it to the UI.
4. Output goes to `outputs/<job_id>/`. It is deleted after the first download, or by `OutputsCleaner` after the TTL.

## Conventions

- Schema changes go in `ensure_db_initialized()` as `CREATE ... IF NOT EXISTS` or `_try_add_column`. There is no separate migration tool.
- Jobs are owned by `username`. Renaming a user updates `jobs.user` in the same transaction.
- The frontend escapes all server data with `escapeHtml` before putting it into HTML; keep doing that.
- The JWT `role` claim is used only for frontend routing. The backend checks the role in the database on every request.
