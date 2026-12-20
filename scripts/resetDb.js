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
  const cols = await mongoose.connection.db.listCollections().toArray();
  for (const c of cols) {
    const res = await mongoose.connection.db.collection(c.name).deleteMany({});
    console.log('Cleared', c.name, ':', res.deletedCount);
  }
  const uploadsDir = path.join(__dirname, '..', 'uploads');
  if (fs.existsSync(uploadsDir)) {
    for (const f of fs.readdirSync(uploadsDir)) {
      if (f !== '.gitkeep') fs.rmSync(path.join(uploadsDir, f), { recursive: true, force: true });
    }
    console.log('Cleared uploads/ directory');
  }
  await mongoose.disconnect();
  console.log('RESET_DB_OK');
})().catch((err) => {
  console.error('Reset failed:', err.message);
  process.exit(1);
});
