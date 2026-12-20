const { analyzeReadability } = require("../helpers/textAnalytics");
const { redactSensitiveText } = require("../helpers/piiRedactor");
/**
 * fileuploaderController.js
 * Handles document upload, analysis, integrity auditing, and multi-format export:
 *  - single file upload (POST /singleFile)
 *  - batch upload (POST /multipleFiles)
 *  - re-analysis (POST /reanalyze/:id)
 *  - multi-format export (GET /singleFile/:id/export and GET /multipleFiles/:id/export)
 *  - deletion (DELETE /:id and DELETE /multipleFiles/:id)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const SingleFile = require('../models/singlefile');
const MultipleFile = require('../models/multiplefile');
const {
    buildSingleExport,
    buildBatchExport,
    buildContentDisposition
} = require('../services/converterService');

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const AI_CONTEXT_CHAR_LIMIT = 8000;

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const decodeFilename = (name) => {
    if (!name) return 'document';
    return /[^\u0000-\u00ff]/.test(name) ? name : Buffer.from(name, 'latin1').toString('utf8');
};

const fileSizeFormatter = (bytes, decimal) => {
    if (bytes === 0) return '0 Bytes';
    const dm = decimal || 2;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const index = Math.floor(Math.log(bytes) / Math.log(1000));
    return parseFloat((bytes / Math.pow(1000, index)).toFixed(dm)) + ' ' + sizes[index];
};

const repairMojibake=(v)=>{if(!v)return "";const t=String(v);if(/[ÐÑ][\u0080-\u00bf]/.test(t)){try{const f=Buffer.from(t,"latin1").toString("utf8");if(!f.includes("\uFFFD"))return f;}catch(_){}}return t;};const normalizeExtractedText=(raw)=>{if(!raw)return "";return String(raw).replace(/\r\n?/g,"\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/g,"").replace(/[Ġġ]+/g," ").replace(/(?:^|\s)[ħĪĩĬĭĮįİıĲĳĴĵĶķĸĹĺĻļĽľĿŀŁłì]+(?=\s|$)/g," ").replace(/(?:\*\s*){3,}/g," ").replace(/[^\S\n]+/g," ").replace(/ *\n */g,"\n").replace(/\n{3,}/g,"\n\n").trim();};

const extractDocumentContent = async (filePath, mimeType, originalName) => {
    let text = '';
    try {
        const absolutePath = path.resolve(filePath);
        if (!fs.existsSync(absolutePath)) return '';
        if (mimeType === 'application/pdf') {
            const dataBuffer = fs.readFileSync(absolutePath);
            if (typeof pdfParse === 'function') {
                const parsed = await pdfParse(dataBuffer);
                text = parsed.text || '';
            } else if (pdfParse && pdfParse.PDFParse) {
                const parser = new pdfParse.PDFParse({ data: dataBuffer });
                const parsed = await parser.getText();
                text = parsed.text || '';
            }
        } else if (mimeType === DOCX_MIME || originalName.toLowerCase().endsWith('.docx')) {
            const result = await mammoth.extractRawText({ path: absolutePath });
            text = result.value || '';
        } else if (mimeType.startsWith('text/') || mimeType === 'application/json') {
            const raw = fs.readFileSync(absolutePath, 'utf8'); if (mimeType === 'application/json' || originalName.toLowerCase().endsWith('.json')) { try { text = JSON.stringify(JSON.parse(raw), null, 2); } catch (_) { text = raw; } } else { text = raw; }
        } else if (mimeType.startsWith('image/')) {
            text = '';
        }
    } catch (err) {
        console.error('Extraction error:', err.message);
    }
    return normalizeExtractedText(text);
};

const detectDocumentAnomalies = ({ mimeType, extractedText, totalChars, analyzedChars, aiAnalyzed }) => {
    const anomalies = [];
    const isImage = Boolean(mimeType && mimeType.startsWith('image/'));

    if ((!extractedText || extractedText.trim().length < 15) && !(isImage && aiAnalyzed)) {
        anomalies.push('EMPTY_TEXT_LAYER: No readable plain text layer detected (scanned or image-only document).');
    }
    if (extractedText && extractedText.includes('\uFFFD')) {
        anomalies.push('CORRUPTED_ENCODING: Replacement characters detected in extracted text.');
    }
    if (aiAnalyzed && totalChars > AI_CONTEXT_CHAR_LIMIT && analyzedChars < totalChars) {
        const coveragePct = Math.max(1, Math.round((analyzedChars / totalChars) * 100));
        anomalies.push(
            `PARTIAL_AI_COVERAGE: AI analyzed ${analyzedChars.toLocaleString('en-US')} of ${totalChars.toLocaleString('en-US')} chars (${coveragePct}%). Full document is preserved on export.`
        );
    }
    return anomalies;
};

