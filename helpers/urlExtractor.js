exports.extractUrls=(t="")=>[...new Set((String(t).match(/https?:\/\/[^\s<>)"',;\]]+/gi)||[]).map(u=>u.replace(/[.!?]+$/,"")))];
