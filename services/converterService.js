const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    Table,
    TableRow,
    TableCell,
    WidthType,
    BorderStyle,
    Header,
    Footer,
    PageNumber,
    AlignmentType,
    ImageRun
} = require('docx');

const SINGLE_FORMATS = new Set(['docx', 'pdf', 'xlsx']);
const BATCH_FORMATS = new Set(['xlsx', 'docx', 'pdf']);
const EXPORT_MODES = new Set(['document', 'report']);

const MIME_TYPES = {
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pdf: 'application/pdf',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

const REGULAR_FONT_PATHS = [
    '/System/Library/Fonts/Supplemental/Arial.ttf',
    '/Library/Fonts/Arial Unicode.ttf',
    '/System/Library/Fonts/Supplemental/Times New Roman.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
];

const BOLD_FONT_PATHS = [
    '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
    '/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
];

const resolveUnicodeFonts = () => {
    const regular = REGULAR_FONT_PATHS.find((p) => fs.existsSync(p)) || null;
    const bold = BOLD_FONT_PATHS.find((p) => fs.existsSync(p)) || regular;
    return { regular, bold };
};

const stripExtension = (fileName) => {
    if (!fileName) return 'document';
    return fileName.replace(/\.[^/.]+$/, '') || 'document';
};

const formatDateLabel = (value) => {
    if (!value) return 'N/A';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'N/A';
    return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
};

const splitParagraphs = (text) => {
    if (!text || !String(text).trim()) return [];
    return String(text)
        .replace(/\r\n/g, '\n')
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean);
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
        if ((ext === 'jpg' || ext === 'jpeg') && buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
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
    } catch (ignored) { /* fall back to default dimensions */ }
    return { width: 480, height: 340 };
};

const resolveEmbeddableImage = (doc) => {
    if (!doc || !doc.filePath) return null;
    const mime = String(doc.fileType || '').toLowerCase();
    const name = String(doc.fileName || '').toLowerCase();
    let ext = null;
    if (mime === 'image/png' || name.endsWith('.png')) ext = 'png';
    else if (mime === 'image/jpeg' || mime === 'image/jpg' || name.endsWith('.jpg') || name.endsWith('.jpeg')) ext = 'jpg';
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
        height: Math.max(40, Math.round(rawDims.height * scale))
    };
};

const buildDocxSection = (headerLabel, children) => ({
    properties: {},
    headers: {
        default: new Header({
            children: [
                new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                        new TextRun({
                            text: `${headerLabel} · DocAnalyzer`,
                            size: 16,
                            color: '605E5C',
                            font: 'Calibri'
                        })
                    ]
                })
            ]
        })
    },
    footers: {
        default: new Footer({
            children: [
                new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                        new TextRun({ text: 'Page ', size: 16, color: '605E5C', font: 'Calibri' }),
                        new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '605E5C', font: 'Calibri' }),
                        new TextRun({ text: ' of ', size: 16, color: '605E5C', font: 'Calibri' }),
                        new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '605E5C', font: 'Calibri' })
                    ]
                })
            ]
        })
    },
    children
});

const applyPdfPageFooters = (pdf, regularFont, label) => {
    const range = pdf.bufferedPageRange();
    const shortLabel = label.length > 52 ? label.slice(0, 49) + '...' : label;
    for (let i = range.start; i < range.start + range.count; i++) {
        pdf.switchToPage(i);
        const savedBottom = pdf.page.margins.bottom;
        pdf.page.margins.bottom = 0;
        pdf.font(regularFont)
            .fontSize(8.5)
            .fillColor('#605e5c')
            .text(
                `${shortLabel}   |   Page ${i + 1} of ${range.count}`,
                50,
                pdf.page.height - 32,
                { width: pdf.page.width - 100, align: 'right' }
            );
        pdf.page.margins.bottom = savedBottom;
    }
};

