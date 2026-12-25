const mongoose = require('mongoose');
const pkg = require('../package.json');
const documentRepository = require('../repositories/documentRepository');
const batchRepository = require('../repositories/batchRepository');
const storageService = require('../services/storageService');
const documentService = require('../services/documentService');
const { checkAiKey } = require('../services/geminiService');

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const escapeSearchQuery = (raw) =>
    Array.from(raw)
        .map((ch) => (/[a-zA-Z0-9а-яА-ЯёЁ _-]/.test(ch) ? ch : `\\${ch}`))
        .join('');

const sendError = (res, error, fallbackStatus = 400) => {
    if (error && error.name === 'CastError') {
        return res.status(404).json({ error: 'Document not found' });
    }
    return res.status(fallbackStatus).json({
        error: (error && error.message) || 'Unexpected server error',
    });
};

const singleFileUpload = async (req, res) => {
    try {
        if (!req.file) {
            return res
                .status(400)
                .json({ error: 'No file uploaded or unsupported file format' });
        }
        const { duplicate, document } = await documentService.processSingleUpload(
            req.file
        );
        return res.status(duplicate ? 200 : 201).send(document);
    } catch (error) {
        if (req.file && req.file.path) {
            storageService.safeUnlink(req.file.path);
        }
        return sendError(res, error, 400);
    }
};

const reanalyzeSingleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const updated = await documentService.reanalyzeDocument(req.params.id);
        if (!updated) {
            return res.status(404).json({ error: 'Document not found' });
        }
        return res.status(200).send(updated);
    } catch (error) {
        return sendError(res, error, 400);
    }
};

const getallSingleFiles = async (req, res) => {
    try {
        const filter = {};
        const q = String(req.query.q || '').trim();
        const category = String(req.query.category || '').trim();
        if (category && category !== 'All') {
            filter.category = category;
        }
        if (q) {
            const regex = new RegExp(escapeSearchQuery(q), 'i');
            filter.$or = [
                { fileName: regex },
                { summary: regex },
                { keywords: regex },
            ];
        }
        const compact = req.query.compact === 'true';
        const files = await documentRepository.findAll(filter, { compact });
        return res.status(200).send(files.map(documentService.presentDocument));
    } catch (error) {
        return sendError(res, error, 400);
    }
};

const getSingleFileById = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const file = await documentRepository.findById(req.params.id);
        if (!file) {
            return res.status(404).json({ error: 'Document not found' });
        }
        return res.status(200).send(documentService.presentDocument(file));
    } catch (error) {
        return sendError(res, error, 400);
    }
};

const deleteSingleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const file = await documentRepository.findById(req.params.id);
        if (!file) {
            return res.status(404).json({ error: 'Document not found' });
        }
        storageService.safeUnlink(file.filePath);
        await documentRepository.deleteById(req.params.id);
        return res.status(200).json({ message: 'Document deleted' });
    } catch (error) {
        return sendError(res, error, 400);
    }
};

const compareDocuments = async (req, res) => {
    try {
        const { sourceId, targetId } = req.body || {};
        if (
            !sourceId ||
            !targetId ||
            !isValidObjectId(sourceId) ||
            !isValidObjectId(targetId)
        ) {
            return res
                .status(400)
                .json({ error: 'Valid sourceId and targetId are required' });
        }
        const result = await documentService.compareStoredDocuments(
            sourceId,
            targetId
        );
        if (!result) {
            return res
                .status(404)
                .json({ error: 'One or both documents were not found' });
        }
        return res.status(200).json(result);
    } catch (error) {
        return sendError(res, error, 400);
    }
};

const getStats = async (req, res) => {
    try {
        const stats = await documentService.getArchiveStats();
        return res.status(200).json(stats);
    } catch (error) {
        return sendError(res, error, 400);
    }
};

const clearAllDocuments = async (req, res) => {
    if (String(process.env.DISABLE_CLEAR_ALL || '').toLowerCase() === 'true') {
        return res.status(403).json({
            error: 'Workspace clear is disabled by server configuration',
        });
    }
    try {
        await documentService.clearWorkspace();
        return res.status(200).json({ message: 'Cleared' });
    } catch (error) {
        return sendError(res, error, 500);
    }
};

const getDocumentAnalytics = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const analytics = await documentService.getAnalyticsForDocument(req.params.id);
        if (!analytics) {
            return res.status(404).json({ error: 'Document not found' });
        }
        return res.status(200).json(analytics);
    } catch (error) {
        return sendError(res, error, 500);
    }
};

const redactDocumentById = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid document ID' });
        }
        const redacted = await documentService.redactDocument(req.params.id);
        if (!redacted) {
            return res.status(404).json({ error: 'Document not found' });
        }
        return res.status(200).json(redacted);
    } catch (error) {
        return sendError(res, error, 500);
    }
};

const getHealthDetails = async (req, res) => {
    const database = DB_STATES[mongoose.connection.readyState] || 'unknown';
    const aiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const forceCheck = req.query.checkAi === 'true';

    try {
        const [singleCount, batchCount, aiKeyValid] = await Promise.all([
            documentRepository.count(),
            batchRepository.count(),
            aiConfigured ? checkAiKey({ force: forceCheck }) : Promise.resolve(false),
        ]);

        return res.status(200).json({
            status: 'ok',
            version: pkg.version,
            database,
            aiConfigured,
            aiKeyValid,
            uptimeSeconds: Math.round(process.uptime()),
            nodeVersion: process.version,
            singleCount,
            batchCount,
        });
    } catch (error) {
        return res.status(503).json({
            status: 'degraded',
            version: pkg.version,
            database,
            aiConfigured,
            uptimeSeconds: Math.round(process.uptime()),
            error: error.message,
        });
    }
};

module.exports = {
    singleFileUpload,
    reanalyzeSingleFile,
    getallSingleFiles,
    getSingleFileById,
    deleteSingleFile,
    compareDocuments,
    getStats,
    clearAllDocuments,
    getDocumentAnalytics,
    redactDocumentById,
    getHealthDetails,
};
