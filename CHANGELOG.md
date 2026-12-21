# Changelog

All notable changes to the backend service are documented in this file.

## [1.6.1] - 2026-12-21

### Added
- `scripts/restoreDb.js` (`npm run restore-db`) with `ObjectId`/`Date` restoration, safe upsert default, and `--replace` flag.
- Real HTTP smoke tests (`test/http.smoke.test.js`) covering `/`, `/api/health`, JSON `404`, and `DISABLE_CLEAR_ALL=true` (`403`).
- Optional `CORS_ORIGIN` comma-separated allowlist in `index.js` and `.env.example`.

### Fixed
- Enforced `DISABLE_CLEAR_ALL=true` in `DELETE /api/clearAll` returning HTTP `403`.

### Changed
- Upgraded Backend CI workflow to Node.js 22 with syntax check and `docker compose config --quiet`.

## [1.2.0] - 2026-12-12

### Added
- HTTP security headers via `helmet` and AI endpoint rate limiting (`express-rate-limit`).
- SHA-256 content hash deduplication (`fileHash`) on `POST /api/singleFile` to reuse existing AI analysis.
- Compact payload projection (`?compact=true`) on `GET /api/getSingleFiles` excluding `extractedText`.

## [1.1.0] - 2026-12-11

### Added
- Document lookup endpoint `GET /api/singleFile/:id` and repository analytics endpoint `GET /api/stats`.
- Search and category filtering query parameters (`q`, `category`) on `GET /api/getSingleFiles`.
- Batch deletion endpoint `DELETE /api/multipleFiles/:id` with disk cleanup.
- Automated unit test suite using built-in `node:test` (`npm test`) and GitHub Actions CI workflow.

### Fixed
- Prioritized active Gemini models (`gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.7-flash`) to eliminate model lookup timeouts.
- Decoded UTF-8 filenames properly so Cyrillic document names are preserved.
- Standardized all error responses to `{ "error": "..." }` JSON payloads and handled invalid `ObjectId` casts with `404`.
- Added automatic `uploads/` directory creation and cleanup of orphaned files when database writes fail.
