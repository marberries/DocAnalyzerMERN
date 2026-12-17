exports.dedupeKeywords=(a=[])=>[...new Set((Array.isArray(a)?a:[]).map(x=>String(x||"").trim().toLowerCase()).filter(x=>x.length>1))];
