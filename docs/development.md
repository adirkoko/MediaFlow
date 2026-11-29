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
  main.js          Entry point: wires every event handler
  router.js        Switches the user app between "/" (home) and "/history"; admin/ has its own router
  api/client.js    fetch wrapper (ApiError with status/code) and apiPage() for paged lists
  auth.js          Sign-in screen vs. app view, sign out, expired-session handling
  preview.js       Link field, preview loading, format/quality options, starting a download, transcript
  card.js          The main media card: options -> progress (speed, ETA) -> Save file, plus live SSE updates
  downloads.js     "Also downloading" under the card, and save/cancel/retry actions used everywhere
  history.js       History page: paged list + details card for the selected download
  jobs/helpers.js  Plain-language status/stage/error text; local job titles and saved state
  limits.js        Near-limit hint in the header and the Usage & limits dialog
  ui/friendly.js   Turns server errors into plain-language messages
  ui/messages.js   Inline messages; tones: error (red), success (green), info (grey)
  ui/pager.js      Shared page navigation ("Showing 26–50 of 312", ‹ 1 … 4 5 6 … 13 ›)
  ui/select.js     Styled dropdown for every <select class="select">; the native select stays hidden underneath
  admin/           Admin panel: index.js (router + layout), ui.js (shared tables, badges, dialogs),
                   pages/ (overview, people, activity, settings, security)
```

The user app is a single column built around one card per link: choose a format, watch progress, save the file. Downloads started in the same tab that still need something (running, ready to save, failed) show under the card. Everything else is behind a click: History (its own page at `/history`), Usage & limits and Admin (user menu).

Long lists never load everything: History and every admin list fetch one page at a time (`limit`/`offset`, total from `X-Total-Count`), and the page number lives in the URL.

All text a regular user sees should be plain language. Map new error codes in `ui/friendly.js` (request errors) or `jobs/helpers.js` (failed downloads); never show raw server messages.

The admin panel puts what needs a person first (Overview shows pending requests, blocks and failures), shows usernames instead of IDs, and uses dialogs instead of browser `confirm`/`prompt`.

## How a job flows

1. `POST /jobs` checks, in this order: rate limit, an identical in-flight request (returns it with `reused: true`), a full queue (`503`), and quotas (`429`). Then it stores the job and adds it to the in-memory queue.
2. `Worker` takes jobs off the queue, up to `MAX_PARALLEL_JOBS` at a time, and runs `youtube_processor` in a thread. It retries transient errors with backoff.
3. Progress is written to the `jobs` row; `GET /jobs/{id}/events` (SSE) streams it to the UI.
4. Output goes to `outputs/<job_id>/`. It is deleted after the first download, or by `OutputsCleaner` after the TTL.

## Conventions

- Schema changes go in `ensure_db_initialized()` as `CREATE ... IF NOT EXISTS` or `_try_add_column`. There is no separate migration tool.
- Jobs are owned by `username`. Renaming a user updates `jobs.user` in the same transaction.
- The frontend escapes all server data with `escapeHtml` before putting it into HTML; keep doing that.
- The jobs API has no video title, so the frontend stores each job's title and thumbnail in `localStorage` when the download starts, along with which files were already saved. In another browser, jobs fall back to the filename.
- The JWT `role` claim is used only for frontend routing. The backend checks the role in the database on every request.
