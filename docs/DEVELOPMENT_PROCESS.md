# Development Process and AI-Assisted Engineering

## Project structure

DocAnalyzer is split between a React/Vite client and an Express/Mongoose API. The client sends multipart uploads and JSON requests to `/api`. The backend validates and stores uploaded files, extracts text, computes document analysis, persists metadata in MongoDB, and serves DOCX, PDF, and XLSX downloads.

Backend responsibilities are separated by use case. `fileuploaderController.js` is a compatibility re-export barrel; document, batch, and export request handling lives in their own controllers. `documentService.js` owns upload processing and analysis orchestration. `converterService.js` is the export facade over `services/export/{docx,pdf,xlsx}Builder.js`. Repositories handle Mongoose persistence, while extraction, Gemini, local analysis, storage, and redaction each have service modules.

On the client, `App.jsx` still coordinates much of the workspace. Uploads and content-layer presentation have separate components, analysis/download helpers are grouped under `src/utils/`, and `App.css` imports four functional stylesheet modules. The main workspace component remains large; the current refactor reduced helper and styling entanglement but did not complete a split of all workspace UI.

## Data and coverage

`originalText` is parser output before normalization; it is not the uploaded file's raw bytes. `normalizedText` is the cleaned text used for analysis and document text exports. `extractedText` mirrors normalized text for compatibility. Summaries and findings are generated analysis and are labeled separately in the UI and export reports.

Coverage is calculated from the union of successful half-open character ranges. With 8,000-character chunks and 500-character overlap, a 20,000-character document uses ranges `[0,8000)`, `[7500,15500)`, and `[15000,20000)`. A failed middle range leaves 13,000 unique characters covered (65%). At the five-chunk limit, a 50,000-character input requires seven chunks; if the five submitted chunks succeed, 38,000 characters are covered, 12,000 remain unprocessed, and coverage is 76%. `unprocessedChars` now includes both skipped text and submitted ranges that failed, based on `totalChars - analyzedChars`.

## Export defect and correction

The original export path trimmed text blocks, and batch outputs did not consistently include each source document's extracted text. The shared splitter now preserves block contents and splits at 30,000 characters to remain below Excel's 32,767-character cell limit. Single and batch DOCX, PDF, and XLSX builders include normalized extracted text. Tests round-trip over 100,000 multilingual characters and verify the tail marker beyond the cell boundary. PDF text parsers may normalize layout whitespace and emoji joiner characters, so PDF checks normalize those parser artifacts while still checking every repeated content segment and the trailing marker. DOCX and XLSX checks compare source content exactly.

## AI tools and responsibility

The project owner supplied the course requirements and product direction, made product decisions, and is responsible for review. ChatGPT supported technical discussion and development assistance. Codex inspected and changed the source, added regression tests, and ran verification for this delivery. Google Gemini is the application's runtime document-analysis provider. Git history does not establish line-level human or AI authorship.

## Verification snapshot

On 25 December 2026, backend `npm run verify` passed syntax checks and 49/49 tests. Frontend `npm run verify` passed ESLint, 24/24 Vitest tests, and the Vite production build. Production dependency audits reported zero vulnerabilities in both repositories.

A disposable Docker Compose project with its own MongoDB and uploads volumes was built from the current source. The frontend Nginx API proxy reached the backend; single and batch text uploads were stored and read back; all six single/batch format exports returned valid MIME types and nonempty files; `.exe` upload was rejected; and the uploaded records were deleted. The test data volumes were removed afterward. With no Gemini credential configured, the same run verified `provider: local`, `aiConfigured: false`, and persisted zero AI coverage. Live Gemini requests remain unverified.

GitHub Actions passed for backend commit `0768adb`: push run `51824002380` and pull request run `51824008742`. Both workflows emitted a non-blocking Node.js 20 deprecation warning for `actions/checkout@v4` and `actions/setup-node@v4`.

## History limits

The available feature-branch history starts on 22 December 2026 and does not establish the earlier project timeline. Git commit authorship cannot support more specific claims about individual AI-assisted lines or manual testing before this delivery.
