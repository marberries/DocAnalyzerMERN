exports.sanitizeFilename=(n="doc")=>String(n).replace(/[<>:"/\\|?*]/g,"_").trim()||"doc";
