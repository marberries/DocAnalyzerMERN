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
    ImageRun,
} = require('docx');
const {
    stripExtension,
    formatDateLabel,
    splitParagraphs,
    formatContentLayerSummary,
    resolveEmbeddableImage,
} = require('./exportUtils');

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
                            font: 'Calibri',
                        }),
                    ],
                }),
            ],
        }),
    },
    footers: {
        default: new Footer({
            children: [
                new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                        new TextRun({ text: 'Page ', size: 16, color: '605E5C', font: 'Calibri' }),
                        new TextRun({
                            children: [PageNumber.CURRENT],
                            size: 16,
                            color: '605E5C',
                            font: 'Calibri',
                        }),
                        new TextRun({ text: ' of ', size: 16, color: '605E5C', font: 'Calibri' }),
                        new TextRun({
                            children: [PageNumber.TOTAL_PAGES],
                            size: 16,
                            color: '605E5C',
                            font: 'Calibri',
                        }),
                    ],
                }),
            ],
        }),
    },
    children,
});

const makeDocxTableCell = (text, bold = false, widthPct = null) => {
    const border = { style: BorderStyle.SINGLE, size: 4, color: 'D2D0CE' };
    const cellConfig = {
        borders: { top: border, bottom: border, left: border, right: border },
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        children: [
            new Paragraph({
                children: [
                    new TextRun({
                        text: String(text ?? ''),
                        bold,
                        size: 20,
                        font: 'Calibri',
                    }),
                ],
            }),
        ],
    };
    if (widthPct) {
        cellConfig.width = { size: widthPct, type: WidthType.PERCENTAGE };
    }
    return new TableCell(cellConfig);
};

const makeHeading = (text, heading, spacing, size) =>
    new Paragraph({
        heading,
        spacing,
        children: [new TextRun({ text, bold: true, size, font: 'Calibri' })],
    });

const makeImageParagraph = (embeddedImage, afterSpacing) =>
    new Paragraph({
        spacing: { after: afterSpacing },
        children: [
            new ImageRun({
                type: embeddedImage.ext,
                data: embeddedImage.buffer,
                transformation: {
                    width: embeddedImage.width,
                    height: embeddedImage.height,
                },
            }),
        ],
    });

const appendDocumentModeChildren = (children, title, textBlocks, embeddedImage, doc) => {
    children.push(makeHeading(stripExtension(title), HeadingLevel.HEADING_1, { after: 200 }, 32));
    children.push(
        makeHeading('Normalized Extracted Text', HeadingLevel.HEADING_2, { after: 100 }, 24)
    );
    children.push(
        new Paragraph({
            spacing: { after: 140 },
            children: [
                new TextRun({
                    text: `Content layers: ${formatContentLayerSummary(doc)}`,
                    size: 18,
                    font: 'Calibri',
                }),
            ],
        })
    );
    if (embeddedImage) {
        children.push(makeImageParagraph(embeddedImage, 180));
    }
    if (textBlocks.length === 0 && !embeddedImage) {
        children.push(
            new Paragraph({
                children: [
                    new TextRun({
                        text: 'No plain text content extracted from this file.',
                        size: 22,
                        font: 'Calibri',
                    }),
                ],
            })
        );
        return;
    }
    for (const block of textBlocks) {
        children.push(
            new Paragraph({
                spacing: { after: 140, line: 276 },
                children: [new TextRun({ text: block, size: 22, font: 'Calibri' })],
            })
        );
    }
};

const appendReportModeChildren = (children, doc, title, textBlocks, embeddedImage) => {
    const engineLabel = doc.aiAnalyzed ? 'Google Gemini AI' : 'Local Text Parser';
    const sizeWordsLabel = `${doc.fileSize || 'N/A'} · ${doc.wordCount || 0} words`;

    children.push(
        makeHeading(`Document Analysis Report: ${title}`, HeadingLevel.HEADING_1, { after: 120 }, 30),
        new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
                new TableRow({
                    children: [
                        makeDocxTableCell('Category', true, 30),
                        makeDocxTableCell(doc.category || 'General Document', false, 70),
                    ],
                }),
                new TableRow({
                    children: [
                        makeDocxTableCell('File Size / Words', true, 30),
                        makeDocxTableCell(sizeWordsLabel, false, 70),
                    ],
                }),
                new TableRow({
                    children: [
                        makeDocxTableCell('Analysis Engine', true, 30),
                        makeDocxTableCell(engineLabel, false, 70),
                    ],
                }),
                new TableRow({
                    children: [
                        makeDocxTableCell('Content Layers', true, 30),
                        makeDocxTableCell(formatContentLayerSummary(doc), false, 70),
                    ],
                }),
                new TableRow({
                    children: [
                        makeDocxTableCell('Processed At', true, 30),
                        makeDocxTableCell(formatDateLabel(doc.createdAt), false, 70),
                    ],
                }),
            ],
        }),
        makeHeading(
            'Executive Summary (AI-generated)',
            HeadingLevel.HEADING_2,
            { before: 240, after: 100 },
            24
        ),
        new Paragraph({
            spacing: { after: 160, line: 276 },
            children: [
                new TextRun({
                    text: doc.summary || 'No summary generated.',
                    size: 22,
                    font: 'Calibri',
                }),
            ],
        })
    );

    if (Array.isArray(doc.keyFindings) && doc.keyFindings.length > 0) {
        children.push(
            makeHeading(
                'Key Takeaways (AI-generated)',
                HeadingLevel.HEADING_2,
                { before: 180, after: 100 },
                24
            )
        );
        for (const finding of doc.keyFindings) {
            children.push(
                new Paragraph({
                    bullet: { level: 0 },
                    spacing: { after: 80 },
                    children: [new TextRun({ text: String(finding), size: 22, font: 'Calibri' })],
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
                    new TextRun({ text: doc.keywords.join(', '), size: 21, font: 'Calibri' }),
                ],
            })
        );
    }

    if (embeddedImage) {
        children.push(
            makeHeading(
                'Source Document Scan',
                HeadingLevel.HEADING_2,
                { before: 200, after: 100 },
                24
            ),
            makeImageParagraph(embeddedImage, 160)
        );
    }

    children.push(
        makeHeading(
            'Normalized Extracted Document Text',
            HeadingLevel.HEADING_2,
            { before: 200, after: 100 },
            24
        )
    );

    if (textBlocks.length === 0) {
        children.push(
            new Paragraph({
                children: [
                    new TextRun({
                        text: 'No plain text content extracted from this file.',
                        size: 21,
                        font: 'Calibri',
                    }),
                ],
            })
        );
        return;
    }

    for (const block of textBlocks) {
        children.push(
            new Paragraph({
                spacing: { after: 120, line: 264 },
                children: [new TextRun({ text: block, size: 21, font: 'Calibri' })],
            })
        );
    }
};

