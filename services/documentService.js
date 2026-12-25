const fs = require('fs');
const path = require('path');
const documentRepository = require('../repositories/documentRepository');
const batchRepository = require('../repositories/batchRepository');
const storageService = require('./storageService');
const {
    decodeFilename,
    repairMojibake,
    fileSizeFormatter,
    extractDocumentLayers,
} = require('./extractionService');
const {
    friendlyAnalysisError,
    requestGeminiAnalysis,
    parseGeminiJson,
} = require('./geminiService');
const {
    AI_CONTEXT_CHAR_LIMIT,
    DEFAULT_CHUNK_OVERLAP,
    DEFAULT_MAX_CHUNKS,
    countOverlappingChunks,
    buildOverlappingChunks,
    computeMergedCharCoverage,
    computeCoveragePct,
    buildLocalSummary,
    extractLocalKeywords,
    inferCategory,
    inferDocumentContext,
    inferContextualMetrics,
    extractDocumentEntities,
    buildStructureUnits,
    detectDocumentAnomalies,
    compareDocumentTexts,
} = require('./localAnalysisService');
const { normalizeDocumentContext } = require('../helpers/documentContext');
const { analyzeReadability } = require('../helpers/textAnalytics');
const { redactSensitiveText } = require('../helpers/piiRedactor');

const BATCH_WARN_BYTES = 12 * 1024 * 1024;

const buildAnalysisInstruction = () => [
    'You are a strict, factual document analysis engine.',
    'Write ALL output fields strictly in English even if the source is in another language.',
    'ANTI-HALLUCINATION RULES:',
    '- Base every claim, date, ID, name, and amount strictly on explicit text.',
    '- Preserve European DD.MM.YYYY dates accurately (11.09.2006 is 11 September 2006).',
    '- Ignore corrupted PDF font-glyph noise and never repeat it in summaries.',
    '- Classify rail/flight tickets as category "General Document".',
    'Return ONLY valid JSON with these exact keys:',
    '{',
    '  "summary": "2-3 sentence executive summary in English",',
    '  "category": "Legal / Contract | Financial Report | Academic / Research | Technical Documentation | General Document",',
    '  "keywords": ["5 to 6 concise lowercase English topic tags"],',
    '  "keyFindings": ["3 concrete factual takeaways in English"],',
    '  "documentContext": "travel_ticket | flight_itinerary | resume_profile | financial_billing | legal_contract | technical_spec | academic_paper | general",',
    '  "contextualMetrics": [{"label":"short label","value":"key figure","unit":"optional unit","kind":"flight|finance|resume|metric"}],',
    '  "ocrText": "Transcribe visible text only if input is an image without extracted text; otherwise empty string"',
    '}',
].join('\n');

const buildChunkInstruction = (index, total, originalName, content) => [
    `Analyze part ${index}/${total} of document "${originalName}".`,
    'Return ONLY valid JSON:',
    '{"summary":"1-2 concise English sentences",',
    '"category":"Legal / Contract | Financial Report | Academic / Research | Technical Documentation | General Document",',
    '"keywords":["up to 4 lowercase English tags"],',
    '"keyFindings":["2 concrete factual takeaways in English"]}',
    '',
    'Part content:',
    content,
].join('\n');

const toPlainLayers = (extractedInput) => {
    if (extractedInput && typeof extractedInput === 'object') {
        const originalText = String(extractedInput.originalText || '');
        const normalizedText = String(extractedInput.normalizedText || '');
        return {
            originalText,
            normalizedText,
            hadReplacementChars: Boolean(extractedInput.hadReplacementChars),
            artifactsRemoved: Boolean(extractedInput.artifactsRemoved),
        };
    }
    const text = String(extractedInput || '');
    return {
        originalText: text,
        normalizedText: text,
        hadReplacementChars: text.includes('\uFFFD'),
        artifactsRemoved: false,
    };
};

