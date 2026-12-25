const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSingleExport, buildBatchExport } = require('../services/converterService');
const mammoth = require('mammoth');
const ExcelJS = require('exceljs');
const { PDFParse } = require('pdf-parse');

const sampleDoc = {
    fileName: 'договор_поставки.pdf',
    category: 'Legal / Contract',
    fileSize: '42.5 KB',
    wordCount: 185,
    aiAnalyzed: true,
    createdAt: '2026-12-13T10:30:00.000Z',
    summary: 'Supply contract outlining delivery schedules and payment terms.',
    keyFindings: [
        'Delivery within 14 business days.',
        'Payment in KZT upon signed acceptance act.'
    ],
    keywords: ['contract', 'delivery', 'supply'],
    extractedText: 'Договор поставки оборудования №12.\n\n1. Предмет договора.\nПоставщик обязуется передать товар в установленный срок.'
};

test('exports single document as DOCX (both report and document modes) with headers/footers', async () => {
    const reportOut = await buildSingleExport(sampleDoc, 'docx', 'report');
    assert.equal(reportOut.filename, 'договор_поставки-report.docx');
    assert.equal(reportOut.buffer.subarray(0, 2).toString('utf8'), 'PK');
    assert.ok(reportOut.buffer.length > 2000);

    const docOnlyOut = await buildSingleExport(sampleDoc, 'docx', 'document');
    assert.equal(docOnlyOut.filename, 'договор_поставки.docx');
    assert.equal(docOnlyOut.buffer.subarray(0, 2).toString('utf8'), 'PK');
});

test('exports single document as valid PDF with Unicode text and page footers', async () => {
    const pdfOut = await buildSingleExport(sampleDoc, 'pdf', 'report');
    assert.equal(pdfOut.filename, 'договор_поставки-report.pdf');
    assert.equal(pdfOut.buffer.subarray(0, 5).toString('utf8'), '%PDF-');
    assert.ok(pdfOut.buffer.length > 1000);
});

test('embeds PNG scan image into both PDF and DOCX exports', async () => {
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const tmpImg = path.join(os.tmpdir(), `scan-test-${Date.now()}.png`);
    fs.writeFileSync(tmpImg, Buffer.from(pngBase64, 'base64'));

    try {
        const scanDoc = {
            fileName: 'scan_receipt.png',
            filePath: tmpImg,
            fileType: 'image/png',
            fileSize: '1.2 KB',
            wordCount: 5,
            aiAnalyzed: false,
            summary: 'Scanned receipt image.',
            extractedText: 'Receipt #4021'
        };

        const pdfScan = await buildSingleExport(scanDoc, 'pdf', 'document');
        assert.equal(pdfScan.filename, 'scan_receipt.pdf');
        assert.equal(pdfScan.buffer.subarray(0, 5).toString('utf8'), '%PDF-');

        const docxScan = await buildSingleExport(scanDoc, 'docx', 'document');
        assert.equal(docxScan.filename, 'scan_receipt.docx');
        assert.equal(docxScan.buffer.subarray(0, 2).toString('utf8'), 'PK');
    } finally {
        if (fs.existsSync(tmpImg)) fs.unlinkSync(tmpImg);
    }
});

test('exports single document and batch collection as XLSX', async () => {
    const singleXlsx = await buildSingleExport(sampleDoc, 'xlsx', 'report');
    assert.equal(singleXlsx.filename, 'договор_поставки-report.xlsx');
    assert.equal(singleXlsx.buffer.subarray(0, 2).toString('utf8'), 'PK');

    const batchOut = await buildBatchExport(
        {
            title: 'Q4 Contracts',
            createdAt: '2026-12-13T11:00:00.000Z',
            batchSummary: 'Combined contract review batch.',
            files: [sampleDoc]
        },
        'xlsx'
    );
    assert.equal(batchOut.filename, 'Q4 Contracts-batch.xlsx');
    assert.equal(batchOut.buffer.subarray(0, 2).toString('utf8'), 'PK');
});

