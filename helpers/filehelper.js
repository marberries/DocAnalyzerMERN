const fs = require("fs");
const multer = require("multer");
const path = require("path");

const UPLOAD_DIR = "uploads";
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_TYPES = new Set([
    "application/pdf",
    "text/plain",
    "text/markdown",
    "text/csv",
    "application/json",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/png",
    "image/jpg",
    "image/jpeg"
]);

const ALLOWED_EXTENSIONS = new Set([
    ".pdf", ".txt", ".md", ".csv", ".json", ".docx", ".png", ".jpg", ".jpeg"
]);

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, UPLOAD_DIR);
    },
    filename: (req, file, cb) => {
        const safeName = path.basename(file.originalname || "file").replace(/[^a-zA-Z0-9._ -]/g, "_");
        cb(null, new Date().toISOString().replace(/:/g, "-") + "-" + safeName);
    }
});

const filefilter = (req, file, cb) => {
    const mime = (file.mimetype || "").toLowerCase();
    const ext = path.extname(file.originalname || "").toLowerCase();
    const isGenericMime = !mime || mime === "application/octet-stream";

    if (ALLOWED_TYPES.has(mime) || (isGenericMime && ALLOWED_EXTENSIONS.has(ext))) {
        cb(null, true);
    } else {
        cb(new multer.MulterError("LIMIT_UNEXPECTED_FILE", `Unsupported file type: ${mime || ext || "unknown"}`));
    }
};

const upload = multer({
    storage: storage,
    fileFilter: filefilter,
    limits: { fileSize: 25 * 1024 * 1024, files: 20 }
});

module.exports = { upload };
