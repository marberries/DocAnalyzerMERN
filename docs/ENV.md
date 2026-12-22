# Environment Variables

Use `.env.example` as a template for local configuration and verify masked presence with `npm run check-env`.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `5001` | HTTP listening port. |
| `MONGO_URI` | Yes | — | MongoDB connection string. |
| `GEMINI_API_KEY` | No | empty | Gemini API key for AI analysis routes. |
| `CORS_ORIGIN` | No | empty | Comma-separated allowed origins; empty permits all origins for local dev. |
| `DISABLE_CLEAR_ALL` | No | unset | When `true`, blocks `DELETE /api/clearAll` with HTTP `403`. |
| `HEALTH_URL` | No | `http://127.0.0.1:<PORT>/api/health` | Target URL override for `npm run check-health`. |
