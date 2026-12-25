const mongoose = require('mongoose');
const documentRepository = require('../repositories/documentRepository');
const batchRepository = require('../repositories/batchRepository');
const { extractDocumentLayers } = require('../services/extractionService');
const { presentDocument } = require('../services/documentService');
const {
    buildSingleExport,
    buildBatchExport,
    buildContentDisposition,
} = require('../services/converterService');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const exportSingleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const doc = await documentRepository.findById(req.params.id);
        if (!doc) {
            return res.status(404).json({ error: 'Document not found' });
        }

        const exportPayload = presentDocument(doc);
        if (
            (!exportPayload.normalizedText || exportPayload.normalizedText.length === 0) &&
            exportPayload.filePath &&
            !String(exportPayload.fileType || '').startsWith('image/')
        ) {
            const layers = await extractDocumentLayers(
                exportPayload.filePath,
                exportPayload.fileType,
                exportPayload.fileName
            );
            exportPayload.originalText = layers.originalText;
            exportPayload.normalizedText = layers.normalizedText;
            exportPayload.extractedText = layers.normalizedText;
        } else {
            exportPayload.extractedText =
                exportPayload.normalizedText || exportPayload.extractedText || '';
        }

        const format = String(req.query.format || 'docx').toLowerCase();
        const mode = String(req.query.mode || 'report').toLowerCase();
        const result = await buildSingleExport(exportPayload, format, mode);

        res.setHeader('Content-Type', result.contentType);
        res.setHeader(
            'Content-Disposition',
            buildContentDisposition(result.filename)
        );
        return res.status(200).send(result.buffer);
    } catch (error) {
        const status = error && error.statusCode ? error.statusCode : 500;
        return res.status(status).json({ error: error.message });
    }
};

const exportMultipleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid batch ID' });
        }
        const batch = await batchRepository.findById(req.params.id);
        if (!batch) {
            return res.status(404).json({ error: 'Batch not found' });
        }

        const batchObj = batch.toObject ? batch.toObject() : { ...batch };
        batchObj.files = (batchObj.files || []).map((item) => ({
            ...item,
            extractedText: item.normalizedText || item.extractedText || '',
        }));

        const format = String(req.query.format || 'xlsx').toLowerCase();
        const result = await buildBatchExport(batchObj, format);

        res.setHeader('Content-Type', result.contentType);
        res.setHeader(
            'Content-Disposition',
            buildContentDisposition(result.filename)
        );
        return res.status(200).send(result.buffer);
    } catch (error) {
        const status = error && error.statusCode ? error.statusCode : 500;
        return res.status(status).json({ error: error.message });
    }
};

module.exports = {
    exportSingleFile,
    exportMultipleFile,
};
