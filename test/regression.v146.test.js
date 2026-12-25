const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relPath) =>
    fs.readFileSync(path.join(__dirname, '..', relPath), 'utf8');

test('extraction service includes mojibake repair and JSON pretty-printing', () => {
    const src = read('services/extractionService.js');
    assert.match(src, /repairMojibake/);
    assert.match(src, /JSON\.stringify\(JSON\.parse/);
});

test('document service grounds DD.MM.YYYY dates and canonical travel_ticket context', () => {
    const docSvc = read('services/documentService.js');
    const localSvc = read('services/localAnalysisService.js');
    assert.match(docSvc, /travel_ticket/);
    assert.match(docSvc, /DD\.MM\.YYYY/);
    assert.doesNotMatch(docSvc, /\.slice\(0,\s*15000\)/);
    assert.doesNotMatch(docSvc, /\.slice\(0,\s*8000\)/);
    assert.match(localSvc, /computeMergedCharCoverage/);
});

test('storage service guards fs.unlinkSync with try/catch', () => {
    const src = read('services/storageService.js');
    assert.match(src, /try\s*\{[\s\S]*?fs\.unlinkSync/);
});

test('registers DELETE /clearAll route before /:id', () => {
    const routeSrc = read('routes/file-upload-routes.js');
    const clearPos = routeSrc.indexOf('/clearAll');
    const idPos = routeSrc.indexOf("'/:id'");
    assert.ok(clearPos > -1 && idPos > -1 && clearPos < idPos);
});
