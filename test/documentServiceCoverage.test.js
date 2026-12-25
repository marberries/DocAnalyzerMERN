const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyzeDocument } = require('../services/documentService');

const withApiKey = async (value, callback) => {
    const previous = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = value;
    try {
        return await callback();
    } finally {
        if (previous === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previous;
    }
};

const response = JSON.stringify({
    summary: 'Test summary',
    category: 'General Document',
    keywords: ['test'],
    keyFindings: ['Test finding'],
});

test('records zero AI coverage and all text as unprocessed when no key is configured', async () => {
    let called = false;
    const result = await withApiKey('', () => analyzeDocument(
        '',
        'text/plain',
        { originalText: 'Local fallback text', normalizedText: 'Local fallback text' },
        'local.txt',
        async () => { called = true; return response; }
    ));

    assert.equal(called, false);
    assert.equal(result.aiAnalysisMeta.provider, 'local');
    assert.equal(result.aiAnalysisMeta.totalChunks, 0);
    assert.equal(result.aiAnalysisMeta.succeededChunks, 0);
    assert.equal(result.aiAnalysisMeta.failedChunks, 0);
    assert.equal(result.aiAnalysisMeta.skippedChunks, 0);
    assert.equal(result.analyzedChars, 0);
    assert.equal(result.aiAnalysisMeta.unprocessedChars, 'Local fallback text'.length);
    assert.equal(result.aiAnalysisMeta.coveragePct, 0);
    assert.match(result.aiError, /GEMINI_API_KEY is empty/);
});

test('counts failed chunk characters as unprocessed while retaining successful ranges', async () => {
    const content = 'x'.repeat(10_000);
    const result = await withApiKey('test-key', () => analyzeDocument(
        '',
        'text/plain',
        { originalText: content, normalizedText: content },
        'partial.txt',
        async (_ai, _key, payload) => {
            if (String(payload).includes('Analyze part 2/2')) throw new Error('test provider failure');
            return response;
        }
    ));

    assert.equal(result.aiAnalysisMeta.totalChunks, 2);
    assert.equal(result.aiAnalysisMeta.succeededChunks, 1);
    assert.equal(result.aiAnalysisMeta.failedChunks, 1);
    assert.equal(result.aiAnalysisMeta.skippedChunks, 0);
    assert.equal(result.analyzedChars, 8_000);
    assert.equal(result.aiAnalysisMeta.unprocessedChars, 2_000);
    assert.equal(result.aiAnalysisMeta.coveragePct, 80);
    assert.equal(result.aiAnalysisMeta.analyzedRanges.length, 1);
    assert.equal(result.aiAnalyzed, true);
});

test('records required, submitted, skipped, and uncovered chunks after the analysis cap', async () => {
    const content = 'x'.repeat(50_000);
    const result = await withApiKey('test-key', () => analyzeDocument(
        '',
        'text/plain',
        { originalText: content, normalizedText: content },
        'capped.txt',
        async () => response
    ));

    assert.equal(result.aiAnalysisMeta.totalChunks, 7);
    assert.equal(result.aiAnalysisMeta.succeededChunks, 5);
    assert.equal(result.aiAnalysisMeta.failedChunks, 0);
    assert.equal(result.aiAnalysisMeta.skippedChunks, 2);
    assert.equal(result.analyzedChars, 38_000);
    assert.equal(result.aiAnalysisMeta.unprocessedChars, 12_000);
    assert.equal(result.aiAnalysisMeta.coveragePct, 76);
});

test('reports zero text without calling the AI provider', async () => {
    let called = false;
    const result = await withApiKey('test-key', () => analyzeDocument(
        '',
        'text/plain',
        { originalText: '', normalizedText: '' },
        'empty.txt',
        async () => { called = true; return response; }
    ));

    assert.equal(called, false);
    assert.equal(result.aiAnalysisMeta.totalChunks, 0);
    assert.equal(result.aiAnalysisMeta.failedChunks, 0);
    assert.equal(result.aiAnalysisMeta.unprocessedChars, 0);
    assert.equal(result.aiAnalysisMeta.coveragePct, 0);
    assert.match(result.aiError, /No readable text extracted/);
});
