const {
    hasUnicodeKeyword,
    normalizeDocumentContext,
} = require('../helpers/documentContext');

const AI_CONTEXT_CHAR_LIMIT = 8000;
const DEFAULT_CHUNK_OVERLAP = 500;
const DEFAULT_MAX_CHUNKS = Math.max(1, Number(process.env.AI_MAX_CHUNKS) || 5);

const STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'from', 'your', 'have', 'are',
    'was', 'were', 'will', 'would', 'into', 'about', 'there', 'their', 'been',
    'which', 'when', 'where', 'also', 'more', 'than', 'some', 'such', 'only',
    'not', 'but', 'can', 'has', 'had', 'its', 'our', 'out', 'all', 'any', 'one',
    'two', 'per', 'via', 'как', 'что', 'это', 'для', 'или', 'при', 'все', 'его',
    'она', 'они', 'был', 'была', 'были', 'быть', 'под', 'над', 'без', 'про',
]);

const TRAVEL_KEYWORDS = [
    'ticket', 'saver day pass', 'sbb', 'train', 'rail', 'railway',
    'ga travelcard', 'boarding pass', 'passenger', 'билет', 'поезд',
    'жд', 'маршрут',
];

const FLIGHT_KEYWORDS = [
    'flight', 'airline', 'airport', 'departure', 'arrival', 'terminal',
    'gate', 'layover', 'aircraft', 'авиабилет', 'рейс', 'вылет', 'прилет',
    'прилёт', 'аэропорт', 'перелет', 'перелёт',
];

const RESUME_KEYWORDS = [
    'resume', 'curriculum vitae', 'cv', 'experience', 'education', 'skills',
    'work history', 'employment', 'резюме', 'опыт работы', 'навыки',
    'образование', 'помощник руководителя',
];

const FINANCIAL_KEYWORDS = [
    'invoice', 'payment', 'budget', 'vat', 'tax', 'total', 'amount',
    'balance', 'счет', 'счёт', 'оплата', 'бюджет', 'ндс', 'сумма', 'баланс',
];

const LEGAL_KEYWORDS = [
    'contract', 'agreement', 'clause', 'terms', 'tariff', 'liability',
    'refund', 'legal', 'договор', 'соглашение', 'условия', 'тариф', 'возврат',
];

const TECHNICAL_KEYWORDS = [
    'api', 'server', 'database', 'architecture', 'endpoint', 'schema',
    'deploy', 'kubernetes', 'react', 'node', 'сервер', 'база данных',
];

const ACADEMIC_KEYWORDS = [
    'research', 'university', 'algorithm', 'experiment', 'methodology',
    'abstract', 'lecture', 'laboratory', 'исследование', 'университет',
    'алгоритм', 'лекция',
];

const countOverlappingChunks = (
    text,
    chunkSize = AI_CONTEXT_CHAR_LIMIT,
    overlap = DEFAULT_CHUNK_OVERLAP
) => {
    const clean = String(text || '');
    if (!clean) return 0;

    const size = Math.max(500, Number(chunkSize) || AI_CONTEXT_CHAR_LIMIT);
    const ov = Math.max(0, Math.min(Math.floor(size / 4), Number(overlap) || 0));

    if (clean.length <= size) return 1;

    const step = Math.max(1, size - ov);
    return Math.ceil((clean.length - size) / step) + 1;
};

const buildOverlappingChunks = (
    text,
    chunkSize = AI_CONTEXT_CHAR_LIMIT,
    overlap = DEFAULT_CHUNK_OVERLAP,
    maxChunks = DEFAULT_MAX_CHUNKS
) => {
    const clean = String(text || '');
    if (!clean) return [];
    const size = Math.max(500, Number(chunkSize) || AI_CONTEXT_CHAR_LIMIT);
    const ov = Math.max(0, Math.min(Math.floor(size / 4), Number(overlap) || 0));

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
            content: clean.slice(start, end),
        });
        if (end >= clean.length) break;
    }
    return chunks;
};

/**
 * Computes exact unique character coverage from succeeded chunk intervals so
 * overlapping regions are never double-counted and failed chunks count as 0.
 */
