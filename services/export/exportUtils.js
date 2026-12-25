const fs = require('fs');
const path = require('path');

const SINGLE_FORMATS = new Set(['docx', 'pdf', 'xlsx']);
const BATCH_FORMATS = new Set(['xlsx', 'docx', 'pdf']);
const EXPORT_MODES = new Set(['document', 'report']);

const MIME_TYPES = {
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pdf: 'application/pdf',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const REGULAR_FONT_PATHS = [
    '/System/Library/Fonts/Supplemental/Arial.ttf',
    '/Library/Fonts/Arial Unicode.ttf',
    '/System/Library/Fonts/Supplemental/Times New Roman.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
];

const BOLD_FONT_PATHS = [
    '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
    '/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
];

const BUNDLED_FONT_DIR = path.join(__dirname, 'fonts');
const EMOJI_FONT_PATHS = Array.from({ length: 11 }, (_, index) =>
    path.join(BUNDLED_FONT_DIR, `NotoEmoji-${index}.woff2`)
);

const resolveUnicodeFonts = () => {
    const regular = [
        path.join(BUNDLED_FONT_DIR, 'DejaVuSans.ttf'),
        ...REGULAR_FONT_PATHS,
    ].find((fontPath) => fs.existsSync(fontPath)) || null;
    const bold = [
        path.join(BUNDLED_FONT_DIR, 'DejaVuSans-Bold.ttf'),
        ...BOLD_FONT_PATHS,
    ].find((fontPath) => fs.existsSync(fontPath)) || regular;
    const emoji = EMOJI_FONT_PATHS.filter((fontPath) => fs.existsSync(fontPath));
    return { regular, bold, emoji };
};

const stripExtension = (fileName) => {
    if (!fileName) return 'document';
    return fileName.replace(/\.[^/.]+$/, '') || 'document';
};

const formatDateLabel = (value) => {
    if (!value) return 'N/A';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'N/A';
    return `${date.toISOString().replace('T', ' ').slice(0, 16)} UTC`;
};

const splitParagraphs = (text) => {
    const content = String(text ?? '');
    if (!content) return [];

    // Keep every character (including blank lines and trailing whitespace) while
    // staying below Excel's 32,767-character cell limit. Other exporters can
    // consume these same blocks without introducing format-specific truncation.
    const maxCellChars = 30_000;
    const blocks = [];
    let offset = 0;
    while (offset < content.length) {
        let end = Math.min(content.length, offset + maxCellChars);
        if (end < content.length) {
            const lastLineBreak = content.lastIndexOf('\n', end - 1);
            if (lastLineBreak >= offset) {
                end = lastLineBreak + 1;
            } else if (/[\uD800-\uDBFF]/.test(content[end - 1])) {
                end -= 1;
            }
        }
        blocks.push(content.slice(offset, end));
        offset = end;
    }
    return blocks;
};

const getContentLayerMetrics = (doc = {}) => {
    const layers = doc.contentLayers || {};
    const aiMeta = doc.aiAnalysisMeta || {};
    const originalText = String(doc.originalText ?? '');
    const normalizedText = String(doc.normalizedText ?? doc.extractedText ?? '');
    const originalChars = originalText.length || Number(layers.originalChars) || 0;
    const normalizedChars = normalizedText.length || Number(layers.normalizedChars) || 0;
    const totalChars = Number(doc.totalChars) || normalizedChars;
    const rawAnalyzedChars = Number.isFinite(Number(doc.analyzedChars))
        ? Number(doc.analyzedChars)
        : Number(layers.aiAnalyzedChars) || 0;
    const analyzedLimit = normalizedChars || totalChars;
    const analyzedChars = Math.max(0, Math.min(analyzedLimit, rawAnalyzedChars));
    const suppliedCoverage = Number.isFinite(Number(aiMeta.coveragePct))
        ? Number(aiMeta.coveragePct)
        : Number(doc.coveragePct);
    const coveragePct = Number.isFinite(suppliedCoverage)
        ? Math.max(0, Math.min(100, suppliedCoverage))
        : totalChars > 0
            ? Math.floor((Math.min(totalChars, analyzedChars) / totalChars) * 100)
            : 0;

    return { originalChars, normalizedChars, analyzedChars, coveragePct };
};

const formatContentLayerSummary = (doc) => {
    const metrics = getContentLayerMetrics(doc);
    const coverage = metrics.normalizedChars > 0
        ? `${metrics.coveragePct}% coverage`
        : 'coverage unavailable';
    return [
        `Original extracted: ${metrics.originalChars.toLocaleString('en-US')} chars`,
        `Normalized: ${metrics.normalizedChars.toLocaleString('en-US')} chars`,
        `AI analyzed: ${metrics.analyzedChars.toLocaleString('en-US')} chars (${coverage})`,
    ].join('; ');
};

const buildContentDisposition = (filename) => {
    const asciiFallback = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
    const encoded = encodeURIComponent(filename);
    return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
};

const parseImageDimensions = (buffer, ext) => {
    try {
        if (ext === 'png' && buffer.length >= 24 && buffer.toString('ascii', 1, 4) === 'PNG') {
            const width = buffer.readUInt32BE(16);
            const height = buffer.readUInt32BE(20);
            if (width > 0 && height > 0) return { width, height };
        }
        const isJpeg =
            (ext === 'jpg' || ext === 'jpeg') &&
            buffer.length >= 4 &&
            buffer[0] === 0xff &&
            buffer[1] === 0xd8;
        if (isJpeg) {
            let offset = 2;
            while (offset + 9 < buffer.length) {
                if (buffer[offset] !== 0xff) {
                    offset += 1;
                    continue;
                }
                const marker = buffer[offset + 1];
                if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
                    const height = buffer.readUInt16BE(offset + 5);
                    const width = buffer.readUInt16BE(offset + 7);
                    if (width > 0 && height > 0) return { width, height };
                    break;
                }
                const segmentLength = buffer.readUInt16BE(offset + 2);
                if (segmentLength < 2) break;
                offset += 2 + segmentLength;
            }
        }
    } catch (ignored) {
        /* fall back to default dimensions */
    }
    return { width: 480, height: 340 };
};

