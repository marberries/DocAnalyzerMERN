require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const uri = (process.env.MONGO_URI || '').trim();
if (!uri) {
  console.error('MONGO_URI is not set. Copy .env.example to .env or pass MONGO_URI.');
  process.exit(1);
}

const args = process.argv.slice(2);
const replaceAll = args.includes('--replace');
const fileArg = args.find((arg) => !arg.startsWith('--'));

const resolveBackupFile = () => {
  if (fileArg) return path.resolve(fileArg);
  const backupsDir = path.join(__dirname, '..', 'backups');
  if (!fs.existsSync(backupsDir)) return null;
  const files = fs
    .readdirSync(backupsDir)
    .filter((name) => /^backup-.*\.json$/.test(name))
    .sort()
    .reverse();
  return files.length ? path.join(backupsDir, files[0]) : null;
};

const normalizeDoc = (doc) => {
  const out = { ...doc };
  if (typeof out._id === 'string' && /^[0-9a-fA-F]{24}$/.test(out._id)) {
    out._id = new mongoose.Types.ObjectId(out._id);
  }
  for (const field of ['createdAt', 'updatedAt']) {
    if (typeof out[field] === 'string' && !Number.isNaN(Date.parse(out[field]))) {
      out[field] = new Date(out[field]);
    }
  }
  return out;
};

const restoreCollection = async (collectionName, docs) => {
  if (!Array.isArray(docs)) return 0;
  const col = mongoose.connection.db.collection(collectionName);
  if (replaceAll) {
    await col.deleteMany({});
  }
  if (docs.length === 0) return 0;
  const ops = docs.map((raw) => {
    const doc = normalizeDoc(raw);
    if (doc._id) {
      return { replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } };
    }
    return { insertOne: { document: doc } };
  });
  await col.bulkWrite(ops);
  return docs.length;
};

(async () => {
  const backupPath = resolveBackupFile();
  if (!backupPath || !fs.existsSync(backupPath)) {
    throw new Error('No backup JSON file found. Pass a file path or run npm run backup-db first.');
  }
  const snapshot = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  await mongoose.connect(uri);
  const singleCount = await restoreCollection('singlefiles', snapshot.singleFiles);
  const batchCount = await restoreCollection('multiplefiles', snapshot.multipleFiles);
  console.log(`RESTORE_OK (${replaceAll ? 'replace' : 'upsert'}): ${backupPath}`);
  console.log(`Restored singlefiles: ${singleCount}, multiplefiles: ${batchCount}`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error('Restore failed:', err.message);
  process.exit(1);
});
