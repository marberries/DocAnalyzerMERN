exports.toIsoDate=s=>{const m=String(s||"").match(/^(\d{2})\.(\d{2})\.(\d{4})$/);return m?m[3]+"-"+m[2]+"-"+m[1]:null;};
