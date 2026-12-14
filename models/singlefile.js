const mongoose = require('mongoose');

const Schema = mongoose.Schema;

const singleFileSchema = new Schema({
    fileName: {
        type: String,
        required: true
    },
    filePath: {
        type: String,
        required: true
    },
    fileType: {
        type: String,
        required: true
    },
    fileSize: {
        type: String,
        required: true
    },
    fileHash: {
        type: String,
        index: true
    },
    extractedText: {
        type: String,
        default: ''
    },
    summary: {
        type: String,
        default: ''
    },
    keyFindings: {
        type: [String],
        default: []
    },
    keywords: {
        type: [String],
        default: []
    },
    wordCount: {
        type: Number,
        default: 0
    },
    totalChars: {
        type: Number,
        default: 0
    },
    analyzedChars: {
        type: Number,
        default: 0
    },
    anomalies: {
        type: [String],
        default: []
    },
    extractedEntities: {
        type: [String],
        default: []
    },
    structureUnits: {
        type: [{
            label: String,
            charCount: Number,
            wordCount: Number,
            preview: String
        }],
        default: []
    },
    documentContext: {
        type: String,
        default: 'general'
    },
    contextualMetrics: {
        type: [{
            label: String,
            value: String,
            unit: String,
            kind: String
        }],
        default: []
    },
    category: {
        type: String,
        default: 'General Document'
    },
    aiAnalyzed: {
        type: Boolean,
        default: false
    },
    aiError: {
        type: String,
        default: ''
    }
}, { timestamps: true });

module.exports = mongoose.model('SingleFile', singleFileSchema);