const extractDocumentEntities = (text) => {
    if (!text) return [];
    const matches = new Set();
    const dateMatches = text.match(/\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/g) || [];
    const moneyMatches = text.match(/(?:\$|€|£|₽|₸)\s?\d[\d\s,.]*|\b\d[\d\s,.]*\s?(?:USD|EUR|GBP|RUB|KZT|PLN)\b/gi) || [];
    for (const item of [...dateMatches, ...moneyMatches]) {
        const cleaned = String(item).replace(/[\s,;.!?()[\]{}"']+$/g, "").replace(/^[\s,;.!?()[\]{}"']+/g, "").trim();
        if (cleaned.length >= 2 && cleaned.length <= 32) matches.add(cleaned);
        if (matches.size >= 8) break;
    }
    return Array.from(matches);
};

const buildStructureUnits = (text) => {
    if (!text || !text.trim()) return [];
    const paras = String(text)
        .replace(/\r\n/g, "\n")
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean);

    const units = [];
    const chunkSize = 1800;
    let currentLabel = "Section 1";
    let sectionIdx = 1;
    let buf = "";

    const flush = () => {
        const clean = buf.trim();
        if (!clean) return;
        const words = clean.split(/\s+/).filter(Boolean).length;
        units.push({
            label: currentLabel,
            charCount: clean.length,
            wordCount: words,
            preview: clean.length > 140 ? clean.slice(0, 137) + "..." : clean
        });
        buf = "";
        sectionIdx += 1;
        currentLabel = "Section " + sectionIdx;
    };

    for (const p of paras) {
        const headingMatch = p.match(/^(?:chapter|section|part|глава|раздел|статья|\d+\.)\s+.{1,60}$/i);
        if (headingMatch && buf.trim().length > 120) {
            flush();
            currentLabel = p.slice(0, 64);
        }
        if ((buf + "\n\n" + p).length > chunkSize && buf.trim().length > 0) {
            flush();
        }
        buf += (buf ? "\n\n" : "") + p;
    }
    if (buf.trim().length > 0) {
        flush();
    }
    return units.slice(0, 40);
};

const compareDocumentTexts = (baseText, targetText) => {
    const aLines = Array.from(new Set(
        String(baseText || "")
            .replace(/\r\n/g, "\n")
            .split(/\n+/)
            .map((l) => l.trim())
            .filter((l) => l.length > 3)
    ));
    const bLines = Array.from(new Set(
        String(targetText || "")
            .replace(/\r\n/g, "\n")
            .split(/\n+/)
            .map((l) => l.trim())
            .filter((l) => l.length > 3)
    ));

    const aSet = new Set(aLines);
    const bSet = new Set(bLines);

    const added = bLines.filter((line) => !aSet.has(line)).slice(0, 25);
    const removed = aLines.filter((line) => !bSet.has(line)).slice(0, 25);
    const unchangedCount = bLines.filter((line) => aSet.has(line)).length;
    const unionCount = new Set([...aSet, ...bSet]).size || 1;
    const similarityPct = Math.round((unchangedCount / unionCount) * 100);

    return {
        similarityPct,
        unchangedCount,
        addedCount: added.length,
        removedCount: removed.length,
        added,
        removed
    };
};

const compareDocuments = async (req, res) => {
    try {
        const { sourceId, targetId } = req.body || {};
        if (!sourceId || !targetId || !isValidObjectId(sourceId) || !isValidObjectId(targetId)) {
            return res.status(400).json({ error: "Valid sourceId and targetId are required" });
        }
        const [sourceDoc, targetDoc] = await Promise.all([
            SingleFile.findById(sourceId),
            SingleFile.findById(targetId)
        ]);
        if (!sourceDoc || !targetDoc) {
            return res.status(404).json({ error: "One or both documents were not found" });
        }

        const sourceText = sourceDoc.filePath && !(sourceDoc.fileType || "").startsWith("image/")
            ? (await extractDocumentContent(sourceDoc.filePath, sourceDoc.fileType, sourceDoc.fileName)) || sourceDoc.extractedText || ""
            : sourceDoc.extractedText || "";
        const targetText = targetDoc.filePath && !(targetDoc.fileType || "").startsWith("image/")
            ? (await extractDocumentContent(targetDoc.filePath, targetDoc.fileType, targetDoc.fileName)) || targetDoc.extractedText || ""
            : targetDoc.extractedText || "";

        const diff = compareDocumentTexts(sourceText, targetText);
        return res.status(200).json({
            source: { _id: sourceDoc._id, fileName: sourceDoc.fileName, wordCount: sourceDoc.wordCount || 0 },
            target: { _id: targetDoc._id, fileName: targetDoc.fileName, wordCount: targetDoc.wordCount || 0 },
            ...diff
        });
    } catch (error) {
        return res.status(400).json({ error: error.message });
    }
};

const buildLocalSummary = (cleanText, originalName) => {
    if (!cleanText || cleanText.length < 15) {
        return `File "${originalName}" uploaded. No readable plain text layer detected.`;
    }
    const sentences = cleanText
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 30 && s.length < 320);

    if (sentences.length >= 2) {
        return sentences.slice(0, 3).join(' ');
    }
    return cleanText.length > 320 ? cleanText.slice(0, 320) + '...' : cleanText;
};

const extractLocalKeywords = (cleanText) => {
    if (!cleanText) return [];
    const words = cleanText
        .toLowerCase()
        .replace(/[^a-zа-яё0-9\s-]/gi, '')
        .split(/\s+/)
        .filter((w) => w.length > 3 && w.length < 24);

    const stopWords = new Set([
        'this', 'that', 'with', 'from', 'have', 'were', 'been', 'their', 'which',
        'will', 'would', 'there', 'about', 'into', 'more', 'other', 'such', 'only',
        'also', 'than', 'then', 'them', 'these', 'some', 'could', 'what', 'when',
        'where', 'each', 'every', 'both', 'most', 'many', 'must', 'shall', 'should',
        'document', 'file', 'page', 'using', 'based'
    ]);

    const freq = {};
    words.forEach((w) => {
        if (!stopWords.has(w)) {
            freq[w] = (freq[w] || 0) + 1;
        }
    });

    return Object.entries(freq)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map((entry) => entry[0]);
};

const MODEL_PRIORITY = [
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.7-flash'
];

