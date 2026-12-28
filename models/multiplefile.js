const mongoose = require('mongoose');

const { Schema } = mongoose;

const multipleFileSchema = new Schema(
    {
        title: { type: String, required: true },
        files: { type: [Object], default: [] },
        batchSummary: { type: String, default: '' },
    },
    { timestamps: true }
);

module.exports = mongoose.model('MultipleFile', multipleFileSchema);
