const mongoose = require('mongoose');
const batchRepository = require('../repositories/batchRepository');
const storageService = require('../services/storageService');
const documentService = require('../services/documentService');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const multipleFileUpload = async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ error: 'No files selected' });
        }
        const batch = await documentService.processBatchUpload(
            req.files,
            req.body && req.body.title
        );
        return res.status(201).send(batch);
    } catch (error) {
        storageService.safeUnlinkMany(req.files);
        const status = error && error.name === 'CastError' ? 404 : 400;
        const message =
            status === 404 ? 'Document not found' : error.message || 'Batch upload failed';
        return res.status(status).json({ error: message });
    }
};

const getallMultipleFiles = async (req, res) => {
    try {
        const files = await batchRepository.findAll();
        return res.status(200).send(files);
    } catch (error) {
        return res.status(400).json({ error: error.message });
    }
};

const deleteMultipleFile = async (req, res) => {
    try {
        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ error: 'Invalid batch ID' });
        }
        const batch = await batchRepository.findById(req.params.id);
        if (!batch) {
            return res.status(404).json({ error: 'Batch not found' });
        }
        storageService.safeUnlinkMany(batch.files);
        await batchRepository.deleteById(req.params.id);
        return res.status(200).json({ message: 'Batch deleted' });
    } catch (error) {
        const status = error && error.name === 'CastError' ? 404 : 400;
        return res.status(status).json({ error: error.message });
    }
};

module.exports = {
    multipleFileUpload,
    getallMultipleFiles,
    deleteMultipleFile,
};
