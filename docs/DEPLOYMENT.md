# Deployment Guide

## Prerequisites

- Node.js `22` (see `.nvmrc`) or Docker with Docker Compose.
- MongoDB instance reachable via `MONGO_URI`.

## Docker Compose

Validate the compose file before starting or rebuilding:

```bash
docker compose -f docker-compose.yml config --quiet
docker compose -f docker-compose.yml up -d --build
```

## Production Checklist

- Set `DISABLE_CLEAR_ALL=true` on shared or demo servers.
- Configure `CORS_ORIGIN` with exact frontend origins (comma-separated, no trailing slashes).
- Keep `.env`, `backups/`, and uploaded documents out of version control.
- Verify startup with `npm run check-health` or `GET /api/health`.
