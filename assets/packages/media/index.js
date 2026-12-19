export async function sha16(bytes){
 const buf=await crypto.subtle.digest("SHA-256",bytes);
 return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("").slice(0,16);
}
export function findByHash(manifest,hash){return (manifest?.images||[]).find(i=>i.hash===hash)}
export function findReferences(sources,file,variants=[]){
 const names=[file,...variants.map(v=>typeof v==="string"?v:v.file)].filter(Boolean);
 const hits=[];for(const [name,text] of Object.entries(sources))
   if(names.some(n=>String(text).includes(n)))hits.push(name);return hits;
}
export function parseManifest(text){
 const m=JSON.parse(text);
 if(!m||!Array.isArray(m.images))throw new Error("manifest 结构损坏，已停止写操作");
 return m;
}
