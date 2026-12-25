const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const targets = ['index.js', 'database.js'];

function collectJsFiles(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsFiles(full);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      targets.push(full);
    }
  }
}

for (const dir of [
  'controllers',
  'routes',
  'services',
  'middleware',
  'helpers',
  'models',
  'scripts',
]) {
  collectJsFiles(dir);
}

for (const file of targets) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}
console.log(`SYNTAX_CHECK_OK (${targets.length} files)`);
