const test = require('node:test');
const assert = require('node:assert/strict');
const SingleFile = require('../models/singlefile');
const MultipleFile = require('../models/multiplefile');
const { upload } = require('../helpers/filehelper');
const security = require('../middleware/security');
const router = require('../routes/file-upload-routes');

test('SingleFile schema enforces required fields and layer metadata', async () => {
    const doc = new SingleFile({});
    let err;

    try {
        await doc.validate();
    } catch (validationError) {
        err = validationError;
    }
    assert.ok(err.errors.fileName);
    assert.ok(err.errors.filePath);
    assert.ok(err.errors.fileType);
    assert.ok(err.errors.fileSize);
    assert.ok(SingleFile.schema.path('originalText'));
    assert.ok(SingleFile.schema.path('normalizedText'));
    assert.ok(SingleFile.schema.path('encodingWarning'));
    assert.ok(SingleFile.schema.path('contentLayers'));
    assert.ok(SingleFile.schema.path('aiAnalysisMeta'));
    const coverageDoc = new SingleFile({
        fileName: 'coverage.txt', filePath: 'uploads/coverage.txt',
        fileType: 'text/plain', fileSize: '1 KB',
        aiAnalysisMeta: { totalChunks: 7, succeededChunks: 5, failedChunks: 0, skippedChunks: 2, unprocessedChars: 12000 },
    });
    assert.equal(coverageDoc.aiAnalysisMeta.skippedChunks, 2);
    assert.equal(coverageDoc.aiAnalysisMeta.unprocessedChars, 12000);
});

test('MultipleFile schema requires batch title', async () => {
    const batch = new MultipleFile({});
    let err;

    try {
        await batch.validate();
    } catch (validationError) {
        err = validationError;
    }
    assert.ok(err.errors.title);
});

test('SingleFile schema supports SHA-256 fileHash deduplication field', () => {
    assert.ok(SingleFile.schema.path('fileHash'));
});

test('Multer upload enforces 25 MB and 20 files limits', () => {
    assert.equal(upload.limits.fileSize, 25 * 1024 * 1024);
    assert.equal(upload.limits.files, 20);
});

test('Security middleware exports Helmet and rate limiter handlers', () => {
    assert.equal(typeof security.securityHeaders, 'function');
    assert.equal(typeof security.aiRateLimiter, 'function');
});

test('Express router registers all document, export, analytics, and diagnostic endpoints', () => {
    const registered = router.stack
        .filter((layer) => layer.route)
        .map((layer) => ({
            path: layer.route.path,
            methods: Object.keys(layer.route.methods).map((m) => m.toUpperCase()),
        }));

    const hasRoute = (method, routePath) =>
        registered.some((r) => r.path === routePath && r.methods.includes(method));

    assert.ok(hasRoute('GET', '/stats'));
    assert.ok(hasRoute('GET', '/health/details'));
    assert.ok(hasRoute('POST', '/singleFile'));
    assert.ok(hasRoute('POST', '/reanalyze/:id'));
    assert.ok(hasRoute('POST', '/compare'));
    assert.ok(hasRoute('POST', '/multipleFiles'));
    assert.ok(hasRoute('GET', '/getSingleFiles'));
    assert.ok(hasRoute('GET', '/getMultipleFiles'));
    assert.ok(hasRoute('GET', '/singleFile/:id/export'));
    assert.ok(hasRoute('GET', '/multipleFiles/:id/export'));
    assert.ok(hasRoute('GET', '/singleFile/:id/analytics'));
    assert.ok(hasRoute('POST', '/singleFile/:id/redact'));
    assert.ok(hasRoute('GET', '/singleFile/:id'));
    assert.ok(hasRoute('DELETE', '/clearAll'));
    assert.ok(hasRoute('DELETE', '/multipleFiles/:id'));
    assert.ok(hasRoute('DELETE', '/:id'));
});
