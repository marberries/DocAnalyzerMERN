const ExcelJS = require('exceljs');
const {
    formatDateLabel,
    splitParagraphs,
    getContentLayerMetrics,
    formatContentLayerSummary,
} = require('./exportUtils');

const createWorkbook = () => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'DocAnalyzer';
    workbook.created = new Date();
    return workbook;
};

const applyWrapAlignment = (sheet) => {
    sheet.eachRow((row) => {
        row.alignment = { vertical: 'top', wrapText: true };
    });
};

const generateSingleXlsx = async (doc, mode) => {
    const workbook = createWorkbook();
    const textBlocks = splitParagraphs(doc.extractedText);

    if (mode === 'report') {
        const overview = workbook.addWorksheet('Analysis Report');
        overview.columns = [
            { header: 'Field', key: 'field', width: 24 },
            { header: 'Value', key: 'value', width: 85 },
        ];
        overview.getRow(1).font = { bold: true };
        overview.addRows([
            { field: 'File Name', value: doc.fileName || 'Untitled' },
            { field: 'Category', value: doc.category || 'General Document' },
            { field: 'File Size', value: doc.fileSize || 'N/A' },
            { field: 'Word Count', value: doc.wordCount || 0 },
            {
                field: 'AI Analyzed',
                value: doc.aiAnalyzed ? 'Yes (Gemini AI)' : 'No (Local Parser)',
            },
            { field: 'Processed At', value: formatDateLabel(doc.createdAt) },
            { field: 'AI-generated Summary', value: doc.summary || '' },
            { field: 'Content Layers', value: formatContentLayerSummary(doc) },
            {
                field: 'AI-generated Key Takeaways',
                value: Array.isArray(doc.keyFindings) ? doc.keyFindings.join(' | ') : '',
            },
            {
                field: 'Keywords',
                value: Array.isArray(doc.keywords) ? doc.keywords.join(', ') : '',
            },
        ]);
        applyWrapAlignment(overview);
    }

    const textSheet = workbook.addWorksheet('Document Text');
    textSheet.columns = [
        { header: 'Paragraph #', key: 'line', width: 14 },
        { header: 'Normalized Text', key: 'content', width: 100 },
    ];
    textSheet.getRow(1).font = { bold: true };

    if (textBlocks.length === 0) {
        textSheet.addRow({ line: 1, content: 'No plain text content extracted from this file.' });
    } else {
        textBlocks.forEach((block, idx) => {
            textSheet.addRow({ line: idx + 1, content: block });
        });
    }
    applyWrapAlignment(textSheet);

    const raw = await workbook.xlsx.writeBuffer();
    return Buffer.from(raw);
};

const generateBatchXlsx = async (batch) => {
    const workbook = createWorkbook();
    const files = Array.isArray(batch.files) ? batch.files : [];

    const summarySheet = workbook.addWorksheet('Batch Summary');
    summarySheet.columns = [
        { header: 'Property', key: 'prop', width: 24 },
        { header: 'Value', key: 'val', width: 85 },
    ];
    summarySheet.getRow(1).font = { bold: true };
    summarySheet.addRows([
        { prop: 'Collection Title', val: batch.title || 'Document Batch' },
        { prop: 'Total Files', val: files.length },
        { prop: 'Created At', val: formatDateLabel(batch.createdAt) },
        { prop: 'Combined Summary', val: batch.batchSummary || '' },
    ]);
    applyWrapAlignment(summarySheet);

    const docsSheet = workbook.addWorksheet('Documents');
    docsSheet.columns = [
        { header: '#', key: 'idx', width: 6 },
        { header: 'File Name', key: 'fileName', width: 32 },
        { header: 'Category', key: 'category', width: 22 },
        { header: 'Words', key: 'wordCount', width: 12 },
        { header: 'File Size', key: 'fileSize', width: 14 },
        { header: 'AI Analyzed', key: 'aiAnalyzed', width: 14 },
        { header: 'Original Chars', key: 'originalChars', width: 16 },
        { header: 'Normalized Chars', key: 'normalizedChars', width: 18 },
        { header: 'AI Analyzed Chars', key: 'analyzedChars', width: 18 },
        { header: 'AI Coverage %', key: 'coveragePct', width: 14 },
        { header: 'AI-generated Summary', key: 'summary', width: 55 },
        { header: 'Keywords', key: 'keywords', width: 30 },
    ];
    docsSheet.getRow(1).font = { bold: true };

    files.forEach((file, idx) => {
        const layerMetrics = getContentLayerMetrics(file);
        docsSheet.addRow({
            idx: idx + 1,
            fileName: file.fileName || 'Untitled',
            category: file.category || 'General Document',
            wordCount: file.wordCount || 0,
            fileSize: file.fileSize || 'N/A',
            aiAnalyzed: file.aiAnalyzed ? 'Yes' : 'No',
            originalChars: layerMetrics.originalChars,
            normalizedChars: layerMetrics.normalizedChars,
            analyzedChars: layerMetrics.analyzedChars,
            coveragePct: layerMetrics.coveragePct,
            summary: file.summary || '',
            keywords: Array.isArray(file.keywords) ? file.keywords.join(', ') : '',
        });
    });
    applyWrapAlignment(docsSheet);

    const textSheet = workbook.addWorksheet('Document Text');
    textSheet.columns = [
        { header: 'Document #', key: 'idx', width: 14 },
        { header: 'File Name', key: 'fileName', width: 32 },
        { header: 'Part #', key: 'part', width: 12 },
        { header: 'Normalized Text', key: 'content', width: 100 },
    ];
    textSheet.getRow(1).font = { bold: true };
    files.forEach((file, idx) => {
        const blocks = splitParagraphs(file.normalizedText || file.extractedText || '');
        if (blocks.length === 0) {
            textSheet.addRow({
                idx: idx + 1,
                fileName: file.fileName || 'Untitled',
                part: 1,
                content: '',
            });
            return;
        }
        blocks.forEach((content, part) => {
            textSheet.addRow({
                idx: idx + 1,
                fileName: file.fileName || 'Untitled',
                part: part + 1,
                content,
            });
        });
    });
    applyWrapAlignment(textSheet);

    const raw = await workbook.xlsx.writeBuffer();
    return Buffer.from(raw);
};

module.exports = {
    generateSingleXlsx,
    generateBatchXlsx,
};
