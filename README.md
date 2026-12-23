# Document Analyzer — Backend API (v1.6.0)

REST API server for the **Document Analyzer** web application (MERN stack).

## Core Capabilities
- **Single & Batch File Upload:** Processes individual files and multi-file batches via Multer (up to 25 MB per file, 20 files per batch; PDF, TXT, Markdown, CSV, JSON, DOCX, PNG, JPG/JPEG).
- **Multi-Format Text Extraction:** Dedicated parsers for PDF, DOCX, TXT, JSON, CSV, and Markdown.
- **AI Analysis & Local Fallback:** Prioritizes `gemini-3.5-flash-lite` with fallback across configured Gemini models (`gemini-3.6-flash`, `gemini-3.7-flash`) and automatic local text analysis when `GEMINI_API_KEY` is absent or unavailable.
- **Analytics & PII Redaction:** Readability metrics, lexical diversity, top bigrams, and redaction for emails, IBANs, and phone numbers (skipping ISO/European dates and invoice IDs).
- **Document Export:** Exports single documents and batch collections to DOCX, PDF, and XLSX.

## Docker Compose (Full Stack)
Expects `DocAnalyzerMERN` and `DocAnalyzerClient` as sibling directories (`../DocAnalyzerClient`):

```bash
cp .env.example .env
# Optional: set GEMINI_API_KEY in .env (otherwise local fallback is used)
docker compose up -d --build
```

- Runs `mongo:7`, a non-root Node.js `backend` container (`node` user), and an `nginx:alpine` `frontend` container exposed on `http://localhost:3000` (override via `APP_PORT`).
- `.env`, `node_modules`, `backups`, and `uploads` are excluded from the backend image via `.dockerignore`.

## Environment Variables
See `.env.example`:
- `PORT` — API port (default `5001`)
- `MONGO_URI` — MongoDB connection URI
- `GEMINI_API_KEY` — optional Google AI Studio key
- `DISABLE_CLEAR_ALL` — set `true` to disable bulk wipe (default `false`)
- `APP_PORT` — host port for the Nginx frontend container (default `3000`)

## API Endpoints
- `GET /api/health` (status, DB state, `aiConfigured`, `aiKeyValid`, uptime), `GET /api/health/details`, `GET /api/stats`
- `POST /api/singleFile`, `POST /api/multipleFiles`, `POST /api/reanalyze/:id`, `POST /api/compare`
- `GET /api/getSingleFiles`, `GET /api/getMultipleFiles`, `GET /api/singleFile/:id`
- `GET /api/singleFile/:id/analytics`, `POST /api/singleFile/:id/redact`
- `GET /api/singleFile/:id/export`, `GET /api/multipleFiles/:id/export`
- `DELETE /api/:id`, `DELETE /api/multipleFiles/:id`, `DELETE /api/clearAll`

## Scripts
- `npm start` — Start Express API server
- `npm run dev` — Start with Nodemon
- `npm test` — Run Node.js test suite
- `npm run backup-db` / `npm run reset-db` — Backup or reset MongoDB collections
- `node scripts/checkSyntax.js` — Verify JavaScript syntax across backend files

## Inspecting MongoDB Records

With Docker Compose running, MongoDB is exposed only on `127.0.0.1:27017` (configurable via `MONGO_PORT`).

- Connect VS Code MongoDB extension or Compass to `mongodb://127.0.0.1:27017/docanalyzer`.
- Collections: `singlefiles` (individual documents) and `multiplefiles` (batch collections).
- Quick CLI inspection:

```bash
docker compose exec mongo mongosh docanalyzer --eval "db.singlefiles.countDocuments()"
docker compose exec backend npm run inspect-db
```
