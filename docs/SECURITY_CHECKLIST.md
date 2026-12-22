# Pre-Deploy Security Checklist

- [ ] `.env` is not tracked by Git (`git ls-files .env` returns empty).
- [ ] `backups/` is ignored and contains no committed snapshots.
- [ ] `uploads/` tracks only `.gitkeep`.
- [ ] `DISABLE_CLEAR_ALL=true` is set on shared or public deployments.
- [ ] `CORS_ORIGIN` lists only trusted frontend origins in production.
- [ ] Helmet headers and AI endpoint rate limits are active.
- [ ] `GEMINI_API_KEY` is rotated immediately if accidentally exposed.