const MODEL_CACHE_TTL_MS = 30 * 60 * 1000;
const CALL_TIMEOUT_MS = 12000;
const CHAIN_BUDGET_MS = 25000;
const DISCOVERY_TIMEOUT_MS = 6000;
const EXCLUDED_MODEL_PATTERN = /(tts|image|embedding|audio|veo|imagen|robotics|computer-use|deep-research|lyria|antigravity|nano-banana|transcribe|omni)/i;

let cachedGeminiModel = null;
let discoveredModels = null;
let discoveredAt = 0;

const modelBlockedUntil = new Map();

const isModelBlocked = (model) => (modelBlockedUntil.get(model) || 0) > Date.now();

const blockModelFor = (model, ms) => {
    modelBlockedUntil.set(model, Date.now() + ms);
};

const describeGeminiError = (err) => {
    const raw = err && err.message ? String(err.message) : 'Unknown Gemini API error';
    try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.error) {
            return (parsed.error.status || parsed.error.code || 'ERROR') + ': ' + (parsed.error.message || raw);
        }
    } catch (ignored) { /* keep raw */ }
    return raw;
};

const blockDelayFor = (err) => {
    const description = describeGeminiError(err);
    if (/RESOURCE_EXHAUSTED|quota/i.test(description)) return 10 * 60 * 1000;
    if (/UNAVAILABLE|high demand|timed out/i.test(description)) return 60 * 1000;
    if (/NOT_FOUND|not found|no longer available/i.test(description)) return 6 * 60 * 60 * 1000;
    return 60 * 1000;
};

const withTimeout = (promise, ms, label) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label + ' timed out after ' + ms + ' ms')), ms);
    promise.then(
        (value) => { clearTimeout(timer); resolve(value); },
        (error) => { clearTimeout(timer); reject(error); }
    );
});

const friendlyAnalysisError = (err) => {
    const description = describeGeminiError(err || {});
    if (/RESOURCE_EXHAUSTED|quota/i.test(description)) {
        return 'Gemini quota limit reached, so a local summary was generated. Try again later or use another API key.';
    }
    if (/UNAVAILABLE|high demand/i.test(description)) {
        return 'Gemini is temporarily overloaded, so a local summary was generated. Try again shortly.';
    }
    if (/timed out/i.test(description)) {
        return 'Gemini did not answer in time, so a local summary was generated. Try again shortly.';
    }
    return description.slice(0, 300);
};

const generateOnce = async (ai, modelName, contentsPayload) => {
    const response = await withTimeout(
        ai.models.generateContent({
            model: modelName,
            contents: contentsPayload,
            config: { responseMimeType: 'application/json' }
        }),
        CALL_TIMEOUT_MS,
        modelName
    );
    if (!response || !response.text) {
        throw new Error(modelName + ' returned an empty response');
    }
    return response.text;
};

const scoreModelName = (name) => {
    let score = 0;
    if (/^gemini-\d+(\.\d+)?-flash$/.test(name)) score += 100;
    else if (/^gemini-\d+(\.\d+)?-flash-lite$/.test(name)) score += 60;
    else if (/^gemini-\d+(\.\d+)?-flash-preview$/.test(name)) score += 40;
    else if (/^gemini-\d+(\.\d+)?-pro/.test(name)) score += 10;
    const version = name.match(/gemini-(\d+(?:\.\d+)?)/);
    if (version) score += parseFloat(version[1]);
    return score;
};

