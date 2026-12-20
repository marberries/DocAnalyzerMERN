require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const uri = (process.env.MONGO_URI || '').trim();
if (!uri) {
  console.error('MONGO_URI is not set. Copy .env.example to .env or pass MONGO_URI.');
  process.exit(1);
}

(async () => {
  await mongoose.connect(uri);
  const out = {
    exportedAt: new Date().toISOString(),
    singleFiles: await mongoose.connection.db.collection('singlefiles').find({}).toArray(),
    multipleFiles: await mongoose.connection.db.collection('multiplefiles').find({}).toArray()
  };
  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `backup-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log('BACKUP_SAVED:', file);
  await mongoose.disconnect();
})().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exit(1);
});
