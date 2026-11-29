# MediaFlow

A small self-hosted web app for a closed group of users: paste a YouTube link, preview it, pick audio (MP3) or video quality, and download the result. New users submit an access request that an admin must approve. There is no open registration.

## Features

- Preview before download: title, thumbnail, duration, available qualities.
- Single videos and playlists. A playlist produces a `result.zip` and a `report.json` that lists failed items.
- Copy a video's transcript to the clipboard in one click.
- Live progress with speed and time left, and a History page for past downloads.
- Per-role and per-user quotas, request dedup, and login brute-force protection.
- Admin panel at `/admin`: approve access requests, manage users and their limits, watch downloads and usage, review sign-ins and admin activity.

## Stack

| Part | Tech |
|---|---|
| `backend/` | FastAPI, SQLite, yt-dlp, FFmpeg, Node.js (for YouTube challenges) |
| `frontend/` | Vite, plain JS modules, Tailwind; served by nginx, which also proxies `/api` to the backend |

## Quick start (production)

```bash
cp .env.production.example .env   # set MEDIAFLOW_JWT_SECRET, MEDIAFLOW_CORS_ORIGINS, HOST_MEDIAFLOW_DATA_ROOT
docker compose --env-file .env up -d --build
curl http://127.0.0.1:18080/health
```

The app runs at `http://<server-ip>:8080`. To create the first admin, see [deployment](docs/deployment.md#first-admin).

## Documentation

- [docs/deployment.md](docs/deployment.md): server setup, configuration, updates, troubleshooting.
- [docs/development.md](docs/development.md): running locally, tests, code layout, how jobs flow.
- [docs/api.md](docs/api.md): endpoints and request rules.

## Legal

Provided as-is, for personal and educational use. You are responsible for complying with applicable law and with the terms of the platforms you download from, and for respecting creators' rights. The author accepts no liability for misuse.

Built on [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense), [FFmpeg](https://ffmpeg.org/) (LGPL 2.1+), and [FastAPI](https://fastapi.tiangolo.com/) (MIT). Licensed under BSD 3-Clause; see [backend/LICENSE](backend/LICENSE).