const computeMergedCharCoverage = (ranges, maxLen) => {
    const bound = Math.max(0, Number(maxLen) || 0);
    if (!Array.isArray(ranges) || ranges.length === 0 || bound === 0) return 0;

    const sorted = ranges
        .map((r) => ({
            start: Math.max(0, Math.min(bound, Number(r.start) || 0)),
            end: Math.max(0, Math.min(bound, Number(r.end) || 0)),
        }))
        .filter((r) => r.end > r.start)
        .sort((a, b) => a.start - b.start);

    if (sorted.length === 0) return 0;

    let total = 0;
    let curStart = sorted[0].start;
    let curEnd = sorted[0].end;

    for (let i = 1; i < sorted.length; i += 1) {
        if (sorted[i].start <= curEnd) {
            curEnd = Math.max(curEnd, sorted[i].end);
        } else {
            total += curEnd - curStart;
            curStart = sorted[i].start;
            curEnd = sorted[i].end;
        }
    }
    total += curEnd - curStart;
    return total;
};

const computeCoveragePct = (analyzedChars, totalChars) => {
    const total = Math.max(0, Number(totalChars) || 0);
    const analyzed = Math.max(0, Math.min(total, Number(analyzedChars) || 0));
    if (total === 0 || analyzed === 0) return 0;
    if (analyzed >= total) return 100;
    // Use floor so partial coverage (e.g. 99.6%) is never misrepresented as 100%.
    return Math.floor((analyzed / total) * 100);
};

const buildLocalSummary = (text, originalName = 'document') => {
    const clean = String(text || '').trim();
    if (!clean) {
        return `Uploaded file "${originalName}" has no readable plain text layer.`;
    }
    const sentences = clean
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 10);
    const picked = sentences.slice(0, 2).join(' ');
    if (picked) return picked.slice(0, 420);
    return clean.slice(0, 320);
};

const extractLocalKeywords = (text) => {
    const clean = String(text || '').toLowerCase();
    if (!clean) return [];
    const tokens = clean.match(/[\p{L}\p{N}]{3,}/gu) || [];
    const freq = new Map();
    for (const token of tokens) {
        if (STOP_WORDS.has(token) || /^\d+$/.test(token)) continue;
        freq.set(token, (freq.get(token) || 0) + 1);
    }
    return Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([word]) => word);
};

const inferCategory = (text, originalName = '') => {
    const combined = `${text || ''} ${originalName || ''}`;
    if (
        hasUnicodeKeyword(combined, TRAVEL_KEYWORDS) ||
        hasUnicodeKeyword(combined, FLIGHT_KEYWORDS)
    ) {
        return 'General Document';
    }
    if (hasUnicodeKeyword(combined, LEGAL_KEYWORDS)) {
        return 'Legal / Contract';
    }
    if (hasUnicodeKeyword(combined, FINANCIAL_KEYWORDS)) {
        return 'Financial Report';
    }
    if (hasUnicodeKeyword(combined, ACADEMIC_KEYWORDS)) {
        return 'Academic / Research';
    }
    if (
        hasUnicodeKeyword(combined, TECHNICAL_KEYWORDS) ||
        hasUnicodeKeyword(combined, RESUME_KEYWORDS)
    ) {
        return 'Technical Documentation';
    }
    return 'General Document';
};

const inferDocumentContext = (text, category = '') => {
    const sample = String(text || '');
    const combined = `${sample} ${String(category || '')}`;
    if (hasUnicodeKeyword(combined, FLIGHT_KEYWORDS)) {
        return 'flight_itinerary';
    }
    if (hasUnicodeKeyword(combined, TRAVEL_KEYWORDS)) {
        return 'travel_ticket';
    }
    if (hasUnicodeKeyword(combined, RESUME_KEYWORDS)) {
        return 'resume_profile';
    }
    if (
        hasUnicodeKeyword(combined, FINANCIAL_KEYWORDS) ||
        /(?:^|[^\p{L}])(?:CHF|USD|EUR|GBP|RUB|KZT|PLN)\s*\d/iu.test(sample)
    ) {
        return 'financial_billing';
    }
    if (hasUnicodeKeyword(combined, LEGAL_KEYWORDS)) {
        return 'legal_contract';
    }
    if (hasUnicodeKeyword(combined, TECHNICAL_KEYWORDS)) {
        return 'technical_spec';
    }
    if (hasUnicodeKeyword(combined, ACADEMIC_KEYWORDS)) {
        return 'academic_paper';
    }
    return 'general';
};

