exports.getPagination=(p=1,l=20)=>{const page=Math.max(1,parseInt(p,10)||1),limit=Math.min(100,Math.max(1,parseInt(l,10)||20));return{page,limit,skip:(page-1)*limit};};