const discoverTextModels = async (apiKey) => {
    if (discoveredModels && Date.now() - discoveredAt < MODEL_CACHE_TTL_MS) {
        return discoveredModels;
    }
    try {
        const listRes = await withTimeout(
            fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(apiKey)),
            DISCOVERY_TIMEOUT_MS,
            'Model discovery'
        );
        if (!listRes.ok) return discoveredModels || [];
        const listData = await withTimeout(listRes.json(), DISCOVERY_TIMEOUT_MS, 'Model discovery JSON');
        const names = (listData.models || [])
            .filter((model) => Array.isArray(model.supportedGenerationMethods)
                && model.supportedGenerationMethods.includes('generateContent')
                && model.name
                && !EXCLUDED_MODEL_PATTERN.test(model.name))
            .map((model) => model.name.replace(/^models\//, ''))
            .sort((a, b) => scoreModelName(b) - scoreModelName(a));
        discoveredModels = names;
        discoveredAt = Date.now();
        return names;
    } catch (err) {
        console.error('Gemini model discovery failed:', describeGeminiError(err));
        return discoveredModels || [];
    }
};

const requestGeminiAnalysis = async (ai, apiKey, contentsPayload) => {
    const startedAt = Date.now();
    const candidates = [];

    if (cachedGeminiModel) candidates.push(cachedGeminiModel);
    for (const model of MODEL_PRIORITY) {
        if (!candidates.includes(model)) candidates.push(model);
    }

    let lastError = null;

    const attempt = async (model) => {
        try {
            const text = await generateOnce(ai, model, contentsPayload);
            if (text) {
                cachedGeminiModel = model;
                modelBlockedUntil.delete(model);
                console.log('Gemini analysis succeeded with model: ' + model + ' in ' + (Date.now() - startedAt) + ' ms');
                return text;
            }
        } catch (err) {
            lastError = err;
            blockModelFor(model, blockDelayFor(err));
            if (cachedGeminiModel === model) cachedGeminiModel = null;
            console.warn('Gemini model ' + model + ' failed: ' + describeGeminiError(err).slice(0, 140));
        }
        return null;
    };

    for (const model of candidates) {
        if (Date.now() - startedAt > CHAIN_BUDGET_MS) break;
        if (isModelBlocked(model)) continue;
        const text = await attempt(model);
        if (text) return text;
    }

    if (Date.now() - startedAt < CHAIN_BUDGET_MS) {
        const discovered = await discoverTextModels(apiKey);
        for (const model of discovered) {
            if (candidates.includes(model) || isModelBlocked(model)) continue;
            if (Date.now() - startedAt > CHAIN_BUDGET_MS) break;
            const text = await attempt(model);
            if (text) return text;
        }
    }

    throw lastError || new Error('No compatible Gemini model responded');
};

function buildOverlappingChunks(text, chunkSize = AI_CONTEXT_CHAR_LIMIT, overlap = 500, maxChunks = 3) {
    const clean = String(text || "");
    if (!clean) return [];
    const size = Math.max(500, Number(chunkSize) || AI_CONTEXT_CHAR_LIMIT);
    const ov = Math.max(0, Math.min(Math.floor(size / 4), Number(overlap) || 500));
    if (clean.length <= size) {
        return [{ index: 1, start: 0, end: clean.length, content: clean }];
    }
    const step = Math.max(1, size - ov);
    const chunks = [];
    for (let start = 0; start < clean.length && chunks.length < maxChunks; start += step) {
        const end = Math.min(clean.length, start + size);
        chunks.push({
            index: chunks.length + 1,
            start,
            end,
            content: clean.slice(start, end)
        });
        if (end >= clean.length) break;
    }
    return chunks;
}

function inferDocumentContext(text, category = "") {
    const sample = String(text || "");
    const lower = (sample + " " + String(category || "")).toLowerCase();
    if (/\b(ticket|saver day pass|sbb|train|rail|railway|ga travelcard|flight|boarding pass|airline|departure|arrival|билет|поезд|жд|рейс|вылет|прил[её]т|маршрут)\b/i.test(lower)) {
        return "travel";
    }
    if (/\b(resume|curriculum vitae|\bcv\b|experience|education|skills|work history|employment|резюме|опыт работы|навыки|образование|помощник руководителя)\b/i.test(lower)) {
        return "resume";
    }
    if (/\b(invoice|payment|budget|vat|tax|total|amount|balance|сч[её]т|оплата|бюджет|ндс|сумма|баланс)\b/i.test(lower) || /\b(CHF|USD|EUR|GBP|RUB|KZT|PLN)\s*\d/i.test(sample)) {
        return "financial";
    }
    if (/\b(contract|agreement|clause|terms|tariff|liability|refund|договор|соглашение|условия|тариф|возврат)\b/i.test(lower)) {
        return "legal";
    }
    if (/\b(api|server|database|architecture|endpoint|schema|deploy|kubernetes|react|node)\b/i.test(lower)) {
        return "technical";
    }
    if (/\b(research|university|algorithm|experiment|methodology|abstract|исследование|университет|алгоритм)\b/i.test(lower)) {
        return "academic";
    }
    return "general";
}

function inferContextualMetrics(text, category, parsedMetrics) {
    const srcText = String(text || "");
    const detectedContext = inferDocumentContext(srcText, category);

    if (Array.isArray(parsedMetrics) && parsedMetrics.length > 0) {
        const cleaned = parsedMetrics
            .filter((m) => m && m.label && m.value !== undefined && m.value !== null && String(m.value).trim() !== "")
            .filter((m) => !/fraternity/i.test(String(m.label) + " " + String(m.value)))
            .slice(0, 4)
            .map((m) => ({
                label: String(m.label).trim().slice(0, 50),
                value: String(m.value).trim().slice(0, 50),
                unit: String(m.unit || "").trim().slice(0, 24),
                kind: String(m.kind || detectedContext || "metric").trim().slice(0, 24)
            }));
        if (cleaned.length > 0) return cleaned;
    }

    if (!srcText) return [];

    if (detectedContext === "travel") {
        const metrics = [];
        const fareMatch = srcText.match(/\b(CHF|EUR|USD|GBP|KZT|RUB|PLN)\s*\d+(?:[.,]\d{2})?\b/i);
        if (fareMatch) {
            metrics.push({ label: "Ticket Fare", value: fareMatch[0].toUpperCase(), unit: "fare", kind: "travel" });
        }
        const validMatch = srcText.match(/\b(?:Valid|Date|Departure)[:\s]+(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/i)
            || srcText.match(/\b(\d{2}\.\d{2}\.\d{4})\b/);
        if (validMatch) {
            metrics.push({ label: "Travel Date", value: validMatch[1], unit: "date", kind: "travel" });
        }
        const ticketIdMatch = srcText.match(/\b(?:Ticket-ID|Order no\.?|PNR|Booking)[:\s#]*([A-Z0-9-]{5,20})\b/i);
        if (ticketIdMatch) {
            metrics.push({ label: "Reference ID", value: ticketIdMatch[1], unit: "id", kind: "travel" });
        }
        const vatMatch = srcText.match(/\b(\d+(?:[.,]\d+)?%)\s*VAT\b/i);
        if (vatMatch && metrics.length < 4) {
            metrics.push({ label: "Included VAT", value: vatMatch[1], unit: "tax", kind: "travel" });
        }
        if (metrics.length > 0) return metrics.slice(0, 4);
    }

    if (detectedContext === "resume") {
        const metrics = [];
        const periodMatch = srcText.match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z.]*\s+20\d{2}\s*[–—-]\s*(?:Present|Current|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z.]*\s+20\d{2})\b/i);
        if (periodMatch) {
            metrics.push({ label: "Timeline", value: periodMatch[0], unit: "period", kind: "resume" });
        }
        const phoneMatch = srcText.match(/(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,3}\d{2,4}/);
        if (phoneMatch) {
            metrics.push({ label: "Contact Phone", value: phoneMatch[0].trim(), unit: "contact", kind: "resume" });
        }
        const emailMatch = srcText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
        if (emailMatch) {
            metrics.push({ label: "Email", value: emailMatch[0].trim(), unit: "contact", kind: "resume" });
        }
        const wordTotal = srcText.split(/\s+/).filter(Boolean).length;
        if (wordTotal > 0 && metrics.length < 4) {
            metrics.push({ label: "Profile Volume", value: String(wordTotal), unit: "words", kind: "resume" });
        }
        if (metrics.length > 0) return metrics.slice(0, 4);
    }

    const amounts = srcText.match(/(?:[$€£¥₽₸]|\bCHF\b|\bUSD\b|\bEUR\b)\s*\d+(?:[.,]\d{2})?/gi);
    if (amounts && amounts.length > 0) {
        return [{ label: "Detected Amount", value: amounts[0].trim(), unit: "currency", kind: "financial" }];
    }

    return [];
}

const analyzeDocument = async (filePath, mimeType, extractedText, originalName) => {
    const words = extractedText
        ? extractedText.split(/\s+/).filter((w) => w.length > 0)
        : [];
    const wordCount = words.length;

    let category = 'General Document';
    const lower = (extractedText + ' ' + originalName).toLowerCase();
    if (lower.includes('contract') || lower.includes('agreement') || lower.includes('clause') || lower.includes('legal')) {
        category = 'Legal / Contract';
    } else if (lower.includes('invoice') || lower.includes('payment') || lower.includes('budget') || lower.includes('financial')) {
        category = 'Financial Report';
    } else if (lower.includes('lecture') || lower.includes('research') || lower.includes('algorithm') || lower.includes('university') || lower.includes('laboratory')) {
        category = 'Academic / Research';
    } else if (lower.includes('api') || lower.includes('server') || lower.includes('database') || lower.includes('architecture') || lower.includes('resume') || lower.includes('cv')) {
        category = 'Technical Documentation';
    }

    let documentContext=inferDocumentContext(extractedText,category);if(/(ticket|saver day pass|boarding pass|itinerary|railway|sbb|passenger|flight|билет|поезд)/i.test(lower)){category="General Document";documentContext="travel_ticket";}
    let contextualMetrics = [];
    let summary = buildLocalSummary(extractedText, originalName);
    let keywords = extractLocalKeywords(extractedText);
    let keyFindings = [];
    let aiAnalyzed = false;
    let aiError = '';
    let finalText = extractedText;
    let analyzedChars = 0;

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();

    if (!apiKey) {
        aiError = 'GEMINI_API_KEY is empty in server .env file';
    } else {
        try {
            const { GoogleGenAI } = require('@google/genai');
            const ai = new GoogleGenAI({ apiKey });

            const instruction=`You are a strict factual document analysis engine. Write ALL output fields strictly in English. Rules: 1) Base every date, ID, name, and amount strictly on explicit text; never invent facts. 2) Preserve European DD.MM.YYYY dates accurately (11.09.2006 is 11 September 2006, NEVER November 09, 2006). 3) Ignore corrupted PDF font-glyph artifacts and do not repeat them. 4) Classify rail/flight tickets as category "General Document" and documentContext "travel_ticket". Return ONLY valid JSON: {"summary":"2-3 sentence English summary","category":"Legal / Contract | Financial Report | Academic / Research | Technical Documentation | General Document","keywords":["5-6 lowercase English tags"],"keyFindings":["3 specific factual takeaways in English"],"documentContext":"travel_ticket | flight_itinerary | resume_profile | financial_billing | legal_contract | technical_spec | academic_paper | general","contextualMetrics":[{"label":"short label","value":"key figure","unit":"optional unit","kind":"flight|finance|resume|metric"}],"ocrText":"transcribe visible text if image without extracted text, else empty string"}`;

            let contentsPayload;
            let pendingAnalyzedChars = 0;
            const isImageInput = Boolean(mimeType && mimeType.startsWith('image/'));

            if (isImageInput) {
                const absImagePath = path.resolve(filePath);
                if (!fs.existsSync(absImagePath)) {
                    aiError = 'Original image file is no longer available on disk for OCR analysis';
                } else {
                    const imgBase64 = fs.readFileSync(absImagePath).toString('base64');
                    contentsPayload = [
                        instruction,
                        {
                            inlineData: {
                                data: imgBase64,
                                mimeType: mimeType
                            }
                        }
                    ];
                }
            } else if (extractedText && extractedText.length > 10) {
                const chunks = buildOverlappingChunks(extractedText, AI_CONTEXT_CHAR_LIMIT, 500, 3);
                if (chunks.length <= 1) {
                    const aiSlice = extractedText.slice(0, AI_CONTEXT_CHAR_LIMIT);
                    pendingAnalyzedChars = aiSlice.length;
                    contentsPayload = `${instruction}\n\nFilename: ${originalName}\nDocument content:\n${aiSlice}`;
                } else {
                    const chunkSummaries = [];
                    const chunkFindings = [];
                    const chunkKeywords = [];
                    let maxEnd = 0;
                    for (const ch of chunks) {
                        try {
                            const chunkPrompt = `Analyze part ${ch.index}/${chunks.length} of document "${originalName}". Return ONLY valid JSON: {"summary":"1-2 concise sentences in English","category":"Legal / Contract | Financial Report | Academic / Research | Technical Documentation | General Document","keywords":["up to 4 lowercase English tags"],"keyFindings":["2 concrete factual takeaways in English"]}\n\nPart content:\n${ch.content}`;
                            const rawChunk = await requestGeminiAnalysis(ai, apiKey, chunkPrompt);
                            const cleanChunk = rawChunk.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
                            const parsedChunk = JSON.parse(cleanChunk);
                            if (parsedChunk.summary) chunkSummaries.push(parsedChunk.summary.trim());
                            if (Array.isArray(parsedChunk.keyFindings)) {
                                for (const f of parsedChunk.keyFindings) {
                                    if (f && !chunkFindings.includes(String(f).trim())) chunkFindings.push(String(f).trim());
                                }
                            }
                            if (Array.isArray(parsedChunk.keywords)) {
                                for (const kw of parsedChunk.keywords) {
                                    const norm = String(kw).toLowerCase().trim();
                                    if (norm && !chunkKeywords.includes(norm)) chunkKeywords.push(norm);
                                }
                            }
                            if (parsedChunk.category) category = parsedChunk.category;
                            if (ch.end > maxEnd) maxEnd = ch.end;
                        } catch (chunkErr) {
                            console.warn(`Chunk ${ch.index}/${chunks.length} analysis skipped:`, chunkErr.message);
                        }
                    }
                    const reducePrompt = `${instruction}\n\nFilename: ${originalName}\nSynthesize from multi-part summaries:\n${chunkSummaries.join(" ")}\nKey points:\n${chunkFindings.join(" ; ")}`;
                    contentsPayload = reducePrompt;
                    pendingAnalyzedChars = maxEnd;
                    if (chunkSummaries.length > 0) summary = chunkSummaries.join(" ").slice(0, 900);
                    if (chunkFindings.length > 0) keyFindings = chunkFindings.slice(0, 6);
                    if (chunkKeywords.length > 0) keywords = chunkKeywords.slice(0, 6);
                }
            } else {
                aiError = 'No readable text extracted from file to send to AI';
            }

            if (contentsPayload) {
                const rawResponseText = await requestGeminiAnalysis(ai, apiKey, contentsPayload);
                const cleanJson = rawResponseText
                    .replace(/^```json\s*/i, '')
                    .replace(/^```\s*/i, '')
                    .replace(/```\s*$/i, '')
                    .trim();
                const parsed = JSON.parse(cleanJson);
                if (parsed.summary) summary = parsed.summary;
                if (parsed.category) category = parsed.category;
                if (parsed.documentContext) documentContext = String(parsed.documentContext).trim();
                contextualMetrics = inferContextualMetrics(finalText || extractedText, category, parsed.contextualMetrics);
                if (Array.isArray(parsed.keywords) && parsed.keywords.length > 0) {
                    keywords = parsed.keywords.slice(0, 6).map((k) => String(k).toLowerCase());
                }
                if (Array.isArray(parsed.keyFindings) && parsed.keyFindings.length > 0) {
                    keyFindings = parsed.keyFindings.slice(0, 5);
                }
                if (!finalText && parsed.ocrText) {
                    finalText = normalizeExtractedText(parsed.ocrText);
                }
                aiAnalyzed = true;
                aiError = '';
                analyzedChars = isImageInput ? (finalText ? finalText.length : 0) : pendingAnalyzedChars;
            }
        } catch (aiErr) {
            aiError = friendlyAnalysisError(aiErr);
            console.error('Gemini API error:', aiError);
        }
    }

    const totalChars = finalText ? finalText.length : 0;
    const anomalies = detectDocumentAnomalies({
        mimeType,
        extractedText: finalText,
        totalChars,
        analyzedChars,
        aiAnalyzed
    });

    const extractedEntities = extractDocumentEntities(finalText);
    const structureUnits = buildStructureUnits(finalText);
    if (contextualMetrics.length === 0) {
        contextualMetrics = inferContextualMetrics(finalText, category, []);
    }

    return {
        documentContext,
        contextualMetrics,
        summary,
        keyFindings,
        extractedEntities,
        structureUnits,
        keywords,
        wordCount: finalText ? finalText.split(/\s+/).filter(Boolean).length : wordCount,
        totalChars,
        analyzedChars,
        anomalies,
        category,
        aiAnalyzed,
        aiError,
        extractedText: finalText
    };
};

const singleFileUpload = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded or unsupported file format' });
        }
        const fileBuffer = fs.readFileSync(req.file.path);
        const fileHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
        const existingFile = await SingleFile.findOne({ fileHash });
        if (existingFile) {
            if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
            return res.status(200).send(existingFile);
        }
        const decodedName = decodeFilename(req.file.originalname);
        const rawText = await extractDocumentContent(req.file.path, req.file.mimetype, decodedName);
        const analysis = await analyzeDocument(req.file.path, req.file.mimetype, rawText, decodedName);

        const file = new SingleFile({
            fileName: decodedName,
            filePath: req.file.path,
            fileType: req.file.mimetype,
            fileSize: fileSizeFormatter(req.file.size, 2),
            fileHash,
            extractedText: (analysis.extractedText || '').slice(0, 15000),
            documentContext: analysis.documentContext || 'general',
            contextualMetrics: analysis.contextualMetrics || [],
            summary: analysis.summary,
            keyFindings: analysis.keyFindings,
            keywords: analysis.keywords,
            wordCount: analysis.wordCount,
            totalChars: analysis.totalChars,
            analyzedChars: analysis.analyzedChars,
            anomalies: analysis.anomalies,
            extractedEntities: analysis.extractedEntities || [],
            structureUnits: analysis.structureUnits || [],
            category: analysis.category,
            aiAnalyzed: analysis.aiAnalyzed,
            aiError: analysis.aiError
        });
        await file.save();
        res.status(201).send(file);
    } catch (error) {
        if (req.file && req.file.path && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
        res.status(400).json({ error: error.message });
    }
};

const reanalyzeSingleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const file = await SingleFile.findById(req.params.id);
        if (!file) {
            return res.status(404).json({ error: 'Document not found' });
        }
        let rawText = file.filePath
            ? await extractDocumentContent(file.filePath, file.fileType, file.fileName)
            : '';
        if (!rawText || rawText.length < 15) {
            rawText = file.extractedText || '';
        }
        const analysis = await analyzeDocument(file.filePath, file.fileType, rawText, file.fileName);

        file.extractedText = (analysis.extractedText || '').slice(0, 15000);
        file.documentContext = analysis.documentContext || 'general';
        file.contextualMetrics = analysis.contextualMetrics || [];
        file.summary = analysis.summary;
        file.keyFindings = analysis.keyFindings;
        file.keywords = analysis.keywords;
        file.wordCount = analysis.wordCount;
        file.totalChars = analysis.totalChars;
        file.analyzedChars = analysis.analyzedChars;
        file.anomalies = analysis.anomalies;
        file.extractedEntities = analysis.extractedEntities || [];
        file.structureUnits = analysis.structureUnits || [];
        file.category = analysis.category;
        file.aiAnalyzed = analysis.aiAnalyzed;
        file.aiError = analysis.aiError;

        await file.save();
        res.status(200).send(file);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const multipleFileUpload = async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ error: 'No files selected' });
        }
        const BATCH_CONCURRENCY = 2;
        const results = new Array(req.files.length);
        let cursor = 0;

        const worker = async () => {
            while (cursor < req.files.length) {
                const idx = cursor++;
                const element = req.files[idx];
                const decodedName = decodeFilename(element.originalname);
                const rawText = await extractDocumentContent(element.path, element.mimetype, decodedName);
                const analysis = await analyzeDocument(element.path, element.mimetype, rawText, decodedName);
                results[idx] = {
                    combined: `${decodedName}: ${analysis.summary}`,
                    entry: {
                        fileName: decodedName,
                        filePath: element.path,
                        fileType: element.mimetype,
                        fileSize: fileSizeFormatter(element.size, 2),
                        extractedText: (analysis.extractedText || '').slice(0, 8000),
                        documentContext: analysis.documentContext || 'general',
                        contextualMetrics: analysis.contextualMetrics || [],
                        summary: analysis.summary,
                        keyFindings: analysis.keyFindings,
                        keywords: analysis.keywords,
                        wordCount: analysis.wordCount,
                        totalChars: analysis.totalChars,
                        analyzedChars: analysis.analyzedChars,
                        anomalies: analysis.anomalies,
                        extractedEntities: analysis.extractedEntities || [],
                        structureUnits: analysis.structureUnits || [],
                        category: analysis.category,
                        aiAnalyzed: analysis.aiAnalyzed,
                        aiError: analysis.aiError
                    }
                };
            }
        };

        await Promise.all(
            Array.from({ length: Math.min(BATCH_CONCURRENCY, req.files.length) }, () => worker())
        );

        const filesArray = results.map((r) => r.entry);
        const combinedTexts = results.map((r) => r.combined);

        const multipleFiles = new MultipleFile({
            title: req.body.title || 'Document Batch',
            files: filesArray,
            batchSummary: combinedTexts.join(' | ').slice(0, 600)
        });
        await multipleFiles.save();
        res.status(201).send(multipleFiles);
    } catch (error) {
        for (const item of req.files || []) {
            if (!item.path) continue;
            try {
                if (fs.existsSync(item.path)) fs.unlinkSync(item.path);
            } catch (unlinkErr) {
                console.warn('Failed to clean up uploaded file:', unlinkErr.message);
            }
        }
        res.status(400).json({ error: error.message });
    }
};

const getallSingleFiles = async (req, res) => {
    try {
        const filter = {};
        const q = (req.query.q || '').trim();
        const category = (req.query.category || '').trim();
        if (category && category !== 'All') {
            filter.category = category;
        }
        if (q) {
            const safe = Array.from(q).map((ch) => (/[a-zA-Z0-9а-яА-ЯёЁ _-]/.test(ch) ? ch : '\\' + ch)).join('');
            const regex = new RegExp(safe, 'i');
            filter.$or = [{ fileName: regex }, { summary: regex }, { keywords: regex }, { extractedText: regex }];
        }

        const sortMap = {
            newest: { createdAt: -1 },
            oldest: { createdAt: 1 },
            words: { wordCount: -1, createdAt: -1 },
            name: { fileName: 1 }
        };
        const sortSpec = sortMap[req.query.sort] || sortMap.newest;

        let query = SingleFile.find(filter).sort(sortSpec);
        if (req.query.compact === 'true') {
            query = query.select('-extractedText');
        }
        const files=await query;res.status(200).send(files.map(d=>{const o=d.toObject?d.toObject():d;if(o.fileName)o.fileName=repairMojibake(o.fileName);return o;}));
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const getallMultipleFiles = async (req, res) => {
    try {
        const files = await MultipleFile.find().sort({ createdAt: -1 });
        res.status(200).send(files);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const deleteSingleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const file = await SingleFile.findById(req.params.id);
        if (!file) {
            return res.status(404).json({ error: 'Document not found' });
        }
        if(file.filePath){try{const a=path.resolve(file.filePath);if(fs.existsSync(a))fs.unlinkSync(a);}catch(e){console.warn(e.message);}}
        await SingleFile.findByIdAndDelete(req.params.id);
        res.status(200).send({ message: 'Document deleted successfully', id: req.params.id });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const deleteMultipleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid batch ID' });
        }
        const batch = await MultipleFile.findById(req.params.id);
        if (!batch) {
            return res.status(404).json({ error: 'Batch not found' });
        }
        for (const item of batch.files || []) {
            if (item.filePath) {
                try {
                    const abs = path.resolve(item.filePath);
                    if (fs.existsSync(abs)) fs.unlinkSync(abs);
                } catch (unlinkErr) {
                    console.warn('Failed to remove batch file:', unlinkErr.message);
                }
            }
        }
        await MultipleFile.findByIdAndDelete(req.params.id);
        res.status(200).json({ message: 'Batch deleted successfully', id: req.params.id });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const getSingleFileById = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const file = await SingleFile.findById(req.params.id);
        if (!file) {
            return res.status(404).json({ error: 'Document not found' });
        }
        res.status(200).json(file);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const exportSingleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const file = await SingleFile.findById(req.params.id);
        if (!file) {
            return res.status(404).json({ error: 'Document not found' });
        }

        const docData = file.toObject ? file.toObject() : { ...file };
        if (docData.filePath && !(docData.fileType || '').startsWith('image/')) {
            const fullDiskText = await extractDocumentContent(
                docData.filePath,
                docData.fileType,
                docData.fileName
            );
            if (fullDiskText && fullDiskText.trim()) {
                docData.extractedText = fullDiskText;
            }
        }

        const format = req.query.format || 'docx';
        const mode = req.query.mode || 'report';
        const { buffer, contentType, filename } = await buildSingleExport(docData, format, mode);

        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', buildContentDisposition(filename));
        res.setHeader('Content-Length', buffer.length);
        return res.status(200).send(buffer);
    } catch (error) {
        const status = error.statusCode || 400;
        return res.status(status).json({ error: error.message });
    }
};

const exportMultipleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid batch ID' });
        }
        const batch = await MultipleFile.findById(req.params.id);
        if (!batch) {
            return res.status(404).json({ error: 'Batch not found' });
        }

        const format = req.query.format || 'xlsx';
        const { buffer, contentType, filename } = await buildBatchExport(batch, format);

        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', buildContentDisposition(filename));
        res.setHeader('Content-Length', buffer.length);
        return res.status(200).send(buffer);
    } catch (error) {
        const status = error.statusCode || 400;
        return res.status(status).json({ error: error.message });
    }
};

const getStats = async (req, res) => {
    try {
        const [totalDocuments, totalBatches, aiAnalyzedCount, categoryBreakdown, wordAgg] = await Promise.all([
            SingleFile.countDocuments(),
            MultipleFile.countDocuments(),
            SingleFile.countDocuments({ aiAnalyzed: true }),
            SingleFile.aggregate([
                { $group: { _id: '$category', count: { $sum: 1 } } },
                { $sort: { count: -1 } }
            ]),
            SingleFile.aggregate([
                { $group: { _id: null, totalWords: { $sum: '$wordCount' } } }
            ])
        ]);
        res.status(200).json({
            totalDocuments,
            totalBatches,
            aiAnalyzedCount,
            localFallbackCount: totalDocuments - aiAnalyzedCount,
            totalWords: wordAgg[0] ? wordAgg[0].totalWords : 0,
            categories: categoryBreakdown.map((c) => ({ category: c._id || 'General Document', count: c.count }))
        });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const clearAllDocuments = async (req, res) => {
    if (process.env.DISABLE_CLEAR_ALL === 'true') {
        return res.status(403).json({ error: 'Workspace reset is disabled in this environment.' });
    }
    try {
        await SingleFile.deleteMany({});
        await MultipleFile.deleteMany({});
        const uploadsDir = path.resolve(__dirname, '..', 'uploads');
        if (fs.existsSync(uploadsDir)) {
            for (const entry of fs.readdirSync(uploadsDir)) {
                if (entry === '.gitkeep') continue;
                try {
                    fs.rmSync(path.join(uploadsDir, entry), { recursive: true, force: true });
                } catch (rmErr) {
                    console.warn('Failed to remove upload entry:', rmErr.message);
                }
            }
        }
        res.status(200).json({ message: 'Cleared' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getDocumentAnalytics = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const doc = await SingleFile.findById(req.params.id);
        if (!doc) {
            return res.status(404).json({ error: 'Document not found' });
        }
        res.json({ id: doc._id, fileName: doc.fileName, ...analyzeReadability(doc.extractedText) });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const redactDocumentById = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const doc = await SingleFile.findById(req.params.id);
        if (!doc) {
            return res.status(404).json({ error: 'Document not found' });
        }
        res.json({ id: doc._id, fileName: doc.fileName, redactedText: redactSensitiveText(doc.extractedText) });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getHealthDetails = async (req, res) => {
    const dbStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
    const database = dbStates[mongoose.connection.readyState] || 'unknown';
    try {
        const [singleCount, batchCount] = await Promise.all([
            SingleFile.countDocuments(),
            MultipleFile.countDocuments()
        ]);
        res.json({
            status: 'ok',
            database,
            aiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
            uptimeSeconds: Math.round(process.uptime()),
            nodeVersion: process.version,
            singleCount,
            batchCount
        });
    } catch (error) {
        res.status(503).json({
            status: 'degraded',
            database,
            uptimeSeconds: Math.round(process.uptime()),
            error: error.message
        });
    }
};
module.exports = { getHealthDetails, redactDocumentById, getDocumentAnalytics, clearAllDocuments,
    singleFileUpload,
    reanalyzeSingleFile,
    multipleFileUpload,
    getallSingleFiles,
    getallMultipleFiles,
    deleteSingleFile,
    deleteMultipleFile,
    getSingleFileById,
    exportSingleFile,
    exportMultipleFile,
    compareDocuments,
    getStats
};
