const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');

const DOCX_MIME =
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const decodeFilename = (name) => {
    if (!name) return 'document';
    return /[^\u0000-\u00ff]/.test(name)
        ? name
        : Buffer.from(name, 'latin1').toString('utf8');
};

const repairMojibake = (value) => {
    if (!value) return '';
    const str = String(value);
    if (/[ÐÑ][\u0080-\u00bf]/.test(str)) {
        try {
            const fixed = Buffer.from(str, 'latin1').toString('utf8');
            if (!fixed.includes('\uFFFD')) return fixed;
        } catch (_) {
            return str;
        }
    }
    return str;
};

const fileSizeFormatter = (bytes, decimal = 2) => {
    if (!bytes) return '0 Bytes';
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const index = Math.min(
        sizes.length - 1,
        Math.floor(Math.log(bytes) / Math.log(1000))
    );
    const scaled = parseFloat((bytes / Math.pow(1000, index)).toFixed(decimal));
    return `${scaled} ${sizes[index]}`;
};

const normalizeExtractedText = (raw) => {
    if (!raw) return '';
    return String(raw)
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/g, '')
        .replace(/[Ġġ]+/g, ' ')
        .replace(/(?:^|\s)[ħĪĩĬĭĮįİıĲĳĴĵĶķĸĹĺĻļĽľĿŀŁłì]+(?=\s|$)/g, ' ')
        .replace(/(?:\*\s*){3,}/g, ' ')
        .replace(/[^\S\n]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
};

const formatJsonText = (raw) => {
    try {
        return JSON.stringify(JSON.parse(raw), null, 2);
    } catch (_) {
        return raw;
    }
};

/**
 * Extracts raw original text and normalized text separately so encoding warnings
 * (\uFFFD) are captured BEFORE normalization removes replacement characters.
 */
const extractDocumentLayers = async (filePath, mimeType = '', originalName = '') => {
    let originalText = '';
    const lowerName = String(originalName || '').toLowerCase();
    const safeMime = String(mimeType || '');

    try {
        const absolutePath = path.resolve(filePath);
        if (!fs.existsSync(absolutePath)) {
            return {
                originalText: '',
                normalizedText: '',
                hadReplacementChars: false,
                artifactsRemoved: false,
            };
        }

        if (safeMime === 'application/pdf' || lowerName.endsWith('.pdf')) {
            const dataBuffer = fs.readFileSync(absolutePath);
            if (typeof pdfParse === 'function') {
                const parsed = await pdfParse(dataBuffer);
                originalText = parsed.text || '';
            } else if (pdfParse && pdfParse.PDFParse) {
                const parser = new pdfParse.PDFParse({ data: dataBuffer });
                const parsed = await parser.getText();
                originalText = parsed.text || '';
            }
        } else if (safeMime === DOCX_MIME || lowerName.endsWith('.docx')) {
            const result = await mammoth.extractRawText({ path: absolutePath });
            originalText = result.value || '';
        } else if (safeMime === 'application/json' || lowerName.endsWith('.json')) {
            const rawJson = fs.readFileSync(absolutePath, 'utf8');
            originalText = formatJsonText(rawJson);
        } else if (
            safeMime.startsWith('text/') ||
            lowerName.endsWith('.txt') ||
            lowerName.endsWith('.md') ||
            lowerName.endsWith('.csv')
        ) {
            originalText = fs.readFileSync(absolutePath, 'utf8');
        } else if (safeMime.startsWith('image/')) {
            originalText = '';
        }
    } catch (err) {
        console.error('Extraction error:', err.message);
    }

    const hadReplacementChars = String(originalText || '').includes('\uFFFD');
    const normalizedText = normalizeExtractedText(originalText);
    const artifactsRemoved =
        originalText.length > 0 && originalText !== normalizedText;

    return {
        originalText,
        normalizedText,
        hadReplacementChars,
        artifactsRemoved,
    };
};

const extractDocumentContent = async (filePath, mimeType, originalName) => {
    const { normalizedText } = await extractDocumentLayers(
        filePath,
        mimeType,
        originalName
    );
    return normalizedText;
};

module.exports = {
    DOCX_MIME,
    decodeFilename,
    repairMojibake,
    fileSizeFormatter,
    normalizeExtractedText,
    extractDocumentLayers,
    extractDocumentContent,
};
