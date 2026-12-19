export async function sha16(bytes){
 const buf=await crypto.subtle.digest("SHA-256",bytes);
 return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("").slice(0,16);
}
export function findByHash(manifest,hash){return (manifest?.images||[]).find(i=>i.hash===hash)}
export function findReferences(sources,file){
 const hits=[];for(const [name,text] of Object.entries(sources))if(String(text).includes(file))hits.push(name);return hits;
}
export function parseManifest(text){
 const m=JSON.parse(text);
 if(!m||!Array.isArray(m.images))throw new Error("manifest 结构损坏，已停止写操作");
 return m;
}