const analyzeDocument = async (filePath, mimeType, extractedInput, originalName) => {
    const layers = toPlainLayers(extractedInput);
    const isImageInput = Boolean(mimeType && mimeType.startsWith('image/'));
    let finalText = layers.normalizedText;

    let category = inferCategory(finalText, originalName);
    let documentContext = normalizeDocumentContext(
        inferDocumentContext(`${finalText} ${originalName}`, category)
    );
    let summary = buildLocalSummary(finalText, originalName);
    let keywords = extractLocalKeywords(finalText);
    let keyFindings = [];
    let parsedMetrics = [];
    let aiAnalyzed = false;
    let aiError = '';
    let provider = 'local';

    let totalChunks = 0;
    let succeededChunks = 0;
    let failedChunks = 0;
    let skippedChunks = 0;
    let unprocessedChars = 0;
    let analyzedRanges = [];

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const instruction = buildAnalysisInstruction();

    if (!apiKey) {
        aiError = 'GEMINI_API_KEY is empty in server .env file';
    } else {
        try {
            const { GoogleGenAI } = require('@google/genai');
            const ai = new GoogleGenAI({ apiKey });

            if (isImageInput) {
                totalChunks = 1;
                const absImagePath = path.resolve(filePath);
                if (!fs.existsSync(absImagePath)) {
                    failedChunks = 1;
                    aiError =
                        'Original image file is no longer available on disk for OCR analysis';
                } else {
                    const imgBase64 = fs.readFileSync(absImagePath).toString('base64');
                    const payload = [
                        instruction,
                        { inlineData: { data: imgBase64, mimeType } },
                    ];
                    const rawResponse = await requestGeminiAnalysis(ai, apiKey, payload);
                    const parsed = parseGeminiJson(rawResponse);

                    if (parsed.summary) summary = parsed.summary;
                    if (parsed.category) category = parsed.category;
                    if (parsed.documentContext) {
                        documentContext = normalizeDocumentContext(parsed.documentContext);
                    }
                    if (Array.isArray(parsed.keywords) && parsed.keywords.length > 0) {
                        keywords = parsed.keywords
                            .slice(0, 6)
                            .map((k) => String(k).toLowerCase());
                    }
                    if (Array.isArray(parsed.keyFindings) && parsed.keyFindings.length > 0) {
                        keyFindings = parsed.keyFindings.slice(0, 5);
                    }
                    if (Array.isArray(parsed.contextualMetrics)) {
                        parsedMetrics = parsed.contextualMetrics;
                    }
                    if (!finalText && parsed.ocrText) {
                        finalText = String(parsed.ocrText).trim();
                    }

                    succeededChunks = 1;
                    analyzedRanges = [{ start: 0, end: finalText.length }];
                    aiAnalyzed = true;
                    provider = 'gemini';
                }
            } else if (finalText && finalText.length > 10) {
                const chunks = buildOverlappingChunks(
                    finalText,
                    AI_CONTEXT_CHAR_LIMIT,
                    DEFAULT_CHUNK_OVERLAP,
                    DEFAULT_MAX_CHUNKS
                );
                totalChunks = countOverlappingChunks(
                    finalText,
                    AI_CONTEXT_CHAR_LIMIT,
                    DEFAULT_CHUNK_OVERLAP
                );
                skippedChunks = Math.max(0, totalChunks - chunks.length);
                unprocessedChars = skippedChunks > 0
                    ? Math.max(0, finalText.length - chunks[chunks.length - 1].end)
                    : 0;

                if (chunks.length === 1) {
                    const ch = chunks[0];
                    const payload = `${instruction}\n\nFilename: ${originalName}\nDocument content:\n${ch.content}`;
                    try {
                        const rawResponse = await requestGeminiAnalysis(ai, apiKey, payload);
                        const parsed = parseGeminiJson(rawResponse);

                        if (parsed.summary) summary = parsed.summary;
                        if (parsed.category) category = parsed.category;
                        if (parsed.documentContext) {
                            documentContext = normalizeDocumentContext(parsed.documentContext);
                        }
                        if (Array.isArray(parsed.keywords) && parsed.keywords.length > 0) {
                            keywords = parsed.keywords
                                .slice(0, 6)
                                .map((k) => String(k).toLowerCase());
                        }
                        if (Array.isArray(parsed.keyFindings) && parsed.keyFindings.length > 0) {
                            keyFindings = parsed.keyFindings.slice(0, 5);
                        }
                        if (Array.isArray(parsed.contextualMetrics)) {
                            parsedMetrics = parsed.contextualMetrics;
                        }
                        succeededChunks = 1;
                        analyzedRanges = [{ start: ch.start, end: ch.end }];
                        aiAnalyzed = true;
                        provider = 'gemini';
                    } catch (err) {
                        failedChunks = 1;
                        aiError = friendlyAnalysisError(err);
                    }
                } else {
                    const chunkSummaries = [];
                    const chunkFindings = [];
                    const chunkKeywords = [];

                    for (const ch of chunks) {
                        try {
                            const chunkPrompt = buildChunkInstruction(
                                ch.index,
                                totalChunks,
                                originalName,
                                ch.content
                            );
                            const rawChunk = await requestGeminiAnalysis(
                                ai,
                                apiKey,
                                chunkPrompt
                            );
                            const parsedChunk = parseGeminiJson(rawChunk);

                            if (parsedChunk.summary) {
                                chunkSummaries.push(String(parsedChunk.summary).trim());
                            }
                            if (Array.isArray(parsedChunk.keyFindings)) {
                                for (const finding of parsedChunk.keyFindings) {
                                    const cleanFinding = String(finding || '').trim();
                                    if (cleanFinding && !chunkFindings.includes(cleanFinding)) {
                                        chunkFindings.push(cleanFinding);
                                    }
                                }
                            }
                            if (Array.isArray(parsedChunk.keywords)) {
                                for (const kw of parsedChunk.keywords) {
                                    const norm = String(kw || '').toLowerCase().trim();
                                    if (norm && !chunkKeywords.includes(norm)) {
                                        chunkKeywords.push(norm);
                                    }
                                }
                            }
                            if (parsedChunk.category) {
                                category = parsedChunk.category;
                            }
                            succeededChunks += 1;
                            analyzedRanges.push({ start: ch.start, end: ch.end });
                        } catch (chunkErr) {
                            failedChunks += 1;
                            console.warn(
                                `Chunk ${ch.index}/${chunks.length} analysis failed:`,
                                chunkErr.message
                            );
                        }
                    }

                    if (succeededChunks === 0) {
                        aiAnalyzed = false;
                        aiError = 'All AI chunks failed; local fallback summary was generated.';
                    } else {
                        summary = chunkSummaries.join(' ').slice(0, 900) || summary;
                        keyFindings = chunkFindings.slice(0, 6);
                        if (chunkKeywords.length > 0) {
                            keywords = chunkKeywords.slice(0, 6);
                        }
                        aiAnalyzed = true;
                        provider = 'gemini';

                        try {
                            const reducePrompt = [
                                instruction,
                                '',
                                `Filename: ${originalName}`,
                                'Synthesize from succeeded chunk summaries only:',
                                chunkSummaries.join(' '),
                                'Key points:',
                                chunkFindings.join(' ; '),
                            ].join('\n');
                            const rawReduced = await requestGeminiAnalysis(
                                ai,
                                apiKey,
                                reducePrompt
                            );
                            const reduced = parseGeminiJson(rawReduced);
                            if (reduced.summary) summary = reduced.summary;
                            if (reduced.category) category = reduced.category;
                            if (reduced.documentContext) {
                                documentContext = normalizeDocumentContext(
                                    reduced.documentContext
                                );
                            }
                            if (Array.isArray(reduced.keywords) && reduced.keywords.length > 0) {
                                keywords = reduced.keywords
                                    .slice(0, 6)
                                    .map((k) => String(k).toLowerCase());
                            }
                            if (
                                Array.isArray(reduced.keyFindings) &&
                                reduced.keyFindings.length > 0
                            ) {
                                keyFindings = reduced.keyFindings.slice(0, 5);
                            }
                            if (Array.isArray(reduced.contextualMetrics)) {
                                parsedMetrics = reduced.contextualMetrics;
                            }
                        } catch (reduceErr) {
                            console.warn(
                                'Chunk reduce synthesis fell back to merged chunk outputs:',
                                reduceErr.message
                            );
                        }
                    }
                }
            } else {
                aiError = 'No readable text extracted from file to send to AI';
            }
        } catch (err) {
            aiError = friendlyAnalysisError(err);
        }
    }

    const totalChars = finalText.length;
    const rawAnalyzedChars = aiAnalyzed
        ? computeMergedCharCoverage(analyzedRanges, totalChars)
        : 0;
    const analyzedChars = rawAnalyzedChars;
    const coveragePct = computeCoveragePct(analyzedChars, totalChars);
    const words = finalText ? finalText.split(/\s+/).filter(Boolean) : [];
    const wordCount = words.length;

    const contextualMetrics = inferContextualMetrics(
        finalText,
        category,
        parsedMetrics
    );
    const extractedEntities = extractDocumentEntities(finalText);
    const structureUnits = buildStructureUnits(finalText);
    const anomalies = detectDocumentAnomalies({
        mimeType,
        extractedText: finalText,
        originalText: layers.originalText,
        hadReplacementChars: layers.hadReplacementChars,
        totalChars,
        analyzedChars,
        aiAnalyzed,
        failedChunks,
        skippedChunks,
        unprocessedChars,
    });

    return {
        originalText: layers.originalText,
        normalizedText: finalText,
        extractedText: finalText,
        encodingWarning: layers.hadReplacementChars,
        contentLayers: {
            originalChars: layers.originalText.length,
            normalizedChars: finalText.length,
            aiAnalyzedChars: analyzedChars,
            artifactsRemoved: layers.artifactsRemoved,
        },
        aiAnalysisMeta: {
            totalChunks,
            succeededChunks,
            failedChunks,
            skippedChunks,
            unprocessedChars,
            chunkSize: AI_CONTEXT_CHAR_LIMIT,
            chunkOverlap: DEFAULT_CHUNK_OVERLAP,
            analyzedRanges,
            coveragePct,
            provider,
        },
        summary,
        keyFindings,
        keywords,
        wordCount,
        totalChars,
        analyzedChars,
        anomalies,
        extractedEntities,
        structureUnits,
        documentContext,
        contextualMetrics,
        category,
        aiAnalyzed,
        aiError,
    };
};