const makeDocxTableCell = (text, bold = false, widthPct = null) => {
    const cellConfig = {
        borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'D2D0CE' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'D2D0CE' },
            left: { style: BorderStyle.SINGLE, size: 4, color: 'D2D0CE' },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'D2D0CE' }
        },
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        children: [
            new Paragraph({
                children: [
                    new TextRun({
                        text: String(text ?? ''),
                        bold,
                        size: 20,
                        font: 'Calibri'
                    })
                ]
            })
        ]
    };
    if (widthPct) {
        cellConfig.width = { size: widthPct, type: WidthType.PERCENTAGE };
    }
    return new TableCell(cellConfig);
};

const generateSingleDocx = async (doc, mode) => {
    const title = doc.fileName || 'Untitled Document';
    const textBlocks = splitParagraphs(doc.extractedText);
    const embeddedImage = resolveEmbeddableImage(doc);
    const children = [];

    if (mode === 'document') {
        children.push(
            new Paragraph({
                heading: HeadingLevel.HEADING_1,
                spacing: { after: 200 },
                children: [new TextRun({ text: stripExtension(title), bold: true, size: 32, font: 'Calibri' })]
            })
        );

        if (embeddedImage) {
            children.push(
                new Paragraph({
                    spacing: { after: 180 },
                    children: [
                        new ImageRun({
                            type: embeddedImage.ext,
                            data: embeddedImage.buffer,
                            transformation: {
                                width: embeddedImage.width,
                                height: embeddedImage.height
                            }
                        })
                    ]
                })
            );
        }

        if (textBlocks.length === 0 && !embeddedImage) {
            children.push(
                new Paragraph({
                    children: [new TextRun({ text: 'No plain text content extracted from this file.', size: 22, font: 'Calibri' })]
                })
            );
        } else {
            for (const block of textBlocks) {
                children.push(
                    new Paragraph({
                        spacing: { after: 140, line: 276 },
                        children: [new TextRun({ text: block, size: 22, font: 'Calibri' })]
                    })
                );
            }
        }
    } else {
        children.push(
            new Paragraph({
                heading: HeadingLevel.HEADING_1,
                spacing: { after: 120 },
                children: [new TextRun({ text: `Document Analysis Report: ${title}`, bold: true, size: 30, font: 'Calibri' })]
            }),
            new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                    new TableRow({
                        children: [
                            makeDocxTableCell('Category', true, 30),
                            makeDocxTableCell(doc.category || 'General Document', false, 70)
                        ]
                    }),
                    new TableRow({
                        children: [
                            makeDocxTableCell('File Size / Words', true, 30),
                            makeDocxTableCell(`${doc.fileSize || 'N/A'} · ${doc.wordCount || 0} words`, false, 70)
                        ]
                    }),
                    new TableRow({
                        children: [
                            makeDocxTableCell('Analysis Engine', true, 30),
                            makeDocxTableCell(doc.aiAnalyzed ? 'Google Gemini AI' : 'Local Text Parser', false, 70)
                        ]
                    }),
                    new TableRow({
                        children: [
                            makeDocxTableCell('Processed At', true, 30),
                            makeDocxTableCell(formatDateLabel(doc.createdAt), false, 70)
                        ]
                    })
                ]
            }),
            new Paragraph({
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 240, after: 100 },
                children: [new TextRun({ text: 'Executive Summary', bold: true, size: 24, font: 'Calibri' })]
            }),
            new Paragraph({
                spacing: { after: 160, line: 276 },
                children: [new TextRun({ text: doc.summary || 'No summary generated.', size: 22, font: 'Calibri' })]
            })
        );

        if (Array.isArray(doc.keyFindings) && doc.keyFindings.length > 0) {
            children.push(
                new Paragraph({
                    heading: HeadingLevel.HEADING_2,
                    spacing: { before: 180, after: 100 },
                    children: [new TextRun({ text: 'Key Takeaways', bold: true, size: 24, font: 'Calibri' })]
                })
            );
            for (const finding of doc.keyFindings) {
                children.push(
                    new Paragraph({
                        bullet: { level: 0 },
                        spacing: { after: 80 },
                        children: [new TextRun({ text: String(finding), size: 22, font: 'Calibri' })]
                    })
                );
            }
        }

        if (Array.isArray(doc.keywords) && doc.keywords.length > 0) {
            children.push(
                new Paragraph({
                    spacing: { before: 160, after: 160 },
                    children: [
                        new TextRun({ text: 'Keywords: ', bold: true, size: 21, font: 'Calibri' }),
                        new TextRun({ text: doc.keywords.join(', '), size: 21, font: 'Calibri' })
                    ]
                })
            );
        }

        if (embeddedImage) {
            children.push(
                new Paragraph({
                    heading: HeadingLevel.HEADING_2,
                    spacing: { before: 200, after: 100 },
                    children: [new TextRun({ text: 'Source Document Scan', bold: true, size: 24, font: 'Calibri' })]
                }),
                new Paragraph({
                    spacing: { after: 160 },
                    children: [
                        new ImageRun({
                            type: embeddedImage.ext,
                            data: embeddedImage.buffer,
                            transformation: {
                                width: embeddedImage.width,
                                height: embeddedImage.height
                            }
                        })
                    ]
                })
            );
        }

        children.push(
            new Paragraph({
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 200, after: 100 },
                children: [new TextRun({ text: 'Extracted Document Text', bold: true, size: 24, font: 'Calibri' })]
            })
        );

        if (textBlocks.length === 0) {
            children.push(
                new Paragraph({
                    children: [new TextRun({ text: 'No plain text content extracted from this file.', size: 21, font: 'Calibri' })]
                })
            );
        } else {
            for (const block of textBlocks) {
                children.push(
                    new Paragraph({
                        spacing: { after: 120, line: 264 },
                        children: [new TextRun({ text: block, size: 21, font: 'Calibri' })]
                    })
                );
            }
        }
    }

    const wordDoc = new Document({
        sections: [buildDocxSection(title, children)]
    });

    return Packer.toBuffer(wordDoc);
};

