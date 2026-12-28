const express = require('express');
const { upload } = require('../helpers/filehelper');
const { aiRateLimiter } = require('../middleware/security');
const {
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
} = require('../controllers/documentController');
const {
    multipleFileUpload,
    getallMultipleFiles,
    deleteMultipleFile,
} = require('../controllers/batchController');
const {
    exportSingleFile,
    exportMultipleFile,
} = require('../controllers/exportController');

const router = express.Router();

router.get('/stats', getStats);
router.get('/health/details', getHealthDetails);

router.post('/singleFile', aiRateLimiter, upload.single('file'), singleFileUpload);
router.post('/reanalyze/:id', aiRateLimiter, reanalyzeSingleFile);
router.post('/compare', compareDocuments);
router.post('/multipleFiles', aiRateLimiter, upload.array('files'), multipleFileUpload);

router.get('/getSingleFiles', getallSingleFiles);
router.get('/getMultipleFiles', getallMultipleFiles);
router.get('/singleFile/:id/export', exportSingleFile);
router.get('/multipleFiles/:id/export', exportMultipleFile);
router.get('/singleFile/:id/analytics', getDocumentAnalytics);
router.post('/singleFile/:id/redact', redactDocumentById);
router.get('/singleFile/:id', getSingleFileById);

// Register static /clearAll BEFORE parameterized /:id.
router.delete('/clearAll', clearAllDocuments);
router.delete('/multipleFiles/:id', deleteMultipleFile);
router.delete('/:id', deleteSingleFile);

module.exports = router;