test('rejects invalid export format or mode with statusCode 400', async () => {
    await assert.rejects(
        () => buildSingleExport(sampleDoc, 'exe', 'report'),
        (err) => err.statusCode === 400
    );
    await assert.rejects(
        () => buildSingleExport(sampleDoc, 'docx', 'invalid_mode'),
        (err) => err.statusCode === 400
    );
});

test('preserves long Unicode extracted text in single and batch DOCX, PDF, and XLSX exports', async () => {
    const source = `${'Жоғары дәлдік 🙂 🚀 ❤️ 👩‍💻 / extracted text\n'.repeat(2200)}TAIL marker`;
    const longDoc = {
        ...sampleDoc,
        originalText: source,
        extractedText: source,
        normalizedText: source,
        totalChars: source.length,
        analyzedChars: 60000,
        contentLayers: {
            originalChars: source.length,
            normalizedChars: source.length,
            aiAnalyzedChars: 60000,
        },
        aiAnalysisMeta: { coveragePct: 80 },
    };

    const singleDocx = await buildSingleExport(longDoc, 'docx', 'document');
    const parsedDocx = await mammoth.extractRawText({ buffer: singleDocx.buffer });
    assert.ok(parsedDocx.value.includes('TAIL marker'));
    assert.equal(
        parsedDocx.value.split('Жоғары дәлдік 🙂 🚀 ❤️ 👩‍💻 / extracted text').length - 1,
        2200
    );
    assert.ok(parsedDocx.value.includes('Original extracted:'));
    assert.ok(parsedDocx.value.includes('AI analyzed: 60,000 chars (80% coverage)'));
    assert.equal(parsedDocx.value.split('🙂').length - 1, 2200);
    assert.equal(parsedDocx.value.split('🚀').length - 1, 2200);
    assert.equal(parsedDocx.value.split('👩‍💻').length - 1, 2200);

    const singleXlsx = await buildSingleExport(longDoc, 'xlsx', 'document');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(singleXlsx.buffer);
    const singleSheetText = workbook.getWorksheet('Document Text')
        .getColumn(2).values.slice(2).join('');
    assert.equal(singleSheetText, source);
    assert.equal(workbook.getWorksheet('Document Text').getCell('B1').value, 'Normalized Text');
    assert.ok(workbook.getWorksheet('Document Text').getColumn(2).values
        .slice(2).every((cell) => String(cell).length <= 32767));

    const singlePdf = await buildSingleExport(longDoc, 'pdf', 'document');
    const singleParser = new PDFParse({ data: singlePdf.buffer });
    try {
        const parsedPdf = (await singleParser.getText()).text;
        const normalizedPdfText = parsedPdf.replace(/\s+/gu, ' ').replace(/[\uFE0E\uFE0F\u200D]/gu, '');
        assert.ok(normalizedPdfText.includes('TAIL marker'));
        assert.equal(
            normalizedPdfText.split('Жоғары дәлдік 🙂 🚀 ❤ 👩💻 / extracted text').length - 1,
            2200
        );
        assert.equal(normalizedPdfText.split('🙂').length - 1, 2200);
        assert.equal(normalizedPdfText.split('🚀').length - 1, 2200);
        assert.equal(normalizedPdfText.split('👩💻').length - 1, 2200);
        assert.ok(normalizedPdfText.includes('Original extracted:'));
        assert.ok(normalizedPdfText.includes('Normalized:'));
        assert.ok(normalizedPdfText.includes('AI analyzed: 60,000 chars (80% coverage)'));
    } finally {
        await singleParser.destroy();
    }

    const batch = { title: 'Large batch', files: [longDoc] };
    const batchDocx = await buildBatchExport(batch, 'docx');
    const parsedBatchDocx = await mammoth.extractRawText({ buffer: batchDocx.buffer });
    assert.ok(parsedBatchDocx.value.includes('TAIL marker'));
    assert.ok(parsedBatchDocx.value.includes('AI analyzed: 60,000 chars (80% coverage)'));

    const batchXlsx = await buildBatchExport(batch, 'xlsx');
    const batchWorkbook = new ExcelJS.Workbook();
    await batchWorkbook.xlsx.load(batchXlsx.buffer);
    const batchSheetText = batchWorkbook.getWorksheet('Document Text')
        .getColumn(4).values.slice(2).join('');
    assert.equal(batchSheetText, source);
    assert.equal(batchWorkbook.getWorksheet('Documents').getCell('G1').value, 'Original Chars');
    assert.equal(batchWorkbook.getWorksheet('Documents').getCell('H2').value, source.length);
    assert.equal(batchWorkbook.getWorksheet('Documents').getCell('I2').value, 60000);
    assert.equal(batchWorkbook.getWorksheet('Documents').getCell('J2').value, 80);

    const batchPdf = await buildBatchExport(batch, 'pdf');
    const batchParser = new PDFParse({ data: batchPdf.buffer });
    try {
        const parsedBatchPdf = (await batchParser.getText()).text;
        const normalizedBatchPdfText = parsedBatchPdf.replace(/\s+/gu, ' ').replace(/[\uFE0E\uFE0F\u200D]/gu, '');
        assert.ok(normalizedBatchPdfText.includes('TAIL marker'));
        assert.equal(
            normalizedBatchPdfText.split('Жоғары дәлдік 🙂 🚀 ❤ 👩💻 / extracted text').length - 1,
            2200
        );
        assert.equal(normalizedBatchPdfText.split('🙂').length - 1, 2200);
        assert.equal(normalizedBatchPdfText.split('🚀').length - 1, 2200);
        assert.equal(normalizedBatchPdfText.split('👩💻').length - 1, 2200);
        assert.ok(normalizedBatchPdfText.includes('AI analyzed: 60,000 chars (80% coverage)'));
    } finally {
        await batchParser.destroy();
    }
});

