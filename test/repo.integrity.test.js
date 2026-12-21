const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

test('package.json has valid semver version and core scripts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.match(pkg.version, /^\d+\.\d+\.\d+(-[\w.]+)?$/);
  assert.equal(typeof pkg.scripts?.start, 'string');
  assert.equal(typeof pkg.scripts?.test, 'string');
  if (pkg.main) {
    assert.ok(fs.existsSync(path.join(root, pkg.main)), `Missing main entry: ${pkg.main}`);
  }
});

test('core runtime files, scripts, and uploads/.gitkeep exist', () => {
  for (const rel of [
    'index.js',
    'database.js',
    'scripts/checkSyntax.js',
    'scripts/restoreDb.js',
    'scripts/checkEnv.js',
    'uploads/.gitkeep',
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `Expected file missing: ${rel}`);
  }
});

test('.env.example does not contain real API keys', () => {
  const envExample = path.join(root, '.env.example');
  if (!fs.existsSync(envExample)) return;
  const content = fs.readFileSync(envExample, 'utf8');
  assert.doesNotMatch(content, /AIza[0-9A-Za-z_-]{30,}/);
  assert.doesNotMatch(content, /sk-[0-9A-Za-z]{20,}/);
});
