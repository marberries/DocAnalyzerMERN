const mongoose = require('mongoose');

const { Schema } = mongoose;

const structureUnitSchema = new Schema(
    {
        label: String,
        charCount: Number,
        wordCount: Number,
        preview: String,
    },
    { _id: false }
);

const contextualMetricSchema = new Schema(
    {
        label: String,
        value: String,
        unit: String,
        kind: String,
    },
    { _id: false }
);

const analyzedRangeSchema = new Schema(
    {
        start: Number,
        end: Number,
    },
    { _id: false }
);

const contentLayersSchema = new Schema(
    {
        originalChars: { type: Number, default: 0 },
        normalizedChars: { type: Number, default: 0 },
        aiAnalyzedChars: { type: Number, default: 0 },
        artifactsRemoved: { type: Boolean, default: false },
    },
    { _id: false }
);

const aiAnalysisMetaSchema = new Schema(
    {
        totalChunks: { type: Number, default: 0 },
        succeededChunks: { type: Number, default: 0 },
        failedChunks: { type: Number, default: 0 },
        skippedChunks: { type: Number, default: 0 },
        unprocessedChars: { type: Number, default: 0 },
        chunkSize: { type: Number, default: 0 },
        chunkOverlap: { type: Number, default: 0 },
        analyzedRanges: { type: [analyzedRangeSchema], default: [] },
        coveragePct: { type: Number, default: 0 },
        provider: { type: String, default: 'local' },
    },
    { _id: false }
);

const singleFileSchema = new Schema(
    {
        fileName: { type: String, required: true },
        filePath: { type: String, required: true },
        fileType: { type: String, required: true },
        fileSize: { type: String, required: true },
        fileHash: { type: String, index: true },
        originalText: { type: String, default: '' },
        normalizedText: { type: String, default: '' },
        // Mirrors normalizedText for backwards compatibility with existing UI/exports.
        extractedText: { type: String, default: '' },
        encodingWarning: { type: Boolean, default: false },
        contentLayers: { type: contentLayersSchema, default: () => ({}) },
        aiAnalysisMeta: { type: aiAnalysisMetaSchema, default: () => ({}) },
        summary: { type: String, default: '' },
        keyFindings: { type: [String], default: [] },
        keywords: { type: [String], default: [] },
        wordCount: { type: Number, default: 0 },
        totalChars: { type: Number, default: 0 },
        analyzedChars: { type: Number, default: 0 },
        anomalies: { type: [String], default: [] },
        extractedEntities: { type: [String], default: [] },
        structureUnits: { type: [structureUnitSchema], default: [] },
        documentContext: { type: String, default: 'general' },
        contextualMetrics: { type: [contextualMetricSchema], default: [] },
        category: { type: String, default: 'General Document' },
        aiAnalyzed: { type: Boolean, default: false },
        aiError: { type: String, default: '' },
    },
    { timestamps: true }
);

module.exports = mongoose.model('SingleFile', singleFileSchema);
