require('dotenv').config();
const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '..', '.env');
const keys = [
  { name: 'PORT', required: false },
  { name: 'MONGO_URI', required: true },
  { name: 'GEMINI_API_KEY', required: false },
  { name: 'CORS_ORIGIN', required: false },
  { name: 'DISABLE_CLEAR_ALL', required: false },
];

console.log(`Node: ${process.version}`);
console.log(`.env file: ${fs.existsSync(envPath) ? 'PRESENT' : 'MISSING'}`);

let missingRequired = 0;
for (const { name, required } of keys) {
  const raw = process.env[name];
  const status = raw === undefined ? 'MISSING' : String(raw).trim() ? 'SET' : 'EMPTY';
  if (required && status !== 'SET') missingRequired += 1;
  console.log(`${name}: ${status}${required ? ' (required)' : ' (optional)'}`);
}

if (missingRequired > 0) {
  console.warn(`Warning: ${missingRequired} required env variable(s) not set.`);
}
