export const fmtDate=d=>{const x=new Date(d);return isNaN(x)?"":x.toISOString().slice(0,10)};
export const rfc3339=d=>new Date(d).toISOString();