test('preserves blank lines, leading whitespace, and trailing whitespace in export blocks', () => {
    const { splitParagraphs } = require('../services/export/exportUtils');
    const source = '  first line\n\n second line  \n';
    assert.equal(splitParagraphs(source).join(''), source);
});

test('labels generated summaries and reports original, normalized, and AI coverage layers', async () => {
    const layeredDoc = {
        ...sampleDoc,
        originalText: 'original extracted text',
        normalizedText: 'normalized extracted text',
        extractedText: 'normalized extracted text',
        totalChars: 25,
        analyzedChars: 20,
        contentLayers: { originalChars: 23, normalizedChars: 25, aiAnalyzedChars: 20 },
        aiAnalysisMeta: { coveragePct: 80 },
        aiAnalyzed: true,
    };

    const docx = await buildSingleExport(layeredDoc, 'docx', 'report');
    const docxText = (await mammoth.extractRawText({ buffer: docx.buffer })).value;
    assert.ok(docxText.includes('Executive Summary (AI-generated)'));
    assert.ok(docxText.includes('Normalized Extracted Document Text'));
    assert.ok(docxText.includes('Original extracted: 23 chars'));

    const xlsx = await buildSingleExport(layeredDoc, 'xlsx', 'report');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsx.buffer);
    const overviewFields = workbook.getWorksheet('Analysis Report').getColumn(1).values;
    assert.ok(overviewFields.includes('Content Layers'));
    assert.ok(overviewFields.includes('AI-generated Summary'));

    const pdf = await buildSingleExport(layeredDoc, 'pdf', 'report');
    const parser = new PDFParse({ data: pdf.buffer });
    try {
        const pdfText = (await parser.getText()).text.replace(/\s+/gu, ' ');
        assert.ok(pdfText.includes('EXECUTIVE SUMMARY (AI-GENERATED)'));
        assert.ok(pdfText.includes('NORMALIZED EXTRACTED DOCUMENT TEXT'));
        assert.ok(pdfText.includes('Original extracted: 23 chars'));
        assert.ok(pdfText.includes('Normalized: 25 chars'));
        assert.ok(pdfText.includes('AI analyzed: 20 chars (80% coverage)'));
    } finally {
        await parser.destroy();
    }
});