const generateSinglePdf = (doc, mode) => new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ margin: 50, size: 'A4', bufferPages: true });
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const fonts = resolveUnicodeFonts();
    const regularFont = fonts.regular ? 'UnicodeRegular' : 'Helvetica';
    const boldFont = fonts.bold ? 'UnicodeBold' : 'Helvetica-Bold';
    if (fonts.regular) pdf.registerFont('UnicodeRegular', fonts.regular);
    if (fonts.bold) pdf.registerFont('UnicodeBold', fonts.bold);

    const title = doc.fileName || 'Untitled Document';
    const textBlocks = splitParagraphs(doc.extractedText);
    const embeddedImage = resolveEmbeddableImage(doc);

    if (mode === 'document') {
        pdf.font(boldFont).fontSize(16).fillColor('#1b1a19').text(stripExtension(title), { align: 'left' });
        pdf.moveDown(0.8);

        if (embeddedImage) {
            try {
                pdf.image(embeddedImage.absPath, { fit: [495, 560], align: 'center' });
                pdf.moveDown(0.8);
            } catch (imgErr) {
                console.warn('PDF image embed skipped:', imgErr.message);
            }
        }

        pdf.font(regularFont).fontSize(11).fillColor('#242424');
        if (textBlocks.length === 0 && !embeddedImage) {
            pdf.text('No plain text content extracted from this file.');
        } else {
            for (const block of textBlocks) {
                pdf.text(block, { lineGap: 3 });
                pdf.moveDown(0.5);
            }
        }
    } else {
        pdf.font(boldFont).fontSize(16).fillColor('#0f6cbd').text('Document Analysis Report');
        pdf.moveDown(0.2);
        pdf.font(boldFont).fontSize(13).fillColor('#1b1a19').text(title);
        pdf.moveDown(0.4);
        pdf.font(regularFont).fontSize(10).fillColor('#605e5c').text(
            `Category: ${doc.category || 'General Document'}  |  Size: ${doc.fileSize || 'N/A'}  |  Words: ${doc.wordCount || 0}  |  Processed: ${formatDateLabel(doc.createdAt)}`
        );
        pdf.moveDown(0.8);

        pdf.font(boldFont).fontSize(11).fillColor('#1b1a19').text('EXECUTIVE SUMMARY');
        pdf.moveDown(0.25);
        pdf.font(regularFont).fontSize(10.5).fillColor('#242424').text(doc.summary || 'No summary generated.', { lineGap: 3 });
        pdf.moveDown(0.7);

        if (Array.isArray(doc.keyFindings) && doc.keyFindings.length > 0) {
            pdf.font(boldFont).fontSize(11).fillColor('#1b1a19').text('KEY TAKEAWAYS');
            pdf.moveDown(0.25);
            pdf.font(regularFont).fontSize(10.5).fillColor('#242424');
            doc.keyFindings.forEach((item, idx) => {
                pdf.text(`${idx + 1}. ${item}`, { lineGap: 2 });
                pdf.moveDown(0.2);
            });
            pdf.moveDown(0.5);
        }

        if (Array.isArray(doc.keywords) && doc.keywords.length > 0) {
            pdf.font(boldFont).fontSize(10).fillColor('#605e5c').text(`Keywords: ${doc.keywords.join(', ')}`);
            pdf.moveDown(0.7);
        }

        if (embeddedImage) {
            pdf.font(boldFont).fontSize(11).fillColor('#1b1a19').text('SOURCE DOCUMENT SCAN');
            pdf.moveDown(0.3);
            try {
                pdf.image(embeddedImage.absPath, { fit: [495, 420], align: 'center' });
                pdf.moveDown(0.7);
            } catch (imgErr) {
                console.warn('PDF image embed skipped:', imgErr.message);
            }
        }

        pdf.font(boldFont).fontSize(11).fillColor('#1b1a19').text('EXTRACTED DOCUMENT TEXT');
        pdf.moveDown(0.3);
        pdf.font(regularFont).fontSize(10).fillColor('#242424');
        if (textBlocks.length === 0) {
            pdf.text('No plain text content extracted from this file.');
        } else {
            for (const block of textBlocks) {
                pdf.text(block, { lineGap: 2.5 });
                pdf.moveDown(0.4);
            }
        }
    }

    applyPdfPageFooters(pdf, regularFont, title);
    pdf.end();
});

