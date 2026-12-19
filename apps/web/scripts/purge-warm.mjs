// 精准清理 + 预热：受影响 URL 含文章/分类/标签/根列表/索引。无 CF 配置时只预热。
import {affectedUrls,prewarmOrder} from "../../../packages/cache/index.js";
const site=(process.env.SITE_URL||"https://blog.example.com").replace(/\/$/,"");
let urls=JSON.parse(process.env.PURGE_URLS||"null");
if(!urls){
  // 从线上索引推导全部已发布文章的受影响集，确保文章/分类/标签页真清理
  const set=new Set(affectedUrls("theme",{}));
  try{
    const idx=await (await fetch(site+"/data/index.json",{cache:"no-store"})).json();
    for(const p of idx.posts||[])
      for(const u of affectedUrls("publish",{slug:p.slug,categorySlug:p.categorySlug,tagSlugs:p.tagSlugs}))set.add(u);
  }catch(e){console.log("index fetch fail",e.message)}
  for(const u of ["/console.html","/assets/comments.js","/assets/search.js","/assets/theme.css","/assets/theme.js"])set.add(u);
  // 独立图床 manifest 边缘长缓存，上传后靠精准清理+预热及时更新，不等 TTL
  try{
    const cfg=JSON.parse(await (await import("node:fs")).promises.readFile("content/config.json","utf8"));
    if(cfg.media?.manifestUrl){set.add(cfg.media.manifestUrl);set.add(new URL(cfg.media.manifestUrl).origin+"/")}
  }catch(e){console.log("config read fail",e.message)}
  urls=[...set];
}
const abs=u=>u.startsWith("http")?u:site+u;
const zone=process.env.CF_ZONE_ID,token=process.env.CF_PURGE_TOKEN;
async function purge(){
 if(!zone||!token){console.log("no CF config, skip purge");return}
 for(let i=0;i<3;i++){
  const r=await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`,
   {method:"POST",headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},
    body:JSON.stringify({files:urls.map(abs)})});
  const body=await r.text();
  if(r.ok){console.log("purged",urls.length,"urls");return}
  console.log("purge retry",i,r.status,body.slice(0,200));
  await new Promise(s=>setTimeout(s,[5000,15000,45000][i]));
 }
 throw new Error("purge failed after retries");
}
await purge();
for(const u of prewarmOrder(urls)){
 try{const r=await fetch(abs(u),{headers:{"user-agent":"SpringIce-Prewarm/2.0"}});
  console.log("warm",u,r.status,r.headers.get("cf-cache-status")||"")}
 catch(e){console.log("warm fail",u,e.message)}
 await new Promise(s=>setTimeout(s,200));
}
