const test = require("node:test");
const assert = require("node:assert/strict");
const SingleFile = require("../models/singlefile");
const MultipleFile = require("../models/multiplefile");
const { upload } = require("../helpers/filehelper");
const { routes } = require("../routes/file-upload-routes");

test("SingleFile schema enforces required fields", async () => {
    const invalid = new SingleFile({});
    await assert.rejects(() => invalid.validate(), (err) => {
        assert.ok(err.errors.fileName);
        assert.ok(err.errors.filePath);
        assert.ok(err.errors.fileType);
        assert.ok(err.errors.fileSize);
        return true;
    });
});

test("MultipleFile schema requires batch title", async () => {
    const invalid = new MultipleFile({});
    await assert.rejects(() => invalid.validate(), (err) => {
        assert.ok(err.errors.title);
        return true;
    });
});

test("Multer upload enforces 25 MB and 20 files limits", () => {
    assert.equal(upload.limits.fileSize, 25 * 1024 * 1024);
    assert.equal(upload.limits.files, 20);
});

test("Express router registers all document and analytics endpoints", () => {
    const registered = routes.stack
        .filter((layer) => layer.route)
        .map((layer) => `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`);
    assert.ok(registered.includes("GET /stats"));
    assert.ok(registered.includes("POST /singleFile"));
    assert.ok(registered.includes("POST /multipleFiles"));
    assert.ok(registered.includes("POST /reanalyze/:id"));
    assert.ok(registered.includes("GET /getSingleFiles"));
    assert.ok(registered.includes("GET /getMultipleFiles"));
    assert.ok(registered.includes("GET /singleFile/:id"));
    assert.ok(registered.includes("DELETE /multipleFiles/:id"));
    assert.ok(registered.includes("DELETE /:id"));
});

{
  const { test: subTest } = require('node:test');
  const assertStrict = require('node:assert/strict');
  const SingleFileModel = require('../models/singlefile');
  const { securityHeaders, aiRateLimiter } = require('../middleware/security');

  subTest('SingleFile schema supports SHA-256 fileHash deduplication field', () => {
    const doc = new SingleFileModel({ fileName: 'a.pdf', filePath: 'uploads/a.pdf', fileType: 'application/pdf', fileSize: '10 KB', fileHash: 'abc123' });
    assertStrict.equal(doc.fileHash, 'abc123');
  });

  subTest('Security middleware exports Helmet and rate limiter handlers', () => {
    assertStrict.equal(typeof securityHeaders, 'function');
    assertStrict.equal(typeof aiRateLimiter, 'function');
  });
}
