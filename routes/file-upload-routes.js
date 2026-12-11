const express = require("express");
const { upload } = require("../helpers/filehelper");
const {
    singleFileUpload,
    reanalyzeSingleFile,
    multipleFileUpload,
    getallSingleFiles,
    getallMultipleFiles,
    deleteSingleFile,
    deleteMultipleFile
} = require("../controllers/fileuploaderController");

const router = express.Router();

router.post("/singleFile", upload.single("file"), singleFileUpload);
router.post("/reanalyze/:id", reanalyzeSingleFile);
router.post("/multipleFiles", upload.array("files"), multipleFileUpload);
router.get("/getSingleFiles", getallSingleFiles);
router.get("/getMultipleFiles", getallMultipleFiles);
router.delete("/multipleFiles/:id", deleteMultipleFile);
router.delete("/:id", deleteSingleFile);

module.exports = {
    routes: router
};