const generateSingleXlsx = async (doc, mode) => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'DocAnalyzer';
    workbook.created = new Date();

    const textBlocks = splitParagraphs(doc.extractedText);

    if (mode === 'report') {
        const overview = workbook.addWorksheet('Analysis Report');
        overview.columns = [
            { header: 'Field', key: 'field', width: 24 },
            { header: 'Value', key: 'value', width: 85 }
        ];
        overview.getRow(1).font = { bold: true };
        overview.addRows([
            { field: 'File Name', value: doc.fileName || 'Untitled' },
            { field: 'Category', value: doc.category || 'General Document' },
            { field: 'File Size', value: doc.fileSize || 'N/A' },
            { field: 'Word Count', value: doc.wordCount || 0 },
            { field: 'AI Analyzed', value: doc.aiAnalyzed ? 'Yes (Gemini AI)' : 'No (Local Parser)' },
            { field: 'Processed At', value: formatDateLabel(doc.createdAt) },
            { field: 'Summary', value: doc.summary || '' },
            { field: 'Key Takeaways', value: Array.isArray(doc.keyFindings) ? doc.keyFindings.join(' | ') : '' },
            { field: 'Keywords', value: Array.isArray(doc.keywords) ? doc.keywords.join(', ') : '' }
        ]);
        overview.eachRow((row) => {
            row.alignment = { vertical: 'top', wrapText: true };
        });
    }

    const textSheet = workbook.addWorksheet('Document Text');
    textSheet.columns = [
        { header: 'Paragraph #', key: 'line', width: 14 },
        { header: 'Content', key: 'content', width: 100 }
    ];
    textSheet.getRow(1).font = { bold: true };

    if (textBlocks.length === 0) {
        textSheet.addRow({ line: 1, content: 'No plain text content extracted from this file.' });
    } else {
        textBlocks.forEach((block, idx) => {
            textSheet.addRow({ line: idx + 1, content: block });
        });
    }
    textSheet.eachRow((row) => {
        row.alignment = { vertical: 'top', wrapText: true };
    });

    const raw = await workbook.xlsx.writeBuffer();
    return Buffer.from(raw);
};

