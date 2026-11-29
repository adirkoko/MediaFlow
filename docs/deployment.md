# Deployment (Ubuntu + Docker Compose)

## Layout

```text
/srv/services/mediaflow       # this repo
/srv/data/mediaflow/
  backend-data/               # app.sqlite
  outputs/                    # job output, deleted after download or after the TTL
  secrets/                    # optional cookies.txt (mounted read-only)
```

```bash
sudo mkdir -p /srv/services /srv/data/mediaflow/{backend-data,outputs,secrets}
sudo chown -R $USER:$USER /srv/services /srv/data/mediaflow
```

## Configure and start

```bash
cd /srv/services/mediaflow
cp .env.production.example .env
docker compose --env-file .env up -d --build
```

Required in `.env`:

| Variable | Notes |
|---|---|
| `MEDIAFLOW_JWT_SECRET` | `openssl rand -base64 48`. **The backend refuses to start** if this is a placeholder or shorter than 32 characters. |
| `MEDIAFLOW_CORS_ORIGINS` | The public URL of the frontend, e.g. `https://mediaflow.example.com`. |
| `HOST_MEDIAFLOW_DATA_ROOT` | Usually `/srv/data/mediaflow`. |

Every other setting has a working default. See the comments in [.env.production.example](../.env.production.example); the full list is in [backend/app/core/config.py](../backend/app/core/config.py).

## First admin

There is no signup screen for the first admin. Hash a password, migrate it into SQLite, then promote it:

```bash
cd /srv/services/mediaflow/backend
python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
python -c "from app.core.security import hash_password; print(hash_password('YourPassword'))"
```

```bash
echo '{"users":[{"username":"admin","password_hash":"PASTE_HASH"}]}' > /tmp/users.json
USERS_FILE=/tmp/users.json DB_PATH=/srv/data/mediaflow/backend-data/app.sqlite \
  python scripts/migrate_users_json_to_db.py
sqlite3 /srv/data/mediaflow/backend-data/app.sqlite \
  "UPDATE users SET role='admin' WHERE username='admin';"
rm /tmp/users.json
```

After that, approve or create every other user from `/admin`.

## Network and security

- Port `8080` serves the frontend. Expose this one.
- Port `18080` is the backend, bound to `127.0.0.1` by default (`MEDIAFLOW_BACKEND_BIND`). Keep it that way: nginx sends the real client IP in `X-Forwarded-For`, and that header is only trustworthy if every request passes through nginx.
- If you put another reverse proxy in front (Caddy, Cloudflare, ...), change `X-Forwarded-For` in [frontend/nginx/default.conf](../frontend/nginx/default.conf) to pass that proxy's client IP. Otherwise all users share one IP and the per-IP limits apply to everyone together.
- Login is temporarily blocked after 5 failed attempts per username or 20 per IP within 10 minutes.
- Rate limits are kept in memory, which is correct for the single backend process the image runs.

## Update

```bash
git pull
docker compose --env-file .env up -d --build
```

On startup, jobs left `queued` or `running` from before are marked `failed` with `SERVER_RESTART`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Backend exits immediately | Check `docker compose logs backend`. Usually the JWT secret is weak or missing. |
| 403, empty file, or "n challenge" errors from YouTube | Update yt-dlp (`docker compose build --no-cache backend`). If it warns that the solver is outdated, set `MEDIAFLOW_YTDLP_REMOTE_COMPONENTS=ejs:github`. |
| Private, age-restricted, or "sign in" errors | Put a Netscape `cookies.txt` in `secrets/` and set `MEDIAFLOW_COOKIES_FILE=/var/lib/mediaflow/secrets/cookies.txt`. Refresh it when it expires. Never commit it. |
| `429 Too many active jobs` | The user's quota is reached. Raise it per role or per user in `/admin/quotas`. |
| `503 QUEUE_FULL` | The server is busy. Raise `MEDIAFLOW_QUEUE_MAX_SIZE` or `MEDIAFLOW_MAX_PARALLEL_JOBS`. |
| `ALL_ITEMS_FAILED` on a playlist | Download `GET /jobs/{id}/report` to see why each item failed. |
| Download says "output missing" | Output is deleted after the first download, or after `OUTPUTS_TTL_HOURS` (default 24). |
