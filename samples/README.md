# Anonymized Demo Fixtures

All files in this folder contain purely synthetic data for testing, CI validation, and course defense demonstrations.

| File | Demonstrated Workflow |
| --- | --- |
| `sample-service-agreement.txt` | Single upload, context extraction, PII redaction (email/phone), date preservation |
| `sample-service-agreement-v2.md` | Markdown ingestion and document comparison (diff vs. v1) |
| `sample-invoice.json` | JSON pretty-printing, currency/date entity extraction, `.example` email masking |
| `sample-quarterly-metrics.csv` | Structured CSV upload and batch collection analytics |

Upload any 2–4 files together under **Batch** mode to inspect `multiplefiles` summaries and XLSX/DOCX batch exports.
