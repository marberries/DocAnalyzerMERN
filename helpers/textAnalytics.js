exports.analyzeReadability = (text = '') => {
    const source = String(text);
    const words = source.trim().split(/\s+/).filter(Boolean);
    const sentences = Math.max(
        1,
        source.split(/[.!?]+/).filter((part) => part.trim()).length
    );
    const uniqueWords = new Set(
        words
            .map((word) => word.toLowerCase().replace(/[^a-zа-яё0-9]/gi, ''))
            .filter(Boolean)
    );

    const bigramCounts = {};
    for (let i = 0; i < words.length - 1; i += 1) {
        const key = `${words[i]} ${words[i + 1]}`.toLowerCase();
        bigramCounts[key] = (bigramCounts[key] || 0) + 1;
    }

    const topBigrams = Object.entries(bigramCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([phrase, count]) => ({ phrase, count }));

    return {
        words: words.length,
        sentences,
        avgSentenceLen: +(words.length / sentences).toFixed(1),
        lexicalDiversity: words.length
            ? +((uniqueWords.size / words.length) * 100).toFixed(1)
            : 0,
        topBigrams,
    };
};