const inferContextualMetrics = (text, category = '', parsedMetrics = []) => {
    const srcText = String(text || '');
    const detectedContext = normalizeDocumentContext(
        inferDocumentContext(srcText, category)
    );

    if (Array.isArray(parsedMetrics) && parsedMetrics.length > 0) {
        const cleaned = parsedMetrics
            .filter(
                (m) =>
                    m &&
                    m.label &&
                    m.value !== undefined &&
                    m.value !== null &&
                    String(m.value).trim() !== ''
            )
            .filter(
                (m) => !/fraternity/i.test(`${m.label} ${m.value}`)
            )
            .slice(0, 4)
            .map((m) => ({
                label: String(m.label).trim().slice(0, 50),
                value: String(m.value).trim().slice(0, 50),
                unit: String(m.unit || '').trim().slice(0, 24),
                kind: String(m.kind || detectedContext || 'metric')
                    .trim()
                    .slice(0, 24),
            }));
        if (cleaned.length > 0) return cleaned;
    }

    if (!srcText) return [];

    const metrics = [];
    const fareMatch = srcText.match(
        /(?:^|[^\p{L}])((?:CHF|EUR|USD|GBP|KZT|RUB|PLN)\s*\d+(?:[.,]\d{2})?)/iu
    );
    const dateMatch = srcText.match(
        /\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/
    );
    const refMatch = srcText.match(
        /(?:ref(?:erence)?|booking|order|ticket)[^\w\d]{0,8}(?:id|no|num|#)?[^\w\d]{0,6}([A-Z0-9-]{5,18})/i
    );

    if (detectedContext === 'travel_ticket' || detectedContext === 'flight_itinerary') {
        if (fareMatch) {
            metrics.push({
                label: 'Ticket Fare',
                value: fareMatch[1].trim(),
                unit: 'currency',
                kind: 'flight',
            });
        }
        if (dateMatch) {
            metrics.push({
                label: 'Travel Date',
                value: dateMatch[1].trim(),
                unit: 'date',
                kind: 'flight',
            });
        }
        if (refMatch) {
            metrics.push({
                label: 'Reference ID',
                value: refMatch[1].trim(),
                unit: 'code',
                kind: 'flight',
            });
        }
        return metrics;
    }

    if (detectedContext === 'resume_profile') {
        const emailMatch = srcText.match(
            /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
        );
        const phoneMatch = srcText.match(/\+?\d[\d\s().-]{7,}\d/);
        if (emailMatch) {
            metrics.push({
                label: 'Email',
                value: emailMatch[0].trim(),
                unit: 'contact',
                kind: 'resume',
            });
        }
        if (phoneMatch) {
            metrics.push({
                label: 'Phone',
                value: phoneMatch[0].trim(),
                unit: 'contact',
                kind: 'resume',
            });
        }
        return metrics;
    }

    if (fareMatch) {
        metrics.push({
            label: detectedContext === 'financial_billing' ? 'Detected Amount' : 'Currency Amount',
            value: fareMatch[1].trim(),
            unit: 'currency',
            kind: 'finance',
        });
    }
    if (dateMatch && metrics.length < 3) {
        metrics.push({
            label: 'Key Date',
            value: dateMatch[1].trim(),
            unit: 'date',
            kind: detectedContext,
        });
    }

    return metrics;
};

const extractDocumentEntities = (text) => {
    if (!text) return [];
    const src = String(text);
    const matches = new Set();
    const dateMatches =
        src.match(/\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/g) || [];
    const moneyMatches =
        src.match(
            /(?:[$€£₽₸]\s?\d[\d\s,.]*|\b(?:CHF|USD|EUR|GBP|RUB|KZT|PLN)\s?\d[\d\s,.]*|\b\d[\d\s,.]*\s?(?:CHF|USD|EUR|GBP|RUB|KZT|PLN)\b)/gi
        ) || [];

    for (const item of [...dateMatches, ...moneyMatches]) {
        const cleaned = String(item).replace(/[,;:\s]+$/g, '').trim();
        if (cleaned.length >= 2 && cleaned.length <= 32) {
            matches.add(cleaned);
        }
        if (matches.size >= 8) break;
    }
    return Array.from(matches);
};

const buildStructureUnits = (text) => {
    if (!text || !String(text).trim()) return [];
    const paras = String(text)
        .replace(/\r\n/g, '\n')
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean);

    const units = [];
    const chunkSize = 1800;
    let currentLabel = 'Section 1';
    let sectionIdx = 1;
    let buf = '';

    const flush = () => {
        const clean = buf.trim();
        if (!clean) return;
        const words = clean.split(/\s+/).filter(Boolean).length;
        units.push({
            label: currentLabel,
            charCount: clean.length,
            wordCount: words,
            preview: clean.length > 140 ? `${clean.slice(0, 137)}...` : clean,
        });
        buf = '';
        sectionIdx += 1;
        currentLabel = `Section ${sectionIdx}`;
    };

    const headingRegex =
        /^(?:chapter|section|part|глава|раздел|статья|\d+\.)\s+.{1,60}$/i;

    for (const paragraph of paras) {
        if (headingRegex.test(paragraph) && buf.trim().length > 120) {
            flush();
            currentLabel = paragraph.slice(0, 64);
        }
        if (`${buf}\n\n${paragraph}`.length > chunkSize && buf.trim().length > 0) {
            flush();
        }
        buf += (buf ? '\n\n' : '') + paragraph;
    }
    if (buf.trim().length > 0) {
        flush();
    }
    return units.slice(0, 40);
};

