const test = require('node:test');
const assert = require('node:assert/strict');
const documentRepository = require('../repositories/documentRepository');
const batchRepository = require('../repositories/batchRepository');
const { exportSingleFile, exportMultipleFile } = require('../controllers/exportController');

const invoke = async (handler, req) => {
    const headers = {};
    let statusCode;
    let body;
    const res = {
        setHeader: (name, value) => { headers[name] = value; },
        status: (code) => { statusCode = code; return res; },
        send: (value) => { body = value; return res; },
        json: (value) => { body = value; return res; },
    };
    await handler(req, res);
    return { headers, statusCode, body };
};

test('single and batch export controllers return the converter MIME type', async () => {
    const originalSingleFind = documentRepository.findById;
    const originalBatchFind = batchRepository.findById;
    try {
        documentRepository.findById = async () => ({
            fileName: 'sample.txt', fileType: 'text/plain', normalizedText: 'Complete text.',
        });
        batchRepository.findById = async () => ({
            title: 'Sample batch', files: [{ fileName: 'sample.txt', normalizedText: 'Complete text.' }],
        });

        const single = await invoke(exportSingleFile, {
            params: { id: '507f1f77bcf86cd799439011' },
            query: { format: 'docx', mode: 'document' },
        });
        assert.equal(single.statusCode, 200);
        assert.equal(single.headers['Content-Type'], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

        const batch = await invoke(exportMultipleFile, {
            params: { id: '507f1f77bcf86cd799439011' },
            query: { format: 'pdf' },
        });
        assert.equal(batch.statusCode, 200);
        assert.equal(batch.headers['Content-Type'], 'application/pdf');
    } finally {
        documentRepository.findById = originalSingleFind;
        batchRepository.findById = originalBatchFind;
    }
});
