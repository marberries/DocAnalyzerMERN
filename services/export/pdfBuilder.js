const PDFDocument = require('pdfkit');
const fontkit = require('fontkit');
const {
    resolveUnicodeFonts,
    stripExtension,
    formatDateLabel,
    splitParagraphs,
    formatContentLayerSummary,
    resolveEmbeddableImage,
} = require('./exportUtils');

const setupPdfFonts = (pdf) => {
    const fonts = resolveUnicodeFonts();
    const regularFont = fonts.regular ? 'UnicodeRegular' : 'Helvetica';
    const boldFont = fonts.bold ? 'UnicodeBold' : 'Helvetica-Bold';
    if (fonts.regular) pdf.registerFont('UnicodeRegular', fonts.regular);
    if (fonts.bold) pdf.registerFont('UnicodeBold', fonts.bold);
    const emojiFonts = fonts.emoji.map((fontPath, index) => {
        const fontName = `Emoji${index}`;
        pdf.registerFont(fontName, fontPath);
        return { fontName, face: fontkit.openSync(fontPath) };
    });
    return { regularFont, boldFont, emojiFonts };
};

const writeUnicodeText = (pdf, text, regularFont, emojiFonts, options = {}) => {
    const runs = [];
    let activeFont = regularFont;
    let runText = '';

    for (const character of String(text ?? '')) {
        const codePoint = character.codePointAt(0);
        const emojiFont = codePoint >= 0x2000
            ? emojiFonts.find(({ face }) => face.hasGlyphForCodePoint(codePoint))
            : null;
        const nextFont = emojiFont ? emojiFont.fontName : regularFont;
        if (nextFont !== activeFont && runText) {
            runs.push({ text: runText, options: { font: activeFont } });
            runText = '';
        }
        activeFont = nextFont;
        runText += character;
    }
    if (runText) runs.push({ text: runText, options: { font: activeFont } });

    runs.forEach((run, index) => {
        pdf.font(run.options.font).text(run.text, {
            ...options,
            continued: index < runs.length - 1,
        });
    });
    return pdf;
};

