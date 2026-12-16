try { require("dotenv").config(); } catch (_) {}
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

let uri = process.env.MONGO_URL || process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DB_URI;
if (!uri) {
  for (const f of ["database.js", "config/database.js", "config/db.js", "server.js", "index.js"]) {
    if (fs.existsSync(f)) {
      const m = fs.readFileSync(f, "utf8").match(/mongodb(?:\+srv)?:\/\/[^\x27"\s)]+/);
      if (m) { uri = m[0]; break; }
    }
  }
}
if (!uri) uri = "mongodb://127.0.0.1:27017/upload-files-database";

(async () => {
  await mongoose.connect(uri);
  const cols = await mongoose.connection.db.listCollections().toArray();
  for (const c of cols) {
    const res = await mongoose.connection.db.collection(c.name).deleteMany({});
    console.log("Cleared", c.name, ":", res.deletedCount);
  }
  const uploadsDir = path.join(__dirname, "..", "uploads");
  if (fs.existsSync(uploadsDir)) {
    for (const f of fs.readdirSync(uploadsDir)) {
      if (f !== ".gitkeep") fs.rmSync(path.join(uploadsDir, f), { recursive: true, force: true });
    }
    console.log("Cleared uploads/ directory");
  }
  await mongoose.disconnect();
  console.log("RESET_DB_OK");
})();
