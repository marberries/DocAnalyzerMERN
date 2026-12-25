# Development Process and AI-Assisted Engineering

## Project and method

DocAnalyzer is a two-repository MERN application for uploading, extracting, analyzing, organizing, and exporting documents. The available branch history shows iterative work on diagnostics, security, sample data, testing, documentation, and the v1.7 modular refactor. The oldest history available in the current feature branch begins on 2026-12-22; earlier project dates and the complete original planning sequence are not established by this checkout.

Development followed short implementation and verification cycles: inspect the affected path, change the relevant module, add regression coverage, and run the repository checks. The user-provided project brief is the source for the course requirements and tool-use account below. Git history is the source for the dated milestones; it does not identify which lines were authored by a person or an AI tool.

## Architecture and stack

- Frontend: React 19, Vite, Axios, Vitest, React Testing Library, and modular CSS.
- Backend: Node.js, Express, Mongoose, MongoDB, Multer, Mammoth, pdf-parse, ExcelJS, docx, and PDFKit.
- Runtime AI: Google Gemini through `@google/genai`; deterministic local analysis is available when a Gemini key is unavailable or a request fails.
- Delivery and operations: Docker configuration, environment-variable configuration, Git, and GitHub feature branches.

The frontend is an SPA using relative `/api` requests. The backend separates route handling, controllers, services, repositories, models, helpers, and export builders. MongoDB stores document metadata and text layers; uploaded source files are stored on disk.

## Development contributions and AI tools

- The human project owner set the project goal and instructor requirements, made product decisions, supplied the current task brief, and is responsible for reviewing and accepting the submitted result. A per-commit attribution of human versus assisted code is not available from Git metadata.
- ChatGPT was used for technical discussion, design exploration, explaining errors, and development assistance.
- Codex was used to inspect and modify the codebase, refactor modules, add regression tests, and run verification for this delivery.
- Google Gemini is the application's runtime document-analysis integration. It is not described here as the coding assistant.

AI-assisted changes were treated as proposed engineering work: they were checked against the source, tests, and build results. This report does not claim that all code was written manually or generated entirely by AI.

## Verified branch milestones

The backend feature branch history records `3fe0607` and `a11a930` (2026-12-25), covering modularization/content-layer/coverage work and security dependency updates. Follow-up backend commits `c2e047f` and `f5795fe` added complete exports, persisted coverage metadata, report-layer labels, and regression tests; `cdc4fb3` and `4c8ddcf` contain final report updates. The frontend feature branch records `a728771`, `585470b`, `7b5cfe0`, and `696ae47` (2026-12-25), covering helper/CSS modularization, the Vite migration and entry document, and extraction of the integrity and coverage panel. These commits are pushed to their existing feature branches.

## Current verification snapshot

For this delivery, the backend Node test runner passed 45/45 tests. The frontend ESLint, Vitest, and Vite production build completed successfully; Vitest passed 24/24 tests. `npm audit --omit=dev` reported zero vulnerabilities in each repository. These results describe the current working tree at report generation time, not earlier commits.

## Known limitations and next steps

The historical chronology before 2026-12-22, authorship of individual changes, manual test sessions, and any real-user production measurements are not verifiable from the current checkout. The report therefore leaves them unknown. Useful future work includes stronger end-to-end testing against a configured MongoDB instance and live Gemini credentials, observability of provider latency and failures, and explicit schemas for embedded batch file records.