const presentDocument = (doc) => {
    if (!doc) return doc;
    const obj = doc.toObject ? doc.toObject() : { ...doc };
    if (obj.fileName) obj.fileName = repairMojibake(obj.fileName);
    obj.documentContext = normalizeDocumentContext(obj.documentContext);
    if (!obj.normalizedText && obj.extractedText) {
        obj.normalizedText = obj.extractedText;
    }
    return obj;
};

const processSingleUpload = async (uploadedFile) => {
    const fileHash = storageService.computeFileHash(uploadedFile.path);
    const existing = await documentRepository.findByFileHash(fileHash);
    if (existing) {
        storageService.safeUnlink(uploadedFile.path);
        return { duplicate: true, document: presentDocument(existing) };
    }

    const decodedName = decodeFilename(uploadedFile.originalname);
    const layers = await extractDocumentLayers(
        uploadedFile.path,
        uploadedFile.mimetype,
        decodedName
    );
    const analysis = await analyzeDocument(
        uploadedFile.path,
        uploadedFile.mimetype,
        layers,
        decodedName
    );

    const saved = await documentRepository.create({
        fileName: decodedName,
        filePath: uploadedFile.path,
        fileType: uploadedFile.mimetype,
        fileSize: fileSizeFormatter(uploadedFile.size, 2),
        fileHash,
        ...analysis,
    });

    return { duplicate: false, document: presentDocument(saved) };
};

