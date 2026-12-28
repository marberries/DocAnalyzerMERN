const DEFAULT_MODEL_PRIORITY = [
    'gemini-3.6-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.7-flash',
];

const MODEL_PRIORITY = process.env.GEMINI_MODELS
    ? process.env.GEMINI_MODELS.split(',').map((m) => m.trim()).filter(Boolean)
    : DEFAULT_MODEL_PRIORITY;

const MODEL_CACHE_TTL_MS = 30 * 60 * 1000;
const CALL_TIMEOUT_MS = 20000;
const CHAIN_BUDGET_MS = 45000;
const DISCOVERY_TIMEOUT_MS = 6000;
const AI_KEY_CACHE_MS = 5 * 60 * 1000;

const EXCLUDED_MODEL_PATTERN = new RegExp(
    '(tts|image|embedding|audio|veo|imagen|robotics|computer-use|' +
        'deep-research|lyria|antigravity|nano-banana|transcribe|omni)',
    'i'
);

let cachedGeminiModel = null;
let discoveredModels = null;
let discoveredAt = 0;
const modelBlockedUntil = new Map();
let aiKeyCache = { valid: null, checkedAt: 0 };

const isModelBlocked = (model) => {
    const until = modelBlockedUntil.get(model);
    if (!until) return false;
    if (Date.now() >= until) {
        modelBlockedUntil.delete(model);
        return false;
    }
    return true;
};

const blockModelFor = (model, delayMs) => {
    modelBlockedUntil.set(model, Date.now() + delayMs);
};

const describeGeminiError = (err) => {
    if (!err) return 'Unknown Gemini error';
    return String(err.message || err.status || err);
};

const blockDelayFor = (err) => {
    const description = describeGeminiError(err);
    if (/RESOURCE_EXHAUSTED|quota|429/i.test(description)) {
        return 10 * 60 * 1000;
    }
    if (/NOT_FOUND|not found|no longer available|404/i.test(description)) {
        return 6 * 60 * 60 * 1000;
    }
    return 60 * 1000;
};

const withTimeout = (promise, ms, label) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new Error(`${label} timed out after ${ms} ms`));
        }, ms);
        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (error) => {
                clearTimeout(timer);
                reject(error);
            }
        );
    });

const friendlyAnalysisError = (err) => {
    const description = describeGeminiError(err);
    if (/RESOURCE_EXHAUSTED|quota/i.test(description)) {
        return (
            'Gemini quota limit reached, so a local summary was generated. ' +
            'Try again later or use another API key.'
        );
    }
    if (/UNAVAILABLE|high demand/i.test(description)) {
        return (
            'Gemini is temporarily overloaded, so a local summary was generated. ' +
            'Try again shortly.'
        );
    }
    if (/timed out/i.test(description)) {
        return (
            'Gemini did not answer in time, so a local summary was generated. ' +
            'Try again shortly.'
        );
    }
    return description.slice(0, 300);
};

const scoreModelName = (name) => {
    let score = 0;
    if (/^gemini-\d+(?:\.\d+)?-flash$/.test(name)) score += 100;
    else if (/^gemini-\d+(?:\.\d+)?-flash-lite$/.test(name)) score += 60;
    else if (/^gemini-\d+(?:\.\d+)?-flash-preview$/.test(name)) score += 40;
    else if (/^gemini-\d+(?:\.\d+)?-pro/.test(name)) score += 10;

    const version = name.match(/gemini-(\d+(?:\.\d+)?)/);
    if (version) score += parseFloat(version[1]);
    return score;
};

