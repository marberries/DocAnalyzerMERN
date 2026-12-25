const MultipleFile = require('../models/multiplefile');

const findById = (id) => MultipleFile.findById(id);

const findAll = () => MultipleFile.find().sort({ createdAt: -1 });

const create = (payload) => new MultipleFile(payload).save();

const deleteById = (id) => MultipleFile.findByIdAndDelete(id);

const deleteAll = () => MultipleFile.deleteMany({});

const count = () => MultipleFile.countDocuments();

module.exports = {
    findById,
    findAll,
    create,
    deleteById,
    deleteAll,
    count,
};