const reanalyzeDocument = async (id) => {
    const file = await documentRepository.findById(id);
    if (!file) return null;

    let layers = await extractDocumentLayers(
        file.filePath,
        file.fileType,
        file.fileName
    );
    if (!layers.normalizedText || layers.normalizedText.length < 15) {
        const storedText = file.originalText || file.normalizedText || file.extractedText || '';
        if (storedText) {
            layers = toPlainLayers({
                originalText: file.originalText || storedText,
                normalizedText: file.normalizedText || file.extractedText || storedText,
                hadReplacementChars: Boolean(file.encodingWarning),
                artifactsRemoved: false,
            });
        }
    }

    const analysis = await analyzeDocument(
        file.filePath,
        file.fileType,
        layers,
        file.fileName
    );

    Object.assign(file, analysis);
    const saved = await documentRepository.save(file);
    return presentDocument(saved);
};

const processBatchUpload = async (files, title) => {
    const results = new Array(files.length);
    let cursor = 0;
    const concurrency = Math.min(2, files.length);

    const worker = async () => {
        while (cursor < files.length) {
            const idx = cursor;
            cursor += 1;
            const element = files[idx];
            const decodedName = decodeFilename(element.originalname);
            const layers = await extractDocumentLayers(
                element.path,
                element.mimetype,
                decodedName
            );
            const analysis = await analyzeDocument(
                element.path,
                element.mimetype,
                layers,
                decodedName
            );
            results[idx] = {
                fileName: decodedName,
                filePath: element.path,
                fileType: element.mimetype,
                fileSize: fileSizeFormatter(element.size, 2),
                ...analysis,
            };
        }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    const approxBytes = Buffer.byteLength(JSON.stringify(results), 'utf8');
    if (approxBytes > BATCH_WARN_BYTES) {
        console.warn(
            `Batch payload is ${(approxBytes / 1024 / 1024).toFixed(2)} MB ` +
                '(approaching MongoDB 16 MB BSON limit).'
        );
    }

    const combinedTexts = results.map((item) => `${item.fileName}: ${item.summary}`);
    const saved = await batchRepository.create({
        title: title || 'Document Batch',
        files: results,
        batchSummary: combinedTexts.join(' | ').slice(0, 600),
    });

    return saved;
};

const compareStoredDocuments = async (sourceId, targetId) => {
    const [sourceDoc, targetDoc] = await Promise.all([
        documentRepository.findById(sourceId),
        documentRepository.findById(targetId),
    ]);
    if (!sourceDoc || !targetDoc) return null;

    const loadFullText = async (doc) => {
        if (doc.filePath && !String(doc.fileType || '').startsWith('image/')) {
            const extracted = await extractDocumentLayers(
                doc.filePath,
                doc.fileType,
                doc.fileName
            );
            if (extracted.normalizedText) return extracted.normalizedText;
        }
        return doc.normalizedText || doc.extractedText || '';
    };

    const [sourceText, targetText] = await Promise.all([
        loadFullText(sourceDoc),
        loadFullText(targetDoc),
    ]);

    return {
        source: {
            _id: sourceDoc._id,
            fileName: repairMojibake(sourceDoc.fileName),
            wordCount: sourceDoc.wordCount || 0,
        },
        target: {
            _id: targetDoc._id,
            fileName: repairMojibake(targetDoc.fileName),
            wordCount: targetDoc.wordCount || 0,
        },
        ...compareDocumentTexts(sourceText, targetText),
    };
};

const getAnalyticsForDocument = async (id) => {
    const doc = await documentRepository.findById(id);
    if (!doc) return null;
    const text = doc.normalizedText || doc.extractedText || '';
    return {
        id: doc._id,
        fileName: repairMojibake(doc.fileName),
        ...analyzeReadability(text),
    };
};

const redactDocument = async (id) => {
    const doc = await documentRepository.findById(id);
    if (!doc) return null;
    const text = doc.normalizedText || doc.extractedText || '';
    return {
        id: doc._id,
        fileName: repairMojibake(doc.fileName),
        redactedText: redactSensitiveText(text),
    };
};

const getArchiveStats = async () => {
    const [singleStats, totalBatches] = await Promise.all([
        documentRepository.aggregateStats(),
        batchRepository.count(),
    ]);
    return {
        totalDocuments: singleStats.totalDocuments,
        totalBatches,
        aiAnalyzedCount: singleStats.aiAnalyzedCount,
        localFallbackCount: singleStats.totalDocuments - singleStats.aiAnalyzedCount,
        totalWords: singleStats.totalWords,
        categories: singleStats.categories,
    };
};

const clearWorkspace = async () => {
    await Promise.all([
        documentRepository.deleteAll(),
        batchRepository.deleteAll(),
    ]);
    storageService.clearUploadsDirectory();
};

module.exports = {
    analyzeDocument,
    presentDocument,
    processSingleUpload,
    reanalyzeDocument,
    processBatchUpload,
    compareStoredDocuments,
    getAnalyticsForDocument,
    redactDocument,
    getArchiveStats,
    clearWorkspace,
};