const applyPdfPageFooters = (pdf, regularFont, label) => {
    const range = pdf.bufferedPageRange();
    const shortLabel = label.length > 52 ? `${label.slice(0, 49)}...` : label;
    for (let i = range.start; i < range.start + range.count; i += 1) {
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

const renderPdfDocument = (label, renderBody) =>
    new Promise((resolve, reject) => {
        const pdf = new PDFDocument({ margin: 50, size: 'A4', bufferPages: true });
        const chunks = [];
        pdf.on('data', (chunk) => chunks.push(chunk));
        pdf.on('end', () => resolve(Buffer.concat(chunks)));
        pdf.on('error', reject);

        try {
            const fonts = setupPdfFonts(pdf);
            renderBody(pdf, fonts);
            applyPdfPageFooters(pdf, fonts.regularFont, label);
            pdf.end();
        } catch (error) {
            reject(error);
        }
    });

const embedImageSafely = (pdf, embeddedImage, fit, gapAfter) => {
    try {
        pdf.image(embeddedImage.absPath, { fit, align: 'center' });
        pdf.moveDown(gapAfter);
    } catch (imgErr) {
        console.warn('PDF image embed skipped:', imgErr.message);
    }
};

const generateSinglePdf = (doc, mode) => {
    const title = doc.fileName || 'Untitled Document';
    const textBlocks = splitParagraphs(doc.extractedText);
    const embeddedImage = resolveEmbeddableImage(doc);

    return renderPdfDocument(title, (pdf, { regularFont, boldFont, emojiFonts }) => {
        if (mode === 'document') {
            pdf.font(boldFont)
                .fontSize(16)
                .fillColor('#1b1a19')
                .text(stripExtension(title), { align: 'left' });
            pdf.moveDown(0.8);
            pdf.font(regularFont).fontSize(8.5).fillColor('#605e5c')
                .text(`CONTENT LAYERS: ${formatContentLayerSummary(doc)}`, { lineGap: 2 });
            pdf.moveDown(0.4);
            pdf.font(boldFont).fontSize(11).fillColor('#1b1a19')
                .text('NORMALIZED EXTRACTED TEXT');
            pdf.moveDown(0.3);

            if (embeddedImage) {
                embedImageSafely(pdf, embeddedImage, [495, 560], 0.8);
            }

            pdf.font(regularFont).fontSize(11).fillColor('#242424');
            if (textBlocks.length === 0 && !embeddedImage) {
                pdf.text('No plain text content extracted from this file.');
            } else {
                for (const block of textBlocks) {
                    writeUnicodeText(pdf, block, regularFont, emojiFonts, { lineGap: 3 });
                    pdf.moveDown(0.5);
                }
            }
            return;
        }

        const metaLine = [
            `Category: ${doc.category || 'General Document'}`,
            `Size: ${doc.fileSize || 'N/A'}`,
            `Words: ${doc.wordCount || 0}`,
            `Processed: ${formatDateLabel(doc.createdAt)}`,
        ].join('  |  ');

        pdf.font(boldFont).fontSize(16).fillColor('#0f6cbd').text('Document Analysis Report');
        pdf.moveDown(0.2);
        pdf.font(boldFont).fontSize(13).fillColor('#1b1a19').text(title);
        pdf.moveDown(0.4);
        pdf.font(regularFont).fontSize(10).fillColor('#605e5c').text(metaLine);
        pdf.moveDown(0.8);

        pdf.font(boldFont).fontSize(11).fillColor('#1b1a19')
            .text('EXECUTIVE SUMMARY (AI-GENERATED)');
        pdf.moveDown(0.25);
        pdf.font(regularFont)
            .fontSize(10.5)
            .fillColor('#242424')
            .text(doc.summary || 'No summary generated.', { lineGap: 3 });
        pdf.moveDown(0.7);

        if (Array.isArray(doc.keyFindings) && doc.keyFindings.length > 0) {
            pdf.font(boldFont).fontSize(11).fillColor('#1b1a19')
                .text('KEY TAKEAWAYS (AI-GENERATED)');
            pdf.moveDown(0.25);
            pdf.font(regularFont).fontSize(10.5).fillColor('#242424');
            doc.keyFindings.forEach((item, idx) => {
                pdf.text(`${idx + 1}. ${item}`, { lineGap: 2 });
                pdf.moveDown(0.2);
            });
            pdf.moveDown(0.5);
        }

        if (Array.isArray(doc.keywords) && doc.keywords.length > 0) {
            pdf.font(boldFont)
                .fontSize(10)
                .fillColor('#605e5c')
                .text(`Keywords: ${doc.keywords.join(', ')}`);
            pdf.moveDown(0.7);
        }

        if (embeddedImage) {
            pdf.font(boldFont).fontSize(11).fillColor('#1b1a19').text('SOURCE DOCUMENT SCAN');
            pdf.moveDown(0.3);
            embedImageSafely(pdf, embeddedImage, [495, 420], 0.7);
        }

        pdf.font(boldFont).fontSize(9.5).fillColor('#605e5c')
            .text(`CONTENT LAYERS: ${formatContentLayerSummary(doc)}`, { lineGap: 2 });
        pdf.moveDown(0.5);
        pdf.font(boldFont).fontSize(11).fillColor('#1b1a19')
            .text('NORMALIZED EXTRACTED DOCUMENT TEXT');
        pdf.moveDown(0.3);
        pdf.font(regularFont).fontSize(10).fillColor('#242424');
        if (textBlocks.length === 0) {
            pdf.text('No plain text content extracted from this file.');
        } else {
            for (const block of textBlocks) {
                writeUnicodeText(pdf, block, regularFont, emojiFonts, { lineGap: 2.5 });
                pdf.moveDown(0.4);
            }
        }
    });
};

const generateBatchPdf = (batch) => {
    const files = Array.isArray(batch.files) ? batch.files : [];
    const batchTitle = batch.title || 'Document Batch';

    return renderPdfDocument(batchTitle, (pdf, { regularFont, boldFont, emojiFonts }) => {
        pdf.font(boldFont).fontSize(16).fillColor('#0f6cbd').text('Batch Collection Report');
        pdf.moveDown(0.2);
        pdf.font(boldFont).fontSize(13).fillColor('#1b1a19').text(batchTitle);
        pdf.moveDown(0.3);
        pdf.font(regularFont)
            .fontSize(10)
            .fillColor('#605e5c')
            .text(`Files: ${files.length}  |  Created: ${formatDateLabel(batch.createdAt)}`);
        pdf.moveDown(0.7);

        if (batch.batchSummary) {
            pdf.font(boldFont).fontSize(11).fillColor('#1b1a19')
                .text('COMBINED OVERVIEW (AI-GENERATED)');
            pdf.moveDown(0.2);
            pdf.font(regularFont)
                .fontSize(10)
                .fillColor('#242424')
                .text(batch.batchSummary, { lineGap: 2.5 });
            pdf.moveDown(0.7);
        }

        files.forEach((file, idx) => {
            const metaLine = [
                file.category || 'General Document',
                `${file.wordCount || 0} words`,
                file.fileSize || 'N/A',
            ].join(' · ');

            pdf.font(boldFont)
                .fontSize(11)
                .fillColor('#1b1a19')
                .text(`${idx + 1}. ${file.fileName || 'Untitled'}`);
            pdf.font(regularFont).fontSize(9.5).fillColor('#605e5c').text(metaLine);
            pdf.font(regularFont).fontSize(8).fillColor('#605e5c')
                .text(`Content layers: ${formatContentLayerSummary(file)}`, { lineGap: 1.5 });
            pdf.moveDown(0.2);
            pdf.font(boldFont).fontSize(10).fillColor('#1b1a19')
                .text('AI-GENERATED SUMMARY');
            pdf.font(regularFont)
                .fontSize(10)
                .fillColor('#242424')
                .text(file.summary || 'No summary generated.', { lineGap: 2.5 });
            pdf.moveDown(0.6);

            pdf.font(boldFont).fontSize(10).fillColor('#1b1a19')
                .text('NORMALIZED EXTRACTED DOCUMENT TEXT');
            pdf.moveDown(0.2);
            pdf.font(regularFont).fontSize(9.5).fillColor('#242424');
            const textBlocks = splitParagraphs(file.normalizedText || file.extractedText || '');
            if (textBlocks.length === 0) {
                pdf.text('No plain text content extracted from this file.');
            } else {
                for (const block of textBlocks) {
                    writeUnicodeText(pdf, block, regularFont, emojiFonts, { lineGap: 2 });
                }
            }
            pdf.moveDown(0.6);
        });
    });
};

module.exports = {
    generateSinglePdf,
    generateBatchPdf,
};
