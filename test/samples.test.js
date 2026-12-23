const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const samplesDir = path.join(__dirname, '..', 'samples');

test('all demo fixture files exist and contain no real API keys', () => {
  const expected = [
    'sample-service-agreement.txt',
    'sample-service-agreement-v2.md',
    'sample-invoice.json',
    'sample-quarterly-metrics.csv',
    'README.md',
  ];
  for (const name of expected) {
    const full = path.join(samplesDir, name);
    assert.ok(fs.existsSync(full), `Missing fixture: ${name}`);
    const content = fs.readFileSync(full, 'utf8');
    assert.ok(content.trim().length > 20, `Fixture too short: ${name}`);
    assert.doesNotMatch(content, /AIza[0-9A-Za-z_-]{30,}/);
    assert.doesNotMatch(content, /sk-[0-9A-Za-z]{20,}/);
    assert.doesNotMatch(content, /mongodb\+srv:\/\//i);
  }
});

test('sample-invoice.json is valid JSON with expected top-level fields', () => {
  const raw = fs.readFileSync(path.join(samplesDir, 'sample-invoice.json'), 'utf8');
  const parsed = JSON.parse(raw);
  assert.equal(typeof parsed.invoiceNumber, 'string');
  assert.equal(typeof parsed.total, 'number');
  assert.ok(Array.isArray(parsed.items) && parsed.items.length >= 1);
});

test('sample-quarterly-metrics.csv has header and data rows', () => {
  const raw = fs.readFileSync(path.join(samplesDir, 'sample-quarterly-metrics.csv'), 'utf8');
  const lines = raw.trim().split(/\r?\n/);
  assert.ok(lines.length >= 4);
  assert.ok(lines[0].includes('quarter'));
  assert.ok(lines[0].includes('documents_processed'));
});
