const mongoose = require('mongoose');

mongoose.set('strictQuery', false);
mongoose.set('bufferTimeoutMS', 5000);

const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 30000;
let retryTimer = null;

const connectDB = async (attempt = 1) => {
  const mongoUri = (process.env.MONGO_URI || '').trim();
  if (!mongoUri) {
    console.error('MongoDB configuration error: MONGO_URI is not set. Check your .env file.');
    return;
  }
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log('Connected to MongoDB...');
  } catch (err) {
    const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * attempt);
    console.error(`MongoDB connection error (attempt ${attempt}): ${err.message}. Retrying in ${delay / 1000}s...`);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => connectDB(attempt + 1), delay);
  }
};

mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB disconnected; waiting for the driver to reconnect...');
});

mongoose.connection.on('reconnected', () => {
  console.log('MongoDB reconnected.');
});

module.exports = () => connectDB();
