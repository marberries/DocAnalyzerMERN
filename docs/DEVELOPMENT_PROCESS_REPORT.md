# DocAnalyzer v1.7 — Development Process & Transparency Report

**Date:** 2026-12-25  
**Repositories:** `DocAnalyzerMERN`, `DocAnalyzerClient` (`refactor/v1.7-modular`)

## 1. Development Stages & Methodology
- Backend modularization: split `services/converterService.js` into `services/export/*` (`docxBuilder.js`, `pdfBuilder.js`, `xlsxBuilder.js`, `exportUtils.js`), added `controllers/*`, `services/*`, and `repositories/*`.
- Frontend modularization: extracted `src/utils/documentAnalysis.js`, split `src/styles/01-base.css`..`04-polish.css`, removed lines >200 chars.
- Audit & verification: full-text exports (no 15,000/8,000 truncation), explicit content layers (`Original` / `Normalized` / `AI`, no `Byte-exact`), accurate `analyzedChars` and `coveragePct` under failed chunks.

## 2. Tools & LLMs Used
- Node.js, React, Express/Mongoose, ESLint, `node:test`, Jest, Git.
- AI coding assistant / LLM (Gemini) for refactoring drafts, tests, and documentation under human review.

## 3. Manual vs. AI-Assisted Contribution (Estimated)
- Overall estimate: **~30% manual** (architecture, review triage, real-file checks, sign-off) / **~70% AI-assisted** (modularization drafts, helpers, formatting, docs).
