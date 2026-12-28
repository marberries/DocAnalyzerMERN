const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOADS_DIR = path.resolve(__dirname, '..', 'uploads');

const computeFileHash = (filePath) => {
    const buffer = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(buffer).digest('hex');
};

const resolveUploadPath = (filePath) => {
    if (!filePath) return null;
    const resolved = path.resolve(filePath);
    const uploadsPrefix = UPLOADS_DIR + path.sep;
    if (resolved !== UPLOADS_DIR && !resolved.startsWith(uploadsPrefix)) {
        return null;
    }
    return resolved;
};

const safeUnlink = (filePath) => {
    if (!filePath) return false;
    try {
        const absolutePath = path.resolve(filePath);
        if (fs.existsSync(absolutePath)) {
            fs.unlinkSync(absolutePath);
            return true;
        }
    } catch (err) {
        console.warn('Disk cleanup skipped during delete:', err.message);
    }
    return false;
};

const safeUnlinkMany = (files) => {
    if (!Array.isArray(files)) return;
    for (const item of files) {
        if (item && (item.path || item.filePath)) {
            safeUnlink(item.path || item.filePath);
        }
    }
};

const clearUploadsDirectory = () => {
    if (!fs.existsSync(UPLOADS_DIR)) return;
    for (const entry of fs.readdirSync(UPLOADS_DIR)) {
        if (entry === '.gitkeep') continue;
        try {
            fs.rmSync(path.join(UPLOADS_DIR, entry), {
                recursive: true,
                force: true,
            });
        } catch (err) {
            console.warn('Failed to remove upload entry:', entry, err.message);
        }
    }
};

module.exports = {
    UPLOADS_DIR,
    computeFileHash,
    resolveUploadPath,
    safeUnlink,
    safeUnlinkMany,
    clearUploadsDirectory,
};
