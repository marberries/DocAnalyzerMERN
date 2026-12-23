# Live Evaluation & Demo Guide

## 1. Start the Full Stack

```bash
docker compose up -d --build
docker compose ps
curl -sS "http://127.0.0.1:3000/api/health?checkAi=true"
```

Open `http://localhost:3000`. Even without `GEMINI_API_KEY`, the local fallback analyzer keeps every workflow functional.

## 2. Walkthrough Using `samples/`

1. **Single Upload:** upload `samples/sample-service-agreement.txt` and review Summary, Key Takeaways, Keywords, and extracted dates/currency.
2. **Version Comparison:** upload `samples/sample-service-agreement-v2.md` and run a diff comparison against v1.
3. **JSON Parsing & PII Redaction:** upload `samples/sample-invoice.json`, inspect formatted JSON output, and trigger PII redaction to verify emails/phones are masked while dates remain intact.
4. **Batch Upload:** switch to **Batch** mode and upload `samples/sample-quarterly-metrics.csv` together with another fixture.
5. **Verify Persistence in MongoDB:**

```bash
docker compose exec backend npm run inspect-db
```

Or connect VS Code / Compass to `mongodb://127.0.0.1:27017/docanalyzer`.

## 3. Clean Shutdown (Keeping Data)

```bash
docker compose down
```

Use `docker compose down -v` only if you want to erase the `mongo_data` and `backend_uploads` volumes.
