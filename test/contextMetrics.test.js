const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizeExtractedText,
    repairMojibake,
} = require('../services/extractionService');
const {
    inferDocumentContext,
    inferContextualMetrics,
    extractDocumentEntities,
} = require('../services/localAnalysisService');

describe('document context and contextual metrics', () => {
    test('strips PDF glyph artifacts and control characters', () => {
        const cleaned = normalizeExtractedText('Hello\u0000\u0007\u0120World\u0120test');
        assert.equal(cleaned, 'Hello World test');
    });

    test('repairs UTF-8 mojibake in filenames', () => {
        const garbled = Buffer.from('Договор.pdf', 'utf8').toString('latin1');
        assert.equal(repairMojibake(garbled), 'Договор.pdf');
    });

    test('detects travel context for English and Cyrillic keywords', () => {
        const sample =
            'SBB Saver Day Pass CHF 124.00 valid 11.09.2026 booking ref 9482716';
        assert.equal(inferDocumentContext(sample, 'General Document'), 'travel_ticket');
        assert.equal(inferDocumentContext('Мой электронный билет на поезд', ''), 'travel_ticket');
        assert.equal(inferDocumentContext('Авиабилет WAW RZE вылет 10:30', ''), 'flight_itinerary');

        const metrics = inferContextualMetrics(sample, 'General Document', []);
        assert.ok(metrics.some((m) => m.label === 'Ticket Fare' && m.value === 'CHF 124.00'));
        assert.ok(metrics.some((m) => m.label === 'Travel Date' && m.value === '11.09.2026'));
        assert.ok(metrics.some((m) => m.label === 'Reference ID' && m.value === '9482716'));
    });

    test('detects resume context, extracts contacts, and filters fraternity labels', () => {
        const resumeText =
            'Резюме: опыт работы в Node.js. Email: dev@example.com Phone: +48 512 345 678';
        assert.equal(inferDocumentContext(resumeText, ''), 'resume_profile');

        const filtered = inferContextualMetrics(resumeText, 'resume_profile', [
            { label: 'Fraternity Chapter', value: 'Alpha Beta', unit: 'org', kind: 'resume' },
            { label: 'Email', value: 'dev@example.com', unit: 'contact', kind: 'resume' },
        ]);
        assert.equal(filtered.length, 1);
        assert.equal(filtered[0].label, 'Email');
    });

    test('handles empty text safely', () => {
        assert.equal(normalizeExtractedText('   \n\t  '), '');
        const metrics = inferContextualMetrics('', 'general', []);
        assert.deepEqual(metrics, []);
    });

    test('extracts clean dates and currency amounts without trailing punctuation', () => {
        const entities = extractDocumentEntities(
            'Invoice dated 2026-05-14, total EUR 450.00; balance $120.50, fare CHF 124.00; due 15/06/2026. '
        );
        assert.ok(entities.includes('EUR 450.00'));
        assert.ok(entities.includes('$120.50'));
        assert.ok(entities.includes('CHF 124.00'));
        assert.ok(
            !entities.some((e) => e.endsWith(',') || e.endsWith(';') || e.endsWith(' '))
        );
    });
});
