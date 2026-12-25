# Development Process & AI-Assisted Engineering Transparency

## 1. Development Methodology & Stages

The **Document Analyzer** project (`DocAnalyzerMERN` backend and `DocAnalyzerClient` frontend) was developed iteratively from November 18, 2026 through December 25, 2026 using short build–test–review cycles tracked in Git:

1. **Proposal & Core MERN Prototype (Nov 18–28, 2026):**
   Defined the five approved course requirements with Dr. Tomasz Rak (single upload/analysis, batch upload, multi-format text extraction, summary/keywords generation, and re-analyze/delete management), initialized Express/MongoDB/React repositories, and established Docker Compose orchestration.
2. **Feature Expansion & Reliability Hardening (`v1.1.0`–`v1.4.7`, Dec 12–16, 2026):**
   Added multi-format exports (`DOCX`, `PDF`, `XLSX`), SHA-256 deduplication, Gemini model cascade with cooldown caching and local fallback, Unicode/Cyrillic filename repair, PDF glyph cleanup, overlapping multi-chunk analysis, and unit/regression test suites.
3. **Workspace Polish, Diagnostics & Packaging (`v1.5.0`–`v1.6.1`, Dec 16–24, 2026):**
   Added PII redaction, readability analytics, `DELETE /clearAll` guarded by `DISABLE_CLEAR_ALL`, health/stats diagnostics, sample documents, ADRs, and Docker quick-start documentation.
4. **Architecture Refactoring & Accuracy Fixes (`v1.7.0`, Dec 25, 2026):**
   Addressed instructor review feedback by removing 15,000/8,000-character truncation limits, separating `originalText`, `normalizedText`, and AI-processed outputs, fixing merged-interval `analyzedChars` coverage calculation when chunks fail, extracting backend `repositories/`, `services/`, and `controllers/` layers, eliminating long single-line handlers, and fixing encoding/regex/diff bugs.

## 2. Tools & Large Language Models Used

- **Core Stack & Runtime Tools:** Node.js (20+/22 in Docker), Express, MongoDB (`mongo:7`), Mongoose, React 19, Docker / Docker Compose, Git & GitHub.
- **Automated Testing & Validation:** Node.js built-in test runner (`node --test`), Jest + React Testing Library, ESLint, syntax check script (`scripts/checkSyntax.js`).
- **AI Coding Assistant / LLM:** **Google Gemini** was used as an interactive coding and documentation assistant throughout development.
- **Runtime Application AI (optional feature):** `@google/genai` SDK connects to Gemini models only when `GEMINI_API_KEY` is provided; otherwise a deterministic local fallback analyzer handles requests offline.

## 3. Manual vs. AI-Assisted Responsibilities

| Area | Implemented / Verified Manually (Author) | Generated or Modified with AI Assistance (Gemini) |
| :--- | :--- | :--- |
| Requirements & Scope | Defined topic, negotiated scope with Dr. Rak, made product/UI decisions, approved final acceptance | Drafted extended specification text and structured documentation checklists |
| Architecture & Code | Managed local repositories, `.env`/API key setup, branches, commits, reviews, and rejected/rolled back broken changes | Drafted backend controllers/services/repositories, React UI code, export helpers, regex fixes, and modular refactoring scripts |
| Testing & QA | Ran terminal commands, Docker Compose, manual browser verification on real PDF/DOCX/image files, collected screenshots and error logs | Wrote unit/regression tests and adjusted code based on actual terminal failures |
| Documentation | Verified accuracy against running containers and submitted deliverables | Drafted Markdown docs (`ARCHITECTURE.md`, ADRs, `DEVELOPMENT_PROCESS.md`) and email drafts |

All AI-suggested changes were applied locally by the author, executed against the local runtime and test suites, and inspected via Git history before submission. Exact commit history and diffs are preserved in both GitHub repositories.
