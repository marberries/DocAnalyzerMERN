# Observability & Health Checks

## Endpoints

- `GET /` — lightweight liveness probe returning service name and `package.json` version.
- `GET /api/health` — returns `status`, MongoDB `database` state, `aiConfigured` flag, `uptimeSeconds`, Node version, and collection counts.
- `GET /api/health?checkAi=true` — optional live AI readiness probe (use sparingly to avoid unnecessary API calls).

## CLI Diagnostics

```bash
npm run check-health
npm run inspect-db
npm run check-uploads
npm run check-repo
docker compose logs -f --tail=100
```

Containerized deployments run periodic Docker healthchecks against `http://127.0.0.1:5001/api/health` without exposing secrets in logs.