const discoverTextModels = async (apiKey) => {
    if (discoveredModels && Date.now() - discoveredAt < MODEL_CACHE_TTL_MS) {
        return discoveredModels;
    }
    try {
        const url =
            'https://generativelanguage.googleapis.com/v1beta/models?key=' +
            encodeURIComponent(apiKey);
        const listRes = await withTimeout(
            fetch(url),
            DISCOVERY_TIMEOUT_MS,
            'Model discovery'
        );
        if (!listRes.ok) return discoveredModels || [];
        const listData = await withTimeout(
            listRes.json(),
            DISCOVERY_TIMEOUT_MS,
            'Model discovery JSON'
        );
        const names = (listData.models || [])
            .filter(
                (model) =>
                    Array.isArray(model.supportedGenerationMethods) &&
                    model.supportedGenerationMethods.includes('generateContent') &&
                    model.name &&
                    !EXCLUDED_MODEL_PATTERN.test(model.name)
            )
            .map((model) => model.name.replace(/^models\//, ''))
            .sort((a, b) => scoreModelName(b) - scoreModelName(a));

        discoveredModels = names;
        discoveredAt = Date.now();
        return names;
    } catch (err) {
        console.error('Gemini model discovery failed:', describeGeminiError(err));
        return discoveredModels || [];
    }
};

const generateOnce = async (ai, modelName, contentsPayload) => {
    const response = await withTimeout(
        ai.models.generateContent({
            model: modelName,
            contents: contentsPayload,
            config: { responseMimeType: 'application/json' },
        }),
        CALL_TIMEOUT_MS,
        modelName
    );
    if (!response || !response.text) {
        throw new Error(`${modelName} returned an empty response`);
    }
    return response.text;
};

const requestGeminiAnalysis = async (ai, apiKey, contentsPayload) => {
    const startedAt = Date.now();
    const candidates = [];

    if (cachedGeminiModel) candidates.push(cachedGeminiModel);
    for (const model of MODEL_PRIORITY) {
        if (!candidates.includes(model)) candidates.push(model);
    }

    let lastError = null;

    const attempt = async (model) => {
        try {
            const text = await generateOnce(ai, model, contentsPayload);
            if (text) {
                cachedGeminiModel = model;
                modelBlockedUntil.delete(model);
                const elapsed = Date.now() - startedAt;
                console.log(
                    `Gemini analysis succeeded with model: ${model} in ${elapsed} ms`
                );
                return text;
            }
        } catch (err) {
            lastError = err;
            blockModelFor(model, blockDelayFor(err));
            if (cachedGeminiModel === model) cachedGeminiModel = null;
            console.warn(
                `Gemini model ${model} failed: ${describeGeminiError(err).slice(0, 140)}`
            );
        }
        return null;
    };

    for (const model of candidates) {
        if (Date.now() - startedAt > CHAIN_BUDGET_MS) break;
        if (isModelBlocked(model)) continue;
        const text = await attempt(model);
        if (text) return text;
    }

    if (Date.now() - startedAt < CHAIN_BUDGET_MS) {
        const discovered = await discoverTextModels(apiKey);
        for (const model of discovered) {
            if (candidates.includes(model) || isModelBlocked(model)) continue;
            if (Date.now() - startedAt > CHAIN_BUDGET_MS) break;
            const text = await attempt(model);
            if (text) return text;
        }
    }

    throw lastError || new Error('No compatible Gemini model responded');
};

const parseGeminiJson = (rawText) => {
    const cleaned = String(rawText || '')
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
    return JSON.parse(cleaned);
};

const checkAiKey = async ({ force = false } = {}) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) return false;
    if (!force && aiKeyCache.checkedAt && Date.now() - aiKeyCache.checkedAt < AI_KEY_CACHE_MS) {
        return aiKeyCache.valid;
    }
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        const url =
            'https://generativelanguage.googleapis.com/v1beta/models?key=' +
            encodeURIComponent(apiKey);
        const response = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);
        aiKeyCache = { valid: response.ok, checkedAt: Date.now() };
    } catch (_) {
        aiKeyCache = { valid: false, checkedAt: Date.now() };
    }
    return aiKeyCache.valid;
};

module.exports = {
    MODEL_PRIORITY,
    CALL_TIMEOUT_MS,
    CHAIN_BUDGET_MS,
    describeGeminiError,
    friendlyAnalysisError,
    requestGeminiAnalysis,
    parseGeminiJson,
    checkAiKey,
};
