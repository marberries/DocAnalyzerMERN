const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const targets = ['index.js', 'database.js'];
for (const dir of ['controllers', 'routes', 'services', 'middleware', 'helpers', 'models', 'scripts']) {
  if (!fs.existsSync(dir)) continue;
  for (const file of fs.readdirSync(dir)) {
    const full = path.join(dir, file);
    if (file.endsWith('.js') && fs.statSync(full).isFile()) targets.push(full);
  }
}

for (const file of targets) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}
console.log(`SYNTAX_CHECK_OK (${targets.length} files)`);
