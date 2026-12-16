const { getDocumentAnalytics, redactDocumentById, getHealthDetails } = require("../controllers/fileuploaderController");
const { clearAllDocuments } = require("../controllers/fileuploaderController");
const { aiRateLimiter } = require("../middleware/security");
const express = require("express");
const { upload } = require("../helpers/filehelper");
const {
    singleFileUpload,
    reanalyzeSingleFile,
    multipleFileUpload,
    getallSingleFiles,
    getallMultipleFiles,
    deleteSingleFile,
    deleteMultipleFile,
    getSingleFileById,
    exportSingleFile,
    exportMultipleFile,
    compareDocuments,
    getStats
} = require("../controllers/fileuploaderController");

const router = express.Router();

router.get("/stats", getStats);
router.post("/singleFile", aiRateLimiter, upload.single("file"), singleFileUpload);
router.post("/reanalyze/:id", aiRateLimiter, reanalyzeSingleFile);
router.post("/compare", compareDocuments);
router.post("/multipleFiles", aiRateLimiter, upload.array("files"), multipleFileUpload);
router.get("/getSingleFiles", getallSingleFiles);
router.get("/getMultipleFiles", getallMultipleFiles);
router.get("/singleFile/:id/export", exportSingleFile);
router.get("/multipleFiles/:id/export", exportMultipleFile);
router.get("/singleFile/:id", getSingleFileById);
router.get("/singleFile/:id/analytics", getDocumentAnalytics);
router.post("/singleFile/:id/redact", redactDocumentById);
router.get("/health/details", getHealthDetails);
router.delete("/clearAll", clearAllDocuments);
router.delete("/multipleFiles/:id", deleteMultipleFile);
router.delete("/:id", deleteSingleFile);

module.exports = {
    routes: router
};
