exports.splitSentences=(t="")=>String(t).replace(/\s+/g," ").trim().split(/(?<=[.!?])\s+/).map(x=>x.trim()).filter(Boolean);
