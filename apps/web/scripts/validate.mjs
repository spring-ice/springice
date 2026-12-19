import fs from "node:fs";import path from "node:path";
import {parseFrontmatter} from "../../../packages/core/markdown.js";
import {validSlug} from "../../../packages/core/slug.js";
import {validateManifest} from "../../../packages/theme-api/index.js";
import {judgeComment} from "../../../packages/comments/index.js";
const root=process.cwd();let errs=[];
const config=JSON.parse(fs.readFileSync(path.join(root,"content/config.json"),"utf8"));
if(!config.site?.url)errs.push("config.site.url missing");
const manifest=JSON.parse(fs.readFileSync(path.join(root,"media/manifest.json"),"utf8"));
if(!Array.isArray(manifest.images))errs.push("manifest.images not array");
// 独立图床：引用 img 域名 /media/... 查图床仓 manifest，不拿主仓空 manifest 误报。
// 拉不到图床 manifest（离线/缓存）时只警告跳过，不误报；本地相对 /media/ 仍查主仓。
const mediaOrigin=(()=>{try{return new URL(config.media?.baseUrl||"").origin}catch{return ""}})();
let imgManifest=null;
if(config.media?.manifestUrl){
 try{
  const r=await fetch(config.media.manifestUrl,{signal:AbortSignal.timeout(8000),cache:"no-store"});
  if(r.ok)imgManifest=await r.json();
  else console.warn(`warn: img manifest fetch ${r.status}, skip img ref check`);
 }catch(e){console.warn("warn: img manifest unreachable, skip img ref check:",e.message)}
}
const inManifest=(m,file)=>(m?.images||[]).some(i=>i.file===file||(i.variants||[]).some(v=>v.file===file));
const slugs=new Set();
for(const f of fs.readdirSync(path.join(root,"content/posts")).filter(x=>x.endsWith(".md"))){
 const {data,body}=parseFrontmatter(fs.readFileSync(path.join(root,"content/posts",f),"utf8"));
 for(const k of ["id","title","slug","date"])if(!data[k])errs.push(`${f}: missing ${k}`);
 if(data.slug&&!validSlug(data.slug))errs.push(`${f}: bad slug`);
 if(slugs.has(data.slug))errs.push(`${f}: duplicate slug`);slugs.add(data.slug);
 for(const m of body.matchAll(/(https?:\/\/[^\s)"']+?)?\/media\/([\w./-]+)/g)){
   const origin=m[1]?(()=>{try{return new URL(m[1]).origin}catch{return ""}})():"";
   if(origin&&mediaOrigin&&origin===mediaOrigin){
     if(imgManifest&&!inManifest(imgManifest,m[2]))errs.push(`${f}: img media not in img manifest ${m[2]}`);
   }else if(origin){
     // 其他域名外链图不归本站 manifest 管
   }else if(!inManifest(manifest,m[2]))errs.push(`${f}: media not in manifest ${m[2]}`);
 }
 if(data.cover)for(const m of String(data.cover).matchAll(/(https?:\/\/[^\s)"']+?)?\/media\/([\w./-]+)/g)){
   const origin=m[1]?(()=>{try{return new URL(m[1]).origin}catch{return ""}})():"";
   if(origin===mediaOrigin&&imgManifest&&!inManifest(imgManifest,m[2]))errs.push(`${f}: cover not in img manifest ${m[2]}`);
   else if(!origin&&!inManifest(manifest,m[2]))errs.push(`${f}: cover not in manifest ${m[2]}`);
 }
}
for(const t of fs.readdirSync(path.join(root,"themes"))){
 const m=JSON.parse(fs.readFileSync(path.join(root,"themes",t,"theme.json"),"utf8"));
 errs.push(...validateManifest(m).map(e=>`theme ${t}: ${e}`));
}

// 评论仓库校验兜底：公开数据只允许 approved，待审只在 Issues，不进 content/data 成品。
const cdir=path.join(root,"content/comments");
if(fs.existsSync(cdir))for(const f of fs.readdirSync(cdir).filter(x=>x.endsWith(".json"))){
 const d=JSON.parse(fs.readFileSync(path.join(cdir,f),"utf8"));
 for(const c of d.comments||[]){
   if(c.status!=="approved")errs.push(`${f}: non-approved comment ${c.id}`);
   if(c.email||c.emailHash||c.ip)errs.push(`${f}: private field in comment ${c.id}`);
   const v=judgeComment({content:c.content,provider:c.author?.provider||"guest"});
   if(v.status==="rejected")errs.push(`${f}: rejected content published ${c.id}`);
 }
}
if(errs.length){console.error(errs.join("\n"));process.exit(1)}
console.log("validate ok");