const resolveEmbeddableImage = (doc) => {
    if (!doc || !doc.filePath) return null;
    const mime = String(doc.fileType || '').toLowerCase();
    const name = String(doc.fileName || '').toLowerCase();
    let ext = null;
    if (mime === 'image/png' || name.endsWith('.png')) {
        ext = 'png';
    } else if (
        mime === 'image/jpeg' ||
        mime === 'image/jpg' ||
        name.endsWith('.jpg') ||
        name.endsWith('.jpeg')
    ) {
        ext = 'jpg';
    }
    if (!ext) return null;

    const absPath = path.resolve(doc.filePath);
    if (!fs.existsSync(absPath)) return null;

    const buffer = fs.readFileSync(absPath);
    const rawDims = parseImageDimensions(buffer, ext);
    const maxWidth = 480;
    const maxHeight = 620;
    const scale = Math.min(maxWidth / rawDims.width, maxHeight / rawDims.height, 1);

    return {
        absPath,
        buffer,
        ext,
        width: Math.max(40, Math.round(rawDims.width * scale)),
        height: Math.max(40, Math.round(rawDims.height * scale)),
    };
};

module.exports = {
    SINGLE_FORMATS,
    BATCH_FORMATS,
    EXPORT_MODES,
    MIME_TYPES,
    resolveUnicodeFonts,
    stripExtension,
    formatDateLabel,
    splitParagraphs,
    getContentLayerMetrics,
    formatContentLayerSummary,
    buildContentDisposition,
    parseImageDimensions,
    resolveEmbeddableImage,
};
