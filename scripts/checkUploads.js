const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const gitkeepPath = path.join(root, 'uploads', '.gitkeep');

if (!fs.existsSync(gitkeepPath)) {
  console.error('UPLOADS_CHECK_FAILED: uploads/.gitkeep is missing');
  process.exit(1);
}

let trackedRaw = '';
try {
  trackedRaw = execFileSync('git', ['ls-files', 'uploads/'], {
    cwd: root,
    encoding: 'utf8',
  });
} catch (err) {
  console.error('UPLOADS_CHECK_FAILED: unable to run git ls-files:', err.message);
  process.exit(1);
}

const tracked = trackedRaw
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean);

const unexpected = tracked.filter((file) => file !== 'uploads/.gitkeep');

if (unexpected.length > 0) {
  console.error('UPLOADS_CHECK_FAILED: unexpected tracked files inside uploads/:');
  for (const file of unexpected) {
    console.error(' -', file);
  }
  process.exit(1);
}

console.log('UPLOADS_CHECK_OK (only uploads/.gitkeep is tracked)');
