# API

Every endpoint except `/health`, `/auth/login`, and `/auth/register-request` needs `Authorization: Bearer <token>`. Run the backend and open `/docs` for interactive schemas. Behind nginx, every path is prefixed with `/api`.

List endpoints (`/jobs`, `/admin/users`, `/admin/jobs`, `/admin/registration-requests`, `/admin/security/login-attempts`, `/admin/security/audit-logs`) take `limit` and `offset` and return the total in the `X-Total-Count` header, so clients load one page at a time.

Errors return `{"detail": ...}`. `detail` is either a string or an object with `error` and `message` fields.

## Auth

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | `{username, password}` returns `{access_token}`. Returns `429 LOGIN_BLOCKED` after too many failures. |
| POST | `/auth/register-request` | `{username, password, email?, message?}`. Creates a pending request; nothing can log in until an admin approves it. |

Disabling a user, resetting their password, or revoking their tokens increments `token_version`, which invalidates every token issued before.

## Jobs

| Method | Path | Notes |
|---|---|---|
| POST | `/jobs/preview` | `{url}` returns the title, thumbnail, duration, and available qualities (best-effort). |
| POST | `/jobs/transcript` | `{url}` returns `{title, language, is_auto_generated, text}` (single videos only). Prefers human captions in the video's language, then auto-generated captions in the original language. Returns `404 NO_TRANSCRIPT` if none exist. |
| POST | `/jobs` | `{url, mode, quality}` returns `{job_id, status, reused}`. |
| GET | `/jobs` | The current user's recent jobs (`limit`, default 50). |
| GET | `/jobs/{id}` | Status, progress, error, and output info. |
| GET | `/jobs/{id}/events` | SSE progress stream. Closes when the job finishes. |
| POST | `/jobs/{id}/cancel` | A `queued` job is canceled immediately, a `running` job cooperatively; a finished job returns `409`. |
| GET | `/jobs/{id}/download` | Only when `succeeded`. Returns an mp3, mp4, or zip, then deletes the output. |
| GET | `/jobs/{id}/report` | Playlist `report.json` with per-item failures. |

Rules:
- URLs must be YouTube hosts: `youtube.com` and its subdomains, `youtube-nocookie.com`, or `youtu.be`.
- `mode` is `audio` or `video`. Audio accepts only `quality=best` and outputs MP3.
- Video `quality` is one of `best, 144p, 240p, 360p, 480p, 720p, 1080p, 1440p, 2160p`. `720` is normalized to `720p`.
- Each job has an estimated credit cost: audio is 1; video ranges from 1 (144p) to 12 (2160p), and `best` is 5. Playlists multiply by the item count, and long videos cost more.
- Status codes: `429` means rate limited or over quota; `503 QUEUE_FULL` means the server is busy.

## Usage

`GET /me/usage?range=today|week|month`, `GET /me/usage/daily?days=30`, `GET /me/limits`.

## Admin (role `admin`)

| Area | Endpoints |
|---|---|
| Access requests | `GET /admin/registration-requests`, `POST .../{id}/approve`, `POST .../{id}/reject` |
| Users | `GET, POST /admin/users`; `GET, PATCH /admin/users/{id}`; `POST /admin/users/{id}/{disable, enable, soft-delete, reset-password, revoke-tokens}` |
| Quotas | `GET /admin/quotas/roles[/{role}]`, `PATCH /admin/quotas/roles/{role}`; `GET, PATCH, DELETE /admin/users/{id}/quota` |
| Usage | `GET /admin/usage/{summary, users, heavy-users, quota-exceeded}?range=...`; `GET /admin/usage/users/{id}[/daily]` |
| Jobs | `GET /admin/jobs[/{id}]`, `POST /admin/jobs/{id}/cancel` |
| Security | `GET /admin/security/{login-attempts, blocked-logins, audit-logs}` |

An admin cannot disable or delete their own account, or remove their own admin role while they are the only active admin. All admin actions are written to `audit_logs`. Passwords and hashes are never logged or returned.
