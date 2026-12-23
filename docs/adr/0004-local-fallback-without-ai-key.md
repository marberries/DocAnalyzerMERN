# ADR 0004: Local Fallback When GEMINI_API_KEY Is Absent

- **Status:** Accepted
- **Context:** Evaluators, local contributors, and CI runners should be able to boot and test the full stack without external AI credentials.
- **Decision:** Keep upload, parsing, entity extraction, PII redaction, and export workflows operational using local heuristic fallbacks whenever `GEMINI_API_KEY` is unset or external AI requests fail. Expose `aiConfigured` in `GET /api/health`.
- **Consequences:** Zero-secret local startup and deterministic tests; AI-enriched analysis activates automatically when a valid key is configured.
