import fs from "node:fs";import path from "node:path";import crypto from "node:crypto";
import {parseFrontmatter} from "../../../packages/core/markdown.js";
import {buildSite} from "../../../packages/core/pages.js";
const root=process.cwd(),out=path.join(root,process.argv[2]||"dist");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const config=JSON.parse(read("content/config.json"));
const themeName=config.theme?.name||"default";
const tplDir=`themes/${themeName}/templates`;
const templates={};for(const f of fs.readdirSync(path.join(root,tplDir)))templates[f.replace(".html","")]=read(`${tplDir}/${f}`);
const theme={templates,css:read(`themes/${themeName}/assets/theme.css`),js:read(`themes/${themeName}/assets/theme.js`)};
const loadDir=dir=>fs.existsSync(path.join(root,dir))?fs.readdirSync(path.join(root,dir)).filter(f=>f.endsWith(".md")).map(f=>parseFrontmatter(read(`${dir}/${f}`))):[];
const posts=loadDir("content/posts"),pages=loadDir("content/pages");
const commentsBySlug={};const cdir=path.join(root,"content/comments");
if(fs.existsSync(cdir))for(const f of fs.readdirSync(cdir))if(f.endsWith(".json"))commentsBySlug[f.replace(".json","")]=JSON.parse(read(`content/comments/${f}`));
const manifest=JSON.parse(read("media/manifest.json"));
const version=crypto.createHash("sha256").update(theme.css+theme.js).digest("hex").slice(0,8);
const {files}=buildSite({config,posts,pages,commentsBySlug,manifest,theme,assetVersion:version});
fs.rmSync(out,{recursive:true,force:true});
for(const [p,c] of files){const f=path.join(out,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,c)}
const copy=(src,dst)=>{const s=path.join(root,src),d=path.join(out,dst);if(!fs.existsSync(s))return;
 fs.mkdirSync(path.dirname(d),{recursive:true});fs.cpSync(s,d,{recursive:true})};
copy("apps/web/src/comments.js","assets/comments.js");
copy("apps/web/src/search.js","assets/search.js");
copy("apps/console","assets/console");
for(const p of ["core","theme-api","comments","media","cache"])copy(`packages/${p}`,`assets/packages/${p}`);
copy("media","media");
const host=new URL(config.site.url).hostname;
fs.writeFileSync(path.join(out,"CNAME"),host+"\n");
const runtime=JSON.stringify({broker:config.broker?.url||"",repo:config.repo||"",site:config.site.url});
fs.writeFileSync(path.join(out,"console.html"),`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>SpringIce Console</title><link rel="stylesheet" href="/assets/console/console.css">
<script>window.__SPRINGICE__=${runtime}</script>
<script type="importmap">{"imports":{"@springice/core/":"/assets/packages/core/","@springice/comments/":"/assets/packages/comments/","@springice/media/":"/assets/packages/media/","@springice/cache/":"/assets/packages/cache/","@springice/theme-api/":"/assets/packages/theme-api/"}}</script>
</head><body><div id="app"></div><script type="module" src="/assets/console/js/main.js"></script></body></html>\n`);
console.log(`built ${files.size} files -> ${out} (theme=${themeName}, assets v=${version})`);
