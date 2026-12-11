# DocAnalyzerMERN — Intelligent Document Parsing & AI Metadata API

[![Server CI](https://github.com/marberries/DocAnalyzerMERN/actions/workflows/ci.yml/badge.svg)](https://github.com/marberries/DocAnalyzerMERN/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.x-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Google%20Gemini-3.6%20Flash-4285F4?logo=google&logoColor=white)
![Release](https://img.shields.io/badge/Release-v1.1.0-blue)

REST API service for uploading, text extraction, semantic classification, and summarization of documents powered by **Google Gemini AI**, a deterministic local heuristic fallback parser, and **MongoDB**.

> **Frontend Client:** [marberries/DocAnalyzerClient](https://github.com/marberries/DocAnalyzerClient) (React 19 interface proxying requests to port `5001`).

---

## Key Features

- **Multi-Format Text Extraction:** Supports `PDF`, `DOCX`, `TXT`, `MD`, `CSV`, `JSON`, and raster images (`PNG`, `JPG`, `JPEG`).
- **Gemini AI Document Intelligence:** Generates an executive summary, structured key takeaways, searchable keyword tags, and topic classification (`Legal / Contract`, `Financial Report`, `Academic / Research`, `Technical Documentation`, `General Document`).
- **Resilient Model Cascade & Fallback:** Prioritizes active Gemini models (`gemini-3.6-flash` -> `gemini-3.5-flash-lite` -> `gemini-3.7-flash`) with automatic fallback to local text analysis if external API quotas or network timeouts occur.
- **Single & Batch Processing:** Handles individual uploads (up to **25 MB**) and batch collections (up to **20 files** per request) with automated `batchSummary` synthesis.
- **Search, Filtering & Analytics:** Supports full-text query search (`?q=`), category filtering (`?category=`), AI re-analysis (`POST /api/reanalyze/:id`), and repository metrics (`GET /api/stats`).
- **Filesystem Integrity:** Decodes UTF-8 filenames (preserving Cyrillic and non-ASCII characters), auto-provisions the `uploads/` directory, and removes orphaned files on record deletion or database failure.

---

## Document Processing Pipeline

```mermaid
flowchart LR
    Client["React Client (:3000)"] -->|multipart/form-data| Multer["Multer Upload & MIME Filter"]
    Multer -->|UTF-8 Filename + Disk Save| Extractor["Text & Content Extractor"]
    Extractor -->|Raw Text + Metadata| Gemini{"Gemini AI Cascade\n(3.6-flash / 3.5-lite)"}
    Gemini -->|200 OK JSON| Mongo[("MongoDB Atlas / Local")]
    Gemini -->|Timeout / Fallback| LocalParser["Local Heuristic Analyzer"]
    LocalParser --> Mongo
    Mongo -->|201 Created JSON| Client
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Runtime & Framework** | Node.js `>= 20`, Express `5.x`, CORS, Morgan |
| **Database** | MongoDB, Mongoose `9.x` |
| **AI & Parsing** | Google Gemini API, `pdf-parse`, `mammoth`, local fallback analyzer |
| **File Uploads** | `multer` (`25 MB` per file limit, up to `20` files per batch) |
| **Testing & CI** | Built-in `node:test`, `node:assert/strict`, GitHub Actions |

---

## Project Structure

```text
DocAnalyzerMERN/
├── .github/workflows/ci.yml        # Automated syntax check and unit test pipeline
├── controllers/
│   └── fileuploaderController.js   # Upload handlers, Gemini AI cascade, search, and stats
├── docs/
│   ├── API.md                      # REST API request and response reference
│   └── ARCHITECTURE.md             # System architecture and MongoDB schema specification
├── helpers/filehelper.js           # Multer storage configuration, MIME filter, and limits
├── models/
│   ├── singlefile.js               # Mongoose schema for single documents
│   └── multiplefile.js             # Mongoose schema for batch collections
├── routes/file-upload-routes.js    # Express router definitions under /api/*
├── test/server.test.js             # Unit tests for schemas, limits, and routes
├── .env.example                    # Environment variable template
├── CHANGELOG.md                    # Release version history
├── database.js                     # MongoDB connection setup
└── index.js                        # Express server entry point
```

---

## Quick Start

### 1. Clone and Install Dependencies

```bash
git clone [https://github.com/marberries/DocAnalyzerMERN.git](https://github.com/marberries/DocAnalyzerMERN.git)
cd DocAnalyzerMERN
npm install
```

### 2. Configure Environment Variables

```bash
cp .env.example .env
```

Set the required values inside `.env`:

```env
PORT=5001
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/docanalyzer
GEMINI_API_KEY=<your_google_ai_studio_api_key>
```

### 3. Run the Server

```bash
# Production mode (port 5001)
npm start

# Development mode with auto-reload (nodemon)
npm run dev
```

Verify health status:

```bash
curl -s http://localhost:5001/api/health
```

---

## REST API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server status, MongoDB connection state, and Gemini API key validation |
| `GET` | `/api/stats` | Repository metrics: document/batch counts, word totals, and category breakdown |
| `POST` | `/api/singleFile` | Upload and analyze a single file (`multipart/form-data`, field `file`) |
| `POST` | `/api/multipleFiles` | Upload and analyze up to 20 files (`multipart/form-data`, fields `title`, `files`) |
| `POST` | `/api/reanalyze/:id` | Re-run Gemini AI analysis on an existing stored document |
| `GET` | `/api/getSingleFiles` | List stored documents (supports `?q=term&category=Category`) |
| `GET` | `/api/singleFile/:id` | Retrieve a single document record by `ObjectId` |
| `GET` | `/api/getMultipleFiles` | List all batch collections ordered newest first |
| `DELETE` | `/api/multipleFiles/:id` | Delete a batch collection and remove all associated files from disk |
| `DELETE` | `/api/:id` | Delete a single document record and remove its stored file from disk |

Detailed payload examples are documented in [docs/API.md](docs/API.md), and internal system design and schemas are covered in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Testing & CI

```bash
npm test
```

Tests run via the native Node.js test runner (`node:test`) and execute automatically on every push or pull request to `main` via GitHub Actions.
