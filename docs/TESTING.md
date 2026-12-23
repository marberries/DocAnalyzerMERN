# Backend Testing Guide

The backend uses the built-in Node.js test runner (`node:test`) with no external test framework dependency.

## Commands

```bash
node scripts/checkSyntax.js
npm test
npm run check-uploads
```

## Test Categories

- `test/http.smoke.test.js` — real ephemeral HTTP server checks (`/`, `/api/health`, JSON `404`, `DISABLE_CLEAR_ALL=true`).
- `test/contextMetrics.test.js` — text normalization, context inference, metrics, and entity extraction.
- `test/repo.integrity.test.js` — core file presence and `.env.example` secret-leak guard.
- `test/samples.test.js` — anonymized fixture validation in `samples/`.