const generateSingleDocx = async (doc, mode) => {
    const title = doc.fileName || 'Untitled Document';
    const textBlocks = splitParagraphs(doc.extractedText);
    const embeddedImage = resolveEmbeddableImage(doc);
    const children = [];

    if (mode === 'document') {
        appendDocumentModeChildren(children, title, textBlocks, embeddedImage, doc);
    } else {
        appendReportModeChildren(children, doc, title, textBlocks, embeddedImage);
    }

    const wordDoc = new Document({
        sections: [buildDocxSection(title, children)],
    });

    return Packer.toBuffer(wordDoc);
};

const generateBatchDocx = async (batch) => {
    const files = Array.isArray(batch.files) ? batch.files : [];
    const batchTitle = batch.title || 'Document Batch';
    const children = [
        makeHeading(
            `Batch Collection Report: ${batchTitle}`,
            HeadingLevel.HEADING_1,
            { after: 120 },
            30
        ),
        new Paragraph({
            spacing: { after: 160 },
            children: [
                new TextRun({
                    text: `Total files: ${files.length} · Created: ${formatDateLabel(batch.createdAt)}`,
                    size: 21,
                    font: 'Calibri',
                }),
            ],
        }),
    ];

    if (batch.batchSummary) {
        children.push(
            makeHeading(
                'Combined Overview (AI-generated)',
                HeadingLevel.HEADING_2,
                { before: 120, after: 80 },
                24
            ),
            new Paragraph({
                spacing: { after: 200, line: 276 },
                children: [new TextRun({ text: batch.batchSummary, size: 21, font: 'Calibri' })],
            })
        );
    }

    files.forEach((file, idx) => {
        const metaText = [
            `Category: ${file.category || 'General Document'}`,
            `Words: ${file.wordCount || 0}`,
            `Size: ${file.fileSize || 'N/A'}`,
        ].join(' · ');

        children.push(
            makeHeading(
                `${idx + 1}. ${file.fileName || 'Untitled'}`,
                HeadingLevel.HEADING_2,
                { before: 200, after: 80 },
                23
            ),
            new Paragraph({
                spacing: { after: 80 },
                children: [
                    new TextRun({ text: metaText, bold: true, size: 20, font: 'Calibri' }),
                ],
            }),
            new Paragraph({
                spacing: { after: 140, line: 264 },
                children: [
                    new TextRun({
                        text: `AI-generated summary: ${file.summary || 'No summary generated.'}`,
                        size: 21,
                        font: 'Calibri',
                    }),
                ],
            })
        );

        const textBlocks = splitParagraphs(
            file.normalizedText || file.extractedText || ''
        );
        children.push(
            new Paragraph({
                spacing: { after: 80 },
                children: [
                    new TextRun({
                        text: `Content layers: ${formatContentLayerSummary(file)}`,
                        size: 18,
                        font: 'Calibri',
                    }),
                ],
            })
        );
        children.push(
            makeHeading(
                'Normalized Extracted Document Text',
                HeadingLevel.HEADING_3,
                { before: 120, after: 80 },
                21
            )
        );
        if (textBlocks.length === 0) {
            children.push(
                new Paragraph({
                    children: [
                        new TextRun({
                            text: 'No plain text content extracted from this file.',
                            size: 20,
                            font: 'Calibri',
                        }),
                    ],
                })
            );
        } else {
            for (const block of textBlocks) {
                children.push(
                    new Paragraph({
                        spacing: { after: 100, line: 264 },
                        children: [
                            new TextRun({ text: block, size: 20, font: 'Calibri' }),
                        ],
                    })
                );
            }
        }
    });

    const wordDoc = new Document({
        sections: [buildDocxSection(batchTitle, children)],
    });

    return Packer.toBuffer(wordDoc);
};

module.exports = {
    generateSingleDocx,
    generateBatchDocx,
};
