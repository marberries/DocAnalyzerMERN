const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('v1.5.0 clearAll route order and JSON pretty-print', () => {
    const routesSrc = fs.readFileSync(
        path.join(__dirname, '..', 'routes', 'file-upload-routes.js'),
        'utf8'
    );
    const clearIdx = routesSrc.search(/router\.delete\(\s*['"]\/clearAll['"]/);
    const idIdx = routesSrc.search(/router\.delete\(\s*['"]\/:id['"]/);
    assert.ok(
        clearIdx > -1 && idIdx > -1 && clearIdx < idIdx,
        'DELETE /clearAll must be registered before DELETE /:id'
    );

    const ctrlDir = path.join(__dirname, '..', 'controllers');
    const controllersSrc = fs
        .readdirSync(ctrlDir)
        .filter((file) => file.endsWith('.js'))
        .map((file) => fs.readFileSync(path.join(ctrlDir, file), 'utf8'))
        .join('\n');
    assert.match(controllersSrc, /clearAllDocuments/);

    const extractionSrc = fs.readFileSync(
        path.join(__dirname, '..', 'services', 'extractionService.js'),
        'utf8'
    );
    assert.match(extractionSrc, /JSON\.stringify\(JSON\.parse/);
});