const detectDocumentAnomalies = ({
    mimeType = '',
    extractedText = '',
    originalText = '',
    hadReplacementChars = false,
    totalChars = 0,
    analyzedChars = 0,
    aiAnalyzed = false,
    failedChunks = 0,
    skippedChunks = 0,
    unprocessedChars = 0,
}) => {
    const anomalies = [];
    const isImage = Boolean(mimeType && mimeType.startsWith('image/'));

    if ((!extractedText || extractedText.trim().length < 15) && !(isImage && aiAnalyzed)) {
        anomalies.push(
            'EMPTY_TEXT_LAYER: No readable plain text layer detected ' +
                '(scanned or image-only document).'
        );
    }

    if (hadReplacementChars || String(originalText || '').includes('\uFFFD')) {
        anomalies.push(
            'CORRUPTED_ENCODING: Replacement characters detected in original ' +
                'extracted text prior to normalization.'
        );
    }

    if (skippedChunks > 0) {
        anomalies.push(
            `AI_ANALYSIS_LIMIT_REACHED: ${skippedChunks} chunk(s) were not submitted; ` +
                `${unprocessedChars.toLocaleString('en-US')} trailing chars remain unanalyzed.`
        );
    }

    if (failedChunks > 0) {
        anomalies.push(
            `CHUNK_ANALYSIS_FAILED: ${failedChunks} AI chunk(s) failed; ` +
                'coverage excludes failed regions.'
        );
    }

    if (aiAnalyzed && totalChars > 0 && analyzedChars < totalChars) {
        const pct = computeCoveragePct(analyzedChars, totalChars);
        anomalies.push(
            `PARTIAL_AI_COVERAGE: AI analyzed ${analyzedChars.toLocaleString('en-US')} ` +
                `of ${totalChars.toLocaleString('en-US')} chars (${pct}%). ` +
                'Full normalized text is stored for export.'
        );
    }

    return anomalies;
};

const compareDocumentTexts = (baseText, targetText) => {
    const toLines = (raw) =>
        Array.from(
            new Set(
                String(raw || '')
                    .replace(/\r\n/g, '\n')
                    .split(/\n+/)
                    .map((line) => line.trim())
                    .filter((line) => line.length > 3)
            )
        );

    const aLines = toLines(baseText);
    const bLines = toLines(targetText);
    const aSet = new Set(aLines);
    const bSet = new Set(bLines);

    const addedAll = bLines.filter((line) => !aSet.has(line));
    const removedAll = aLines.filter((line) => !bSet.has(line));
    const unchangedCount = bLines.filter((line) => aSet.has(line)).length;
    const unionCount = new Set([...aSet, ...bSet]).size || 1;
    const similarityPct = Math.round((unchangedCount / unionCount) * 100);

    return {
        similarityPct,
        unchangedCount,
        addedCount: addedAll.length,
        removedCount: removedAll.length,
        added: addedAll.slice(0, 25),
        removed: removedAll.slice(0, 25),
        truncated: addedAll.length > 25 || removedAll.length > 25,
    };
};

module.exports = {
    AI_CONTEXT_CHAR_LIMIT,
    DEFAULT_CHUNK_OVERLAP,
    DEFAULT_MAX_CHUNKS,
    countOverlappingChunks,
    buildOverlappingChunks,
    computeMergedCharCoverage,
    computeCoveragePct,
    buildLocalSummary,
    extractLocalKeywords,
    inferCategory,
    inferDocumentContext,
    inferContextualMetrics,
    extractDocumentEntities,
    buildStructureUnits,
    detectDocumentAnomalies,
    compareDocumentTexts,
};
