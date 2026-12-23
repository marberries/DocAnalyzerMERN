require('dotenv').config();
const mongoose = require('mongoose');

const uri = (process.env.MONGO_URI || '').trim();
if (!uri) {
  console.error('MONGO_URI is not set. Pass MONGO_URI or create a local .env file.');
  process.exit(1);
}

const run = async () => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;
  const dbName = db.databaseName;

  const collections = (await db.listCollections().toArray()).map((c) => c.name).sort();
  console.log(`Database: ${dbName}`);
  console.log(`Collections: ${collections.length ? collections.join(', ') : '(empty)'}`);

  if (collections.includes('singlefiles')) {
    const singleCol = db.collection('singlefiles');
    const count = await singleCol.countDocuments();
    const recent = await singleCol
      .find({}, { projection: { fileName: 1, category: 1, wordCount: 1, aiAnalyzed: 1, createdAt: 1 } })
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray();
    console.log(`\nsinglefiles: ${count} document(s)`);
    for (const doc of recent) {
      console.log(
        `  - ${doc.fileName || '(unnamed)'} | ${doc.category || 'General'} | words=${doc.wordCount ?? 0} | ai=${Boolean(doc.aiAnalyzed)}`
      );
    }
  } else {
    console.log('\nsinglefiles: 0 document(s)');
  }

  if (collections.includes('multiplefiles')) {
    const batchCol = db.collection('multiplefiles');
    const count = await batchCol.countDocuments();
    const recent = await batchCol
      .find({}, { projection: { title: 1, files: 1, createdAt: 1 } })
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray();
    console.log(`\nmultiplefiles: ${count} batch(es)`);
    for (const batch of recent) {
      const fileCount = Array.isArray(batch.files) ? batch.files.length : 0;
      console.log(`  - ${batch.title || '(untitled)'} | files=${fileCount}`);
    }
  } else {
    console.log('\nmultiplefiles: 0 batch(es)');
  }
};

run()
  .catch((err) => {
    console.error('Inspection failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
  });
