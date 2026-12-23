# MongoDB Storage & Inspection Guide

## Two Launch Modes

| Mode | Command | Database |
| --- | --- | --- |
| Docker Compose (recommended for evaluation) | `docker compose up -d --build` | Built-in `mongo:7` container (`mongo_data` volume), reachable locally on `127.0.0.1:27017` |
| Manual development | `npm start` | External or local URI from `.env` (`MONGO_URI`), e.g. MongoDB Atlas |

Docker Compose uses `MONGO_URI: ${MONGO_URI:-mongodb://mongo:27017/docanalyzer}` so evaluators get a zero-config isolated database without needing credentials.

## Collections

- `singlefiles` — single uploaded documents, metadata, summaries, keywords, and extracted text.
- `multiplefiles` — batch collections and nested document arrays.

## Inspecting Records

- **VS Code MongoDB Extension / Compass (Docker):** `mongodb://127.0.0.1:27017/docanalyzer`
- **CLI inside container:**

```bash
docker compose exec backend npm run inspect-db
docker compose exec mongo mongosh docanalyzer --eval "db.singlefiles.countDocuments()"
```

- **Atlas permission notice:** When connecting VS Code to MongoDB Atlas with a standard database user, seeing an error on `admin.system.authForInternalNamespace` is a normal Atlas security restriction and does not affect reading `docanalyzer`.
