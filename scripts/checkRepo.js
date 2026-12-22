const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const countDir = (rel, filterFn) => {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) return 0;
  return fs.readdirSync(full).filter(filterFn).length;
};

const requiredPaths = ['index.js', 'database.js', 'uploads/.gitkeep'];
const missing = requiredPaths.filter((p) => !fs.existsSync(path.join(root, p)));

console.log(`${pkg.name || 'backend'} v${pkg.version}`);
console.log(`Node: ${process.version}`);
console.log(`Scripts: ${countDir('scripts', (f) => f.endsWith('.js'))}`);
console.log(`Tests: ${countDir('test', (f) => f.endsWith('.test.js'))}`);
console.log(`Docs: ${countDir('docs', (f) => f.endsWith('.md'))}`);
console.log(`ADRs: ${countDir('docs/adr', (f) => f.endsWith('.md'))}`);
console.log(`Missing core files: ${missing.length ? missing.join(', ') : 'none'}`);

if (missing.length > 0) process.exitCode = 1;
