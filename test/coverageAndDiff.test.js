const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
    computeMergedCharCoverage,
    computeCoveragePct,
    countOverlappingChunks,
    buildOverlappingChunks,
    detectDocumentAnomalies,
    compareDocumentTexts,
} = require('../services/localAnalysisService');
const { normalizeDocumentContext } = require('../helpers/documentContext');

describe('AI coverage accuracy, encoding detection, and diff counts', () => {
    test('does not double-count overlaps and excludes failed middle chunk', () => {
        const fullCoverage = computeMergedCharCoverage(
            [
                { start: 0, end: 8000 },
                { start: 7500, end: 15500 },
                { start: 15000, end: 20000 },
            ],
            20000
        );
        assert.equal(fullCoverage, 20000);
        assert.equal(computeCoveragePct(fullCoverage, 20000), 100);

        const partialCoverage = computeMergedCharCoverage(
            [
                { start: 0, end: 8000 },
                { start: 15000, end: 20000 },
            ],
            20000
        );
        assert.equal(partialCoverage, 13000);
        assert.equal(computeCoveragePct(partialCoverage, 20000), 65);
        assert.equal(computeCoveragePct(19999, 20000), 99);
        assert.equal(computeCoveragePct(0, 20000), 0);
    });

    test('reports chunks omitted by the configured AI analysis limit', () => {
        const text = 'x'.repeat(50000);
        const chunks = buildOverlappingChunks(text, 8000, 500, 5);
        const expectedChunks = countOverlappingChunks(text, 8000, 500);

        assert.equal(chunks.length, 5);
        assert.equal(expectedChunks, 7);
        assert.equal(chunks[4].end, 38000);
        assert.equal(text.length - chunks[4].end, 12000);

        const analyzed = computeMergedCharCoverage(
            chunks.map(({ start, end }) => ({ start, end })),
            text.length
        );

        assert.equal(analyzed, 38000);
        assert.equal(computeCoveragePct(analyzed, text.length), 76);
    });

    test('reports encoding warning captured before normalization and failed chunks', () => {
        const anomalies = detectDocumentAnomalies({
            mimeType: 'application/pdf',
            extractedText: 'Clean normalized text without replacement glyph',
            originalText: 'Raw text had \uFFFD glyph',
            hadReplacementChars: true,
            totalChars: 20000,
            analyzedChars: 13000,
            aiAnalyzed: true,
            failedChunks: 1,
        });
        assert.ok(anomalies.some((a) => a.startsWith('CORRUPTED_ENCODING')));
        assert.ok(anomalies.some((a) => a.startsWith('CHUNK_ANALYSIS_FAILED')));
        assert.ok(anomalies.some((a) => a.startsWith('PARTIAL_AI_COVERAGE')));
    });

    test('counts full added and removed lines before slicing diff preview to 25', () => {
        const baseLines = Array.from({ length: 30 }, (_, i) => `old line number ${i + 1}`);
        const targetLines = Array.from({ length: 35 }, (_, i) => `new line number ${i + 1}`);
        const diff = compareDocumentTexts(baseLines.join('\n'), targetLines.join('\n'));

        assert.equal(diff.removedCount, 30);
        assert.equal(diff.addedCount, 35);
        assert.equal(diff.removed.length, 25);
        assert.equal(diff.added.length, 25);
        assert.equal(diff.truncated, true);
    });

    test('maps legacy documentContext strings to canonical identifiers', () => {
        assert.equal(normalizeDocumentContext('travel'), 'travel_ticket');
        assert.equal(normalizeDocumentContext('resume'), 'resume_profile');
        assert.equal(normalizeDocumentContext('financial'), 'financial_billing');
        assert.equal(normalizeDocumentContext('legal'), 'legal_contract');
        assert.equal(normalizeDocumentContext('technical'), 'technical_spec');
        assert.equal(normalizeDocumentContext('academic'), 'academic_paper');
        assert.equal(normalizeDocumentContext('travel_ticket'), 'travel_ticket');
        assert.equal(normalizeDocumentContext('unknown_value'), 'general');
    });
});
