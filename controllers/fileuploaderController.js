/**
 * Backward-compatible re-export barrel kept after modularizing the backend into
 * documentController, batchController, and exportController.
 */
const documentController = require('./documentController');
const batchController = require('./batchController');
const exportController = require('./exportController');

module.exports = {
    ...documentController,
    ...batchController,
    ...exportController,
};