const buildSingleExport = async (doc, rawFormat = 'docx', rawMode = 'report') => {
    const format = String(rawFormat || 'docx').toLowerCase().trim();
    const mode = String(rawMode || 'report').toLowerCase().trim();

    if (!SINGLE_FORMATS.has(format)) {
        const err = new Error(`Unsupported export format "${format}". Allowed: docx, pdf, xlsx.`);
        err.statusCode = 400;
        throw err;
    }
    if (!EXPORT_MODES.has(mode)) {
        const err = new Error(`Unsupported export mode "${mode}". Allowed: document, report.`);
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
        filename
    };
};

const generateBatchXlsx = async (batch) => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'DocAnalyzer';
    workbook.created = new Date();

    const files = Array.isArray(batch.files) ? batch.files : [];

    const summarySheet = workbook.addWorksheet('Batch Summary');
    summarySheet.columns = [
        { header: 'Property', key: 'prop', width: 24 },
        { header: 'Value', key: 'val', width: 85 }
    ];
    summarySheet.getRow(1).font = { bold: true };
    summarySheet.addRows([
        { prop: 'Collection Title', val: batch.title || 'Document Batch' },
        { prop: 'Total Files', val: files.length },
        { prop: 'Created At', val: formatDateLabel(batch.createdAt) },
        { prop: 'Combined Summary', val: batch.batchSummary || '' }
    ]);
    summarySheet.eachRow((row) => {
        row.alignment = { vertical: 'top', wrapText: true };
    });

    const docsSheet = workbook.addWorksheet('Documents');
    docsSheet.columns = [
        { header: '#', key: 'idx', width: 6 },
        { header: 'File Name', key: 'fileName', width: 32 },
        { header: 'Category', key: 'category', width: 22 },
        { header: 'Words', key: 'wordCount', width: 12 },
        { header: 'File Size', key: 'fileSize', width: 14 },
        { header: 'AI Analyzed', key: 'aiAnalyzed', width: 14 },
        { header: 'Summary', key: 'summary', width: 55 },
        { header: 'Keywords', key: 'keywords', width: 30 }
    ];
    docsSheet.getRow(1).font = { bold: true };

    files.forEach((f, idx) => {
        docsSheet.addRow({
            idx: idx + 1,
            fileName: f.fileName || 'Untitled',
            category: f.category || 'General Document',
            wordCount: f.wordCount || 0,
            fileSize: f.fileSize || 'N/A',
            aiAnalyzed: f.aiAnalyzed ? 'Yes' : 'No',
            summary: f.summary || '',
            keywords: Array.isArray(f.keywords) ? f.keywords.join(', ') : ''
        });
    });

    docsSheet.eachRow((row) => {
        row.alignment = { vertical: 'top', wrapText: true };
    });

    const raw = await workbook.xlsx.writeBuffer();
    return Buffer.from(raw);
};

