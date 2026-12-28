require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const path = require('path');
const pkg = require('./package.json');
const connectDB = require('./database');
const fileRoutes = require('./routes/file-upload-routes');
const { securityHeaders } = require('./middleware/security');
const { checkAiKey } = require('./services/geminiService');

const app = express();
const PORT = process.env.PORT || 5001;
const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);

const allowedOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

app.use(
    cors(
        allowedOrigins.length > 0
            ? {
                  origin: (origin, callback) => {
                      if (!origin || allowedOrigins.includes(origin)) {
                          return callback(null, true);
                      }
                      const err = new Error('Origin not allowed by CORS');
                      err.status = 403;
                      return callback(err);
                  },
              }
            : undefined
    )
);

app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
        console.log(
            `${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startedAt}ms`
        );
    });
    next();
});

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.get('/api/health', async (req, res) => {
    const database = DB_STATES[mongoose.connection.readyState] || 'unknown';
    const aiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const force = req.query.checkAi === 'true';
    const aiKeyValid = aiConfigured ? await checkAiKey({ force }) : false;

    res.status(200).json({
        status: 'ok',
        version: pkg.version,
        database,
        aiConfigured,
        aiKeyValid,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
    });
});

app.get('/', (req, res) => {
    res.json({
        service: 'DocAnalyzerMERN API',
        version: pkg.version,
        status: 'running',
        health: '/api/health',
    });
});

app.use('/api', fileRoutes);

app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

app.use((err, req, res, next) => {
    if (!err) return next();
    if (err.name === 'MulterError') {
        const message =
            err.code === 'LIMIT_FILE_SIZE'
                ? 'File is too large. Maximum size is 25 MB.'
                : err.message;
        return res.status(400).json({ error: message });
    }
    const status = err.status || 500;
    if (status >= 500) {
        console.error('Request failed:', err);
    }
    return res.status(status).json({ error: err.message || 'Internal server error' });
});

if (require.main === module) {
    connectDB();
    app.listen(PORT, () => {
        console.log(`Server v${pkg.version} is listening on http://localhost:${PORT}`);
    });
}

module.exports = app;
