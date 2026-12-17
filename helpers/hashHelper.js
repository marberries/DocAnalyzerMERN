const crypto=require("crypto");exports.sha256Hex=(v="")=>crypto.createHash("sha256").update(v).digest("hex");
