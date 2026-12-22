# ADR 0002: Optional CORS_ORIGIN Allowlist

- **Status:** Accepted
- **Context:** Allowing all origins simplifies local development, but deployed environments benefit from explicit origin restrictions.
- **Decision:** Parse `CORS_ORIGIN` as a comma-separated list of origins in `index.js`. When non-empty, pass `{ origin: corsOrigins }` to `cors()`; otherwise keep default dev behavior.
- **Consequences:** Zero friction locally, predictable cross-origin tightening in production.
