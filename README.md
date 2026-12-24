# Document Analyzer - Backend API & Full-Stack Setup (v1.6.1)

> **START HERE.** This repository is the **Backend REST API** (Node.js / Express 5 / MongoDB / Gemini AI) and contains `docker-compose.yml` to launch the **entire application** (frontend + backend + MongoDB).
> **Frontend repository (React 19 UI):** https://github.com/marberries/DocAnalyzerClient

---

## 1. Clone Both Repositories Side by Side (Required)

`docker-compose.yml` builds the frontend from `../DocAnalyzerClient`, so both folders **must** sit inside the same parent directory:

```bash
mkdir docanalyzer && cd docanalyzer
git clone https://github.com/marberries/DocAnalyzerMERN.git
git clone https://github.com/marberries/DocAnalyzerClient.git
```

Expected layout:

```text
docanalyzer/
  DocAnalyzerMERN/     # Backend API + docker-compose.yml (run commands here)
  DocAnalyzerClient/   # Frontend React 19 UI
```

---

## 2. Run with Docker Compose (Recommended)

Start Docker Desktop (or Colima on macOS) first, then run:

```bash
cd DocAnalyzerMERN
docker compose up -d --build
docker compose ps
```

- **Web App:** http://localhost:3000 (Nginx serves React and proxies `/api/` and `/uploads/` to the backend)
- **Database:** Bundled `mongo:7` container (no MongoDB Atlas setup needed in Docker mode)
- **Health check:** `curl http://localhost:3000/api/health`

---

## 3. Gemini AI API Key (Optional)

No API key is stored on GitHub (`.env` is gitignored and dockerignored). The app works in **two modes**:

1. **Without a key (default):** Everything runs using built-in local text analysis (`aiAnalyzed: false`). Uploading, text extraction, search, analytics, comparison, PII redaction, and export all work offline.
2. **With live Gemini AI:** Get a free API key from Google AI Studio (https://aistudio.google.com) and pass it using **one** of these options:

**Option A - pass the key directly in the command (no `.env` file needed):**

```bash
cd DocAnalyzerMERN
GEMINI_API_KEY="YOUR_GEMINI_API_KEY" docker compose up -d --build
```

**Option B - save the key in `DocAnalyzerMERN/.env`:**

```bash
cd DocAnalyzerMERN
cp .env.example .env
# Open .env and set: GEMINI_API_KEY=YOUR_GEMINI_API_KEY
# Never put API keys in DocAnalyzerClient and never commit .env
docker compose up -d --build
```

**Verify that the AI key is valid:**

```bash
curl "http://localhost:3000/api/health?checkAi=true"
# Expected with a valid key: "aiConfigured":true,"aiKeyValid":true
```

---

## 4. Quick Test & Stop

Sample files are included in `DocAnalyzerMERN/samples/`:
- `sample-service-agreement.txt`
- `sample-service-agreement-v2.md`
- `sample-invoice.json`
- `sample-quarterly-metrics.csv`

Stop containers:

```bash
docker compose down      # Stop (keeps database and uploads)
docker compose down -v   # Stop and remove database/upload volumes
```

---

## 5. Alternative: Run Locally Without Docker

Requires Node.js 22 (`.nvmrc`) and MongoDB (local or Atlas).

**Terminal 1 - Backend (`DocAnalyzerMERN`):**

```bash
cd DocAnalyzerMERN
cp .env.example .env   # Set MONGO_URI and optional GEMINI_API_KEY
npm ci
npm start              # http://localhost:5001
```

**Terminal 2 - Frontend (`DocAnalyzerClient`):**

```bash
cd DocAnalyzerClient
npm ci                 # .npmrc sets legacy-peer-deps=true
npm start              # http://localhost:3000 (proxies /api to :5001)
```

---

## 6. Environment Variables (`.env.example`)

- `PORT` - API port (default `5001`)
- `MONGO_URI` - MongoDB connection URI (non-Docker mode; Docker Compose uses `mongodb://mongo:27017/docanalyzer`)
- `GEMINI_API_KEY` - Optional Google AI Studio key for live Gemini analysis
- `CORS_ORIGIN` - Optional comma-separated allowed origins (empty allows all in local dev)
- `DISABLE_CLEAR_ALL` - Set to `true` to return HTTP `403` on `DELETE /api/clearAll`
- `APP_PORT` - Host port for Nginx frontend in Docker Compose (default `3000`)

---

## 7. Scripts

- `npm start` - Start Express API server
- `npm run dev` - Start with Nodemon
- `node scripts/checkSyntax.js` - Check JS syntax across backend files
- `npm test` - Run Node.js test suite (`node --test`)
- `npm run backup-db` / `npm run restore-db` / `npm run reset-db` - Database utilities
