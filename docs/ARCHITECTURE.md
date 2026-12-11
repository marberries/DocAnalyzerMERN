# DocAnalyzerMERN System Architecture

## 1. Request & Processing Lifecycle

1. **Ingestion & MIME Filtering (`helpers/filehelper.js`):**
   - `multer` validates file extensions and MIME types before writing to disk.
   - Stored filenames are prefixed with an ISO timestamp (`YYYY-MM-DDTHH-mm-ss.sssZ-<safeName>`), while original display names are decoded from `latin1` to `utf8` to preserve Cyrillic and international characters.
2. **Content Extraction (`controllers/fileuploaderController.js`):**
   - Plain-text formats (`TXT`, `MD`, `CSV`, `JSON`) are read directly as UTF-8.
   - `PDF` and `DOCX` files are parsed via `pdf-parse` and `mammoth`.
   - Image files (`PNG`, `JPG`, `JPEG`) are routed directly into Gemini multimodal analysis.
3. **AI Model Cascade & Deterministic Fallback:**
   - Requests iterate through `MODEL_PRIORITY` with per-request timeouts and a 30-minute success cache (`MODEL_CACHE_TTL_MS`).
   - Model responses are normalized into a strict JSON schema: `category`, `summary`, `keyFindings[]`, and `keywords[]`.
   - If external API quotas (`429`) or network errors occur, a local heuristic analyzer computes word counts, keywords, and a summary (`aiAnalyzed: false`).
4. **Transactional Disk Cleanup:**
   - If saving metadata to MongoDB throws an error, the `catch` block unlinks the uploaded file(s) from `uploads/`.
   - Calling `DELETE /api/:id` or `DELETE /api/multipleFiles/:id` deletes both the database document and the corresponding files on disk.

---

## 2. MongoDB Data Models

### `SingleFile` Collection (`models/singlefile.js`)

| Field | Type | Description |
| :--- | :--- | :--- |
| `fileName` | `String` (required) | Original UTF-8 document filename |
| `filePath` | `String` (required) | Relative storage path inside `uploads/` |
| `fileType` | `String` (required) | Detected MIME type |
| `fileSize` | `String` (required) | Human-readable file size (`KB` / `MB`) |
| `category` | `String` | Assigned topic category |
| `summary` | `String` | Generated English executive summary |
| `keyFindings` | `[String]` | Extracted bullet-point takeaways |
| `keywords` | `[String]` | Extracted searchable keyword tags |
| `extractedText` | `String` | Full extracted plain-text content |
| `wordCount` | `Number` | Total word count |
| `aiAnalyzed` | `Boolean` | `true` when analyzed by Gemini AI, `false` when using local fallback |
| `aiError` | `String` | Diagnostic message when external AI analysis falls back |

### `MultipleFile` Collection (`models/multiplefile.js`)

| Field | Type | Description |
| :--- | :--- | :--- |
| `title` | `String` (required) | User-defined batch collection title |
| `batchSummary` | `String` | Aggregated summary across all files in the batch |
| `files` | `[Object]` | Embedded array of analyzed file metadata objects |

---

## 3. Standardized Error Contract

All validation errors, missing records (`CastError` / `404`), and upload limit violations return a consistent JSON structure:

```json
{
  "error": "Document not found"
}
```
