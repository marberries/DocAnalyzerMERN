exports.safeJsonParse=(raw,fb=null)=>{try{return{ok:true,value:JSON.parse(String(raw))};}catch(e){return{ok:false,value:fb,error:e.message};}};
