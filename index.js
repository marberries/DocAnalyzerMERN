require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const mongoose = require('mongoose');
const path = require('path');
const connectDB = require('./database');
const fileRoutes = require('./routes/file-upload-routes');
const { securityHeaders } = require('./middleware/security');
const { version: APP_VERSION } = require('./package.json');

const app = express();
const PORT = process.env.PORT || 5001;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);
const corsOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
app.use(cors(corsOrigins.length ? { origin: corsOrigins } : undefined));
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
        console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startedAt}ms`);
    });
    next();
});

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
const AI_KEY_CACHE_MS = 5 * 60 * 1000;
let aiKeyCache = { valid: null, checkedAt: 0 };
let aiKeyCheckPromise = null;

const refreshAiKeyStatus = () => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
        aiKeyCache = { valid: false, checkedAt: Date.now() };
        return Promise.resolve(false);
    }
    if (aiKeyCheckPromise) return aiKeyCheckPromise;
    aiKeyCheckPromise = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        try {
            const response = await fetch(
                'https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(apiKey),
                { signal: controller.signal }
            );
            aiKeyCache = { valid: response.ok, checkedAt: Date.now() };
        } catch (err) {
            aiKeyCache = { valid: false, checkedAt: Date.now() };
        } finally {
            clearTimeout(timer);
            aiKeyCheckPromise = null;
        }
        return aiKeyCache.valid;
    })();
    return aiKeyCheckPromise;
};

app.get('/api/health', async (req, res) => {
    const aiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    const stale = !aiKeyCache.checkedAt || Date.now() - aiKeyCache.checkedAt >= AI_KEY_CACHE_MS;
    if (req.query.checkAi === 'true' && stale) {
        await refreshAiKeyStatus();
    } else if (aiConfigured && stale) {
        refreshAiKeyStatus();
    }
    res.json({
        status: 'ok',
        version: APP_VERSION,
        database: DB_STATES[mongoose.connection.readyState] || 'unknown',
        aiConfigured,
        aiKeyValid: aiConfigured ? aiKeyCache.valid : false,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString()
    });
});

app.get('/', (req, res) => {
    res.json({
        service: 'DocAnalyzerMERN API',
        version: APP_VERSION,
        status: 'running',
        health: '/api/health'
    });
});

app.use('/api', fileRoutes.routes);

app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

app.use((err, req, res, next) => {
    if (!err) return next();
    if (err instanceof multer.MulterError || err.name === 'MulterError') {
        const message = err.code === 'LIMIT_FILE_SIZE'
            ? 'File is too large. Maximum size is 25 MB.'
            : err.message;
        return res.status(400).json({ error: message });
    }
    console.error('Request failed:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
});

if (require.main === module) {
    connectDB();
    app.listen(PORT, () => {
        console.log(`Server v${APP_VERSION} is listening on http://localhost:${PORT}`);
    });
}

module.exports = app;
