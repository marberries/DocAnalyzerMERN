const {
    SINGLE_FORMATS,
    BATCH_FORMATS,
    EXPORT_MODES,
    MIME_TYPES,
    stripExtension,
    buildContentDisposition,
} = require('./export/exportUtils');
const { generateSingleDocx, generateBatchDocx } = require('./export/docxBuilder');
const { generateSinglePdf, generateBatchPdf } = require('./export/pdfBuilder');
const { generateSingleXlsx, generateBatchXlsx } = require('./export/xlsxBuilder');

const buildSingleExport = async (doc, rawFormat = 'docx', rawMode = 'report') => {
    const format = String(rawFormat || 'docx').toLowerCase().trim();
    const mode = String(rawMode || 'report').toLowerCase().trim();

    if (!SINGLE_FORMATS.has(format)) {
        const err = new Error(
            `Unsupported export format "${format}". Allowed: docx, pdf, xlsx.`
        );
        err.statusCode = 400;
        throw err;
    }
    if (!EXPORT_MODES.has(mode)) {
        const err = new Error(
            `Unsupported export mode "${mode}". Allowed: document, report.`
        );
        err.statusCode = 400;
        throw err;
    }

    let buffer;
    if (format === 'docx') {
        buffer = await generateSingleDocx(doc, mode);
    } else if (format === 'pdf') {
        buffer = await generateSinglePdf(doc, mode);
    } else {
        buffer = await generateSingleXlsx(doc, mode);
    }

    const baseName = stripExtension(doc.fileName);
    const suffix = mode === 'report' ? '-report' : '';
    const filename = `${baseName}${suffix}.${format}`;

    return {
        buffer,
        contentType: MIME_TYPES[format],
        filename,
    };
};

const buildBatchExport = async (batch, rawFormat = 'xlsx') => {
    const format = String(rawFormat || 'xlsx').toLowerCase().trim();
    if (!BATCH_FORMATS.has(format)) {
        const err = new Error(
            `Unsupported batch export format "${format}". Allowed: xlsx, docx, pdf.`
        );
        err.statusCode = 400;
        throw err;
    }

    let buffer;
    if (format === 'xlsx') {
        buffer = await generateBatchXlsx(batch);
    } else if (format === 'docx') {
        buffer = await generateBatchDocx(batch);
    } else {
        buffer = await generateBatchPdf(batch);
    }

    const baseName = stripExtension(batch.title || 'batch-collection');
    const filename = `${baseName}-batch.${format}`;

    return {
        buffer,
        contentType: MIME_TYPES[format],
        filename,
    };
};

module.exports = {
    buildSingleExport,
    buildBatchExport,
    buildContentDisposition,
};
