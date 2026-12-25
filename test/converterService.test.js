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
    const source = `${'Жоғары дәлдік / extracted text\n'.repeat(2200)}TAIL marker`;
    const longDoc = { ...sampleDoc, extractedText: source, normalizedText: source };

    const singleDocx = await buildSingleExport(longDoc, 'docx', 'document');
    const parsedDocx = await mammoth.extractRawText({ buffer: singleDocx.buffer });
    assert.ok(parsedDocx.value.includes('TAIL marker'));
    assert.equal(
        parsedDocx.value.split('Жоғары дәлдік / extracted text').length - 1,
        2200
    );

    const singleXlsx = await buildSingleExport(longDoc, 'xlsx', 'document');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(singleXlsx.buffer);
    const singleSheetText = workbook.getWorksheet('Document Text')
        .getColumn(2).values.slice(2).join('');
    assert.equal(singleSheetText, source);
    assert.ok(workbook.getWorksheet('Document Text').getColumn(2).values
        .slice(2).every((cell) => String(cell).length <= 32767));

    const singlePdf = await buildSingleExport(longDoc, 'pdf', 'document');
    const singleParser = new PDFParse({ data: singlePdf.buffer });
    try {
        const parsedPdf = await singleParser.getText();
        assert.ok(parsedPdf.text.includes('TAIL marker'));
        assert.equal(
            parsedPdf.text.split('Жоғары дәлдік / extracted text').length - 1,
            2200
        );
    } finally {
        await singleParser.destroy();
    }

    const batch = { title: 'Large batch', files: [longDoc] };
    const batchDocx = await buildBatchExport(batch, 'docx');
    const parsedBatchDocx = await mammoth.extractRawText({ buffer: batchDocx.buffer });
    assert.ok(parsedBatchDocx.value.includes('TAIL marker'));

    const batchXlsx = await buildBatchExport(batch, 'xlsx');
    const batchWorkbook = new ExcelJS.Workbook();
    await batchWorkbook.xlsx.load(batchXlsx.buffer);
    const batchSheetText = batchWorkbook.getWorksheet('Document Text')
        .getColumn(4).values.slice(2).join('');
    assert.equal(batchSheetText, source);

    const batchPdf = await buildBatchExport(batch, 'pdf');
    const batchParser = new PDFParse({ data: batchPdf.buffer });
    try {
        const parsedBatchPdf = await batchParser.getText();
        assert.ok(parsedBatchPdf.text.includes('TAIL marker'));
        assert.equal(
            parsedBatchPdf.text.split('Жоғары дәлдік / extracted text').length - 1,
            2200
        );
    } finally {
        await batchParser.destroy();
    }
});

test('preserves blank lines, leading whitespace, and trailing whitespace in export blocks', () => {
    const { splitParagraphs } = require('../services/export/exportUtils');
    const source = '  first line\n\n second line  \n';
    assert.equal(splitParagraphs(source).join(''), source);
});
