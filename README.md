# Document Analyzer — Backend API (v1.4.6)

REST API server for the **Document Analyzer** web application (MERN stack).

## Core Capabilities
- **Single & Batch File Upload:** Processes individual files and multi-file batches via Multer.
- **Multi-Format Text Extraction:** Dedicated parsers for PDF, DOCX, TXT, JSON, CSV, and Markdown.
- **AI Analysis & Grounding:** Generates executive summaries, key takeaways, topic categories, and keywords while preserving European `DD.MM.YYYY` dates and filtering PDF font-glyph noise.
- **Document Management & Export:** Supports re-analysis, safe deletion from MongoDB and disk, and export to DOCX, PDF, and XLSX.

## Scripts
- `npm start` — Start Express API server
- `npm test` — Run Node.js test suite