const generateBatchDocx = async (batch) => {
    const files = Array.isArray(batch.files) ? batch.files : [];
    const batchTitle = batch.title || 'Document Batch';
    const children = [
        new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 120 },
            children: [new TextRun({ text: `Batch Collection Report: ${batchTitle}`, bold: true, size: 30, font: 'Calibri' })]
        }),
        new Paragraph({
            spacing: { after: 160 },
            children: [
                new TextRun({
                    text: `Total files: ${files.length} · Created: ${formatDateLabel(batch.createdAt)}`,
                    size: 21,
                    font: 'Calibri'
                })
            ]
        })
    ];

    if (batch.batchSummary) {
        children.push(
            new Paragraph({
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 120, after: 80 },
                children: [new TextRun({ text: 'Combined Overview', bold: true, size: 24, font: 'Calibri' })]
            }),
            new Paragraph({
                spacing: { after: 200, line: 276 },
                children: [new TextRun({ text: batch.batchSummary, size: 21, font: 'Calibri' })]
            })
        );
    }

    files.forEach((f, idx) => {
        children.push(
            new Paragraph({
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 200, after: 80 },
                children: [new TextRun({ text: `${idx + 1}. ${f.fileName || 'Untitled'}`, bold: true, size: 23, font: 'Calibri' })]
            }),
            new Paragraph({
                spacing: { after: 80 },
                children: [
                    new TextRun({
                        text: `Category: ${f.category || 'General Document'} · Words: ${f.wordCount || 0} · Size: ${f.fileSize || 'N/A'}`,
                        bold: true,
                        size: 20,
                        font: 'Calibri'
                    })
                ]
            }),
            new Paragraph({
                spacing: { after: 140, line: 264 },
                children: [new TextRun({ text: f.summary || 'No summary generated.', size: 21, font: 'Calibri' })]
            })
        );
    });

    const wordDoc = new Document({
        sections: [buildDocxSection(batchTitle, children)]
    });

    return Packer.toBuffer(wordDoc);
};

const generateBatchPdf = (batch) => new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ margin: 50, size: 'A4', bufferPages: true });
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const fonts = resolveUnicodeFonts();
    const regularFont = fonts.regular ? 'UnicodeRegular' : 'Helvetica';
    const boldFont = fonts.bold ? 'UnicodeBold' : 'Helvetica-Bold';
    if (fonts.regular) pdf.registerFont('UnicodeRegular', fonts.regular);
    if (fonts.bold) pdf.registerFont('UnicodeBold', fonts.bold);

    const files = Array.isArray(batch.files) ? batch.files : [];
    const batchTitle = batch.title || 'Document Batch';

    pdf.font(boldFont).fontSize(16).fillColor('#0f6cbd').text('Batch Collection Report');
    pdf.moveDown(0.2);
    pdf.font(boldFont).fontSize(13).fillColor('#1b1a19').text(batchTitle);
    pdf.moveDown(0.3);
    pdf.font(regularFont).fontSize(10).fillColor('#605e5c').text(
        `Files: ${files.length}  |  Created: ${formatDateLabel(batch.createdAt)}`
    );
    pdf.moveDown(0.7);

    if (batch.batchSummary) {
        pdf.font(boldFont).fontSize(11).fillColor('#1b1a19').text('COMBINED OVERVIEW');
        pdf.moveDown(0.2);
        pdf.font(regularFont).fontSize(10).fillColor('#242424').text(batch.batchSummary, { lineGap: 2.5 });
        pdf.moveDown(0.7);
    }

    files.forEach((f, idx) => {
        pdf.font(boldFont).fontSize(11).fillColor('#1b1a19').text(`${idx + 1}. ${f.fileName || 'Untitled'}`);
        pdf.font(regularFont).fontSize(9.5).fillColor('#605e5c').text(
            `${f.category || 'General Document'} · ${f.wordCount || 0} words · ${f.fileSize || 'N/A'}`
        );
        pdf.moveDown(0.2);
        pdf.font(regularFont).fontSize(10).fillColor('#242424').text(f.summary || 'No summary generated.', { lineGap: 2.5 });
        pdf.moveDown(0.6);
    });

    applyPdfPageFooters(pdf, regularFont, batchTitle);
    pdf.end();
});

const buildBatchExport = async (batch, rawFormat = 'xlsx') => {
    const format = String(rawFormat || 'xlsx').toLowerCase().trim();
    if (!BATCH_FORMATS.has(format)) {
        const err = new Error(`Unsupported batch export format "${format}". Allowed: xlsx, docx, pdf.`);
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
        filename
    };
};

module.exports = {
    buildSingleExport,
    buildBatchExport,
    buildContentDisposition
};
