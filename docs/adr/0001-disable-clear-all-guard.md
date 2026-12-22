# ADR 0001: Guard DELETE /api/clearAll with DISABLE_CLEAR_ALL

- **Status:** Accepted
- **Context:** Shared and demo deployments should not allow accidental one-click removal of all documents and batches.
- **Decision:** Check `process.env.DISABLE_CLEAR_ALL === 'true'` at the top of `clearAllDocuments` and immediately return HTTP `403`.
- **Consequences:** Local development keeps bulk clearing available by default, while hosted instances can safely block destructive archive wipes via environment configuration.
