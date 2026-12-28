const SingleFile = require('../models/singlefile');

const findById = (id) => SingleFile.findById(id);

const findByFileHash = (fileHash) => SingleFile.findOne({ fileHash });

const findAll = (filter = {}, { compact = false } = {}) => {
    let query = SingleFile.find(filter).sort({ createdAt: -1 });
    if (compact) {
        query = query.select('-extractedText -originalText -normalizedText');
    }
    return query;
};

const create = (payload) => new SingleFile(payload).save();

const save = (document) => document.save();

const deleteById = (id) => SingleFile.findByIdAndDelete(id);

const deleteAll = () => SingleFile.deleteMany({});

const count = (filter = {}) => SingleFile.countDocuments(filter);

const aggregateStats = async () => {
    const [totalDocuments, aiAnalyzedCount, wordAgg, categoryBreakdown] =
        await Promise.all([
            SingleFile.countDocuments(),
            SingleFile.countDocuments({ aiAnalyzed: true }),
            SingleFile.aggregate([
                { $group: { _id: null, totalWords: { $sum: '$wordCount' } } },
            ]),
            SingleFile.aggregate([
                { $group: { _id: '$category', count: { $sum: 1 } } },
                { $sort: { count: -1 } },
            ]),
        ]);

    return {
        totalDocuments,
        aiAnalyzedCount,
        totalWords: wordAgg[0] ? wordAgg[0].totalWords : 0,
        categories: categoryBreakdown.map((item) => ({
            category: item._id || 'General Document',
            count: item.count,
        })),
    };
};

module.exports = {
    findById,
    findByFileHash,
    findAll,
    create,
    save,
    deleteById,
    deleteAll,
    count,
    aggregateStats,
};
