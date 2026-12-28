const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeReadability } = require('../helpers/textAnalytics');

test('computes lexical diversity and bigrams', () => {
    const result = analyzeReadability(
        'Contract terms apply. Contract terms bind parties.'
    );
    assert.equal(result.words, 7);
    assert.equal(result.sentences, 2);
    assert.equal(result.topBigrams[0].phrase, 'contract terms');
});
