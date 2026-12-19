// 精准清理 + 预热：只处理受影响 URL。无 Cloudflare 配置时只预热（自然失效兜底）。
import {affectedUrls,prewarmOrder} from "../../../packages/cache/index.js";
const site=process.env.SITE_URL||"https://blog.example.com";
const urls=JSON.parse(process.env.PURGE_URLS||"null")||affectedUrls("publish",{slug:process.env.POST_SLUG||""});
const zone=process.env.CF_ZONE_ID,token=process.env.CF_PURGE_TOKEN;
async function purge(){
 if(!zone||!token){console.log("no CF config, skip purge");return}
 for(let i=0;i<3;i++){
  const r=await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`,
   {method:"POST",headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},
    body:JSON.stringify({files:urls.map(u=>site+u)})});
  if(r.ok){console.log("purged",urls.length,"urls");return}
  console.log("purge retry",i,r.status);await new Promise(s=>setTimeout(s,[5000,15000,45000][i]));
 }
 throw new Error("purge failed after retries");
}
await purge();
for(const u of prewarmOrder(urls)){
 try{const r=await fetch(site+u,{headers:{"user-agent":"SpringIce-Prewarm/2.0"}});console.log("warm",u,r.status,r.headers.get("cf-cache-status")||"")}
 catch(e){console.log("warm fail",u,e.message)}
 await new Promise(s=>setTimeout(s,200));
}
