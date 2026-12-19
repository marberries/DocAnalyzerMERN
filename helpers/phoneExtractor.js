exports.extractPhones=(t="")=>{const m=String(t).match(/\+?\d[\d\s()-]{6,}\d/g)||[];return[...new Set(m.map(p=>p.replace(/[^\d+]/g,"")).filter(p=>p.replace(/\D/g,"").length>=7))];};
