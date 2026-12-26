import {parseFrontmatter,renderMarkdown,esc} from "@springice/core/markdown.js";
import {buildSite} from "@springice/core/pages.js";
import {slugify} from "@springice/core/slug.js";
import {sha16,findByHash,findReferences,parseManifest} from "@springice/media/index.js";
import {affectedUrls} from "@springice/cache/index.js";

const RT=window.__SPRINGICE__||{broker:"",repo:"",site:location.origin};
const app=document.getElementById("app");
let token=sessionStorage.getItem("si_token")||"";
let authError="";
const hash=new URLSearchParams(location.hash.slice(1));
if(hash.get("token")){token=hash.get("token");sessionStorage.setItem("si_token",token);
 sessionStorage.setItem("si_provider",hash.get("provider")||"github");
 if(hash.get("name"))sessionStorage.setItem("si_name",hash.get("name"));
 history.replaceState(null,"",location.pathname)}
// GitHub App 回调直达 console.html?code=...（未走 broker callback 时）：用授权码向 broker 换票，
// 否则授权成功也会停在登录卡。state 是登录前 return 路径（评论登录时跳回原页）。
const query=new URLSearchParams(location.search);
if(query.get("error"))authError="GitHub 授权未完成："+(query.get("error_description")||query.get("error"));
async function exchangeCode(){
 const code=query.get("code");if(!code||token)return;
 const back=query.get("state")||"";
 history.replaceState(null,"",location.pathname);
 app.innerHTML=`<div class="login"><h1>SpringIce Console</h1><p class="muted">登录中，正在换取凭证…</p></div>`;
 try{
  const r=await fetch(`${RT.broker}/console/exchange`,{method:"POST",
   headers:{"content-type":"application/json"},body:JSON.stringify({code})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok||!d.token)throw new Error(d.error||("HTTP "+r.status));
  token=d.token;sessionStorage.setItem("si_token",token);
  sessionStorage.setItem("si_provider","github");
  if(d.login)sessionStorage.setItem("si_name",d.login);
  if(back.startsWith("/")&&!back.startsWith("//")&&back!=="/console.html"){location.replace(back);return}
 }catch(e){authError="登录换票失败："+e.message+"。请重新点 GitHub 登录。"}
 render();
}
let config=null,posts=[],manifest={version:1,images:[]},view="dashboard",editing=null;

const imgRepo=()=>config?.media?.repo||"";
const imgBase=()=>{try{return new URL(config?.media?.baseUrl||"").origin}catch{return location.origin}};
// 图床变更后触发精准清理+预热（purge-warm 含 img manifest），访客图库及时更新不等缓存 TTL
const triggerPurge=async()=>{try{await api(`/actions/workflows/purge-warm.yml/dispatches`,{method:"POST",body:JSON.stringify({ref:"main"})})}catch{}};
const api=async(path,opts={},repo=RT.repo)=>{
 const r=await fetch(`https://api.github.com/repos/${repo}${path}`,{...opts,
  headers:{authorization:`Bearer ${token}`,accept:"application/vnd.github+json","content-type":"application/json",...(opts.headers||{})}});
 if(!r.ok)throw new Error(`GitHub API ${r.status}: ${(await r.text()).slice(0,200)}`);
 return r.status===204?null:r.json();
};
const b64decode=s=>decodeURIComponent(escape(atob(s.replace(/\n/g,""))));
const b64encode=s=>btoa(unescape(encodeURIComponent(s)));
const bytesToB64=bytes=>{let s="";const CH=0x8000;for(let i=0;i<bytes.length;i+=CH)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+CH));return btoa(s)};
async function getFile(path,branch="main",repo){const d=await api(`/contents/${path}?ref=${branch}`,{},repo);return{content:b64decode(d.content),sha:d.sha}}
async function listDir(path,branch="main"){
 try{return await api(`/contents/${path}?ref=${branch}`)}catch{return[]}
}

// 待审评论在仓库 Issues（标题前缀 [comment]，不依赖标签），console 直连 GitHub 审核，不经 broker。
async function ensureCommentLabel(){
 try{await api(`/labels`,{method:"POST",body:JSON.stringify({name:"springice-comment",color:"4db8e8",description:"SpringIce 待审评论"})})}catch{}
}
async function pendingIssues(){
 const items=await api(`/issues?state=open&per_page=100`);
 return items.filter(i=>!i.pull_request&&(i.title||"").startsWith("[comment] ")).map(i=>{
   let c=null;try{c=JSON.parse((i.body||"").match(/```json\n([\s\S]*?)\n```/)?.[1]||"null")}catch{}
   return{issue:i.number,comment:c};
 }).filter(x=>x.comment);
}
// broker 待审队列（KV，待审不进公开仓库）：站长 GitHub 凭证鉴权
async function brokerPending(){
 const r=await fetch(`${RT.broker}/comments/pending`,{headers:{authorization:`Bearer ${token}`}});
 if(!r.ok)throw new Error("broker "+r.status);
 const d=await r.json();return (d.items||[]).map(c=>({brokerId:c.id,comment:c}));
}
async function brokerModerate(id,action){
 const r=await fetch(`${RT.broker}/comments/moderate`,{method:"POST",
  headers:{authorization:`Bearer ${token}`,"content-type":"application/json"},
  body:JSON.stringify({id,action})});
 if(!r.ok)throw new Error("broker "+r.status);
}
async function approveComment(c){
 const path=`content/comments/${c.slug}.json`;
 let data={slug:c.slug,version:0,comments:[]};
 try{data=JSON.parse((await getFile(path)).content)}catch{}
 const clean={...c,status:"approved"};delete clean.reason;
 if(!data.comments.some(x=>x.id===c.id))data.comments.push(clean);
 data.version=(data.version||0)+1;data.updated=new Date().toISOString();
 const body=JSON.stringify(data,null,2);
 await commitFiles("main",{[path]:body},"comment: approve "+c.slug);
 await commitFiles("gh-pages",{[`data/comments/${c.slug}.json`]:body},"comment: approve "+c.slug);
}
// 原子提交一批文件到分支（Git Data API）
async function commitFiles(branch,files,message,deletes=[],repo){
 const ref=await api(`/git/ref/heads/${branch}`,{},repo);
 const head=await api(`/git/commits/${ref.object.sha}`,{},repo);
 const tree=[];
 for(const [path,content] of Object.entries(files)){
   const blob=await api(`/git/blobs`,{method:"POST",body:JSON.stringify(typeof content==="string"?{content,encoding:"utf-8"}:{content:content.base64,encoding:"base64"})},repo);
   tree.push({path,mode:"100644",type:"blob",sha:blob.sha});
 }
 for(const path of deletes)tree.push({path,mode:"100644",type:"blob",sha:null});
 const newTree=await api(`/git/trees`,{method:"POST",body:JSON.stringify({base_tree:head.tree.sha,tree})},repo);
 const commit=await api(`/git/commits`,{method:"POST",body:JSON.stringify({message,tree:newTree.sha,parents:[ref.object.sha]})},repo);
 await api(`/git/refs/heads/${branch}`,{method:"PATCH",body:JSON.stringify({sha:commit.sha})},repo);
 return commit.sha;
}
async function loadAll(){
 config=JSON.parse((await getFile("content/config.json")).content);
 manifest=parseManifest((await getFile("manifest.json","main",imgRepo())).content);
 const files=(await listDir("content/posts")).filter(f=>f.name.endsWith(".md"));
 posts=[];
 for(const f of files){const {content}=await getFile(f.path);posts.push({file:f.path,...parseFrontmatter(content)})}
 posts.sort((a,b)=>new Date(b.data.date)-new Date(a.data.date));
}
async function loadTheme(name){
 const base=`themes/${name}`;
 const names=["layout","home","post","list","page","404"];const templates={};
 for(const n of names)templates[n]=(await getFile(`${base}/templates/${n}.html`)).content;
 return{templates,css:(await getFile(`${base}/assets/theme.css`)).content,
        js:(await getFile(`${base}/assets/theme.js`)).content};
}
const GONE=`<!DOCTYPE html><meta charset="utf-8"><title>410</title><h1>410</h1><p>文章已下线。</p><p><a href="/">回首页</a></p>`;
async function renderAndPush(message,extraFiles={},extraDeletes=[]){
 const theme=await loadTheme(config.theme?.name||"default");
 const pageFiles=(await listDir("content/pages")).filter(f=>f.name.endsWith(".md"));
 const pages=[];for(const f of pageFiles)pages.push(parseFrontmatter((await getFile(f.path)).content));
 const commentsBySlug={};
 for(const f of (await listDir("content/comments")).filter(f=>f.name.endsWith(".json")))
   commentsBySlug[f.name.replace(".json","")]=JSON.parse((await getFile(f.path)).content);
 const version=Date.now().toString(36);const {files}=buildSite({config,posts,pages,commentsBySlug,manifest,theme,assetVersion:version});
 const obj={};for(const [p,c] of files)obj[p]=c;
 obj["assets/comments.js"]=(await getFile("apps/web/src/comments.js")).content;
 obj["assets/search.js"]=(await getFile("apps/web/src/search.js")).content;
 // console 成品随发布同步，避免后台与源码漂移
 const runtime=JSON.stringify({broker:config.broker?.url||"",repo:config.repo||"",site:config.site.url});
 obj["console.html"]=`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">\n<title>SpringIce Console</title><link rel="stylesheet" href="/assets/v-${version}/console/console.css">\n<script>window.__SPRINGICE__=${runtime}</script>\n<script type="importmap">{"imports":{"@springice/core/":"/assets/v-${version}/packages/core/","@springice/comments/":"/assets/v-${version}/packages/comments/","@springice/media/":"/assets/v-${version}/packages/media/","@springice/cache/":"/assets/v-${version}/packages/cache/","@springice/theme-api/":"/assets/v-${version}/packages/theme-api/"}}</script>\n</head><body><div id="app"></div><script type="module" src="/assets/v-${version}/console/js/main.js"></script></body></html>\n`;
 const copyTree=async(src,dst)=>{for(const f of await listDir(src)){
   if(f.type==="dir")await copyTree(f.path,`${dst}/${f.name}`);
   else if(f.type==="file")obj[`${dst}/${f.name}`]=(await getFile(f.path)).content;}};
 await copyTree("apps/console",`assets/v-${version}/console`);
 for(const pkg of ["core","theme-api","comments","media","cache"])await copyTree(`packages/${pkg}`,`assets/v-${version}/packages/${pkg}`);
 obj["CNAME"]=new URL(config.site.url).hostname+"\n";
 Object.assign(obj,extraFiles);
 // 清理残留：空分类/标签页删除，已下线文章页改 410
 const deletes=[...extraDeletes];
 try{
   const tree=await api(`/git/trees/gh-pages?recursive=1`);
   for(const e of tree.tree||[]){
     if(e.type!=="blob"||obj[e.path]!==undefined)continue;
     if(/^(category|tag)\/[^/]+\/index\.html$/.test(e.path))deletes.push(e.path);
     else if(/^posts\/[^/]+\/index\.html$/.test(e.path))obj[e.path]=GONE;
   }
 }catch{}
 await commitFiles("gh-pages",obj,message,[...new Set(deletes)].filter(d=>obj[d]===undefined));
 return obj;
}
function shell(body){
 app.innerHTML=`<header><b>SpringIce Console</b><nav>${["dashboard|仪表盘","posts|文章","media|图床","comments|评论","theme|主题","settings|设置","system|系统"]
  .map(s=>{const[v,l]=s.split("|");return`<button data-v="${v}" class="${view===v?"on":""}">${l}</button>`}).join("")}</nav>
  <a class="btn" href="/" target="_blank">看站点</a><button class="btn" id="logout">退出</button></header><main>${body}</main>`;
 app.querySelectorAll("nav button").forEach(b=>b.onclick=()=>{view=b.dataset.v;editing=null;render()});
 document.getElementById("logout").onclick=()=>{sessionStorage.removeItem("si_token");location.reload()};
}
const msg=t=>{const el=document.getElementById("msg");if(el)el.textContent=t};
async function render(){
 if(!token){
   app.innerHTML=`<div class="login"><h1>SpringIce Console</h1><p class="muted">站长登录后管理文章、图床与评论。</p>
   ${authError?`<p class="msg">${esc(authError)}</p>`:""}
   <p><a class="primary" style="display:inline-block;text-decoration:none" href="${RT.broker}/auth/github?return=/console.html">GitHub 一键登录</a></p></div>`;
   return;
 }
 try{if(!config)await loadAll()}catch(e){app.innerHTML=`<div class="login"><h1>加载失败</h1><p class="msg">${esc(e.message)}</p><p class="muted">登录令牌可能无此仓库权限，请重新登录。</p></div>`;return}
 if(view==="dashboard"){
   let pending="—",pendingBroker=0,pendingIssuesCount=0,health="检测中…";
   try{pendingBroker=(await brokerPending()).length}catch{}
   try{pendingIssuesCount=(await pendingIssues()).length}catch{}
   pending=pendingBroker+pendingIssuesCount;
   const pub=posts.filter(p=>!p.data.draft),drafts=posts.filter(p=>p.data.draft);
   const cats=new Map(),tags=new Set();
   for(const p of pub){cats.set(p.data.category||"随笔",(cats.get(p.data.category||"随笔")||0)+1);
     (p.data.tags||[]).forEach(t=>tags.add(t))}
   const maxCat=Math.max(1,...cats.values());
   const albums=new Set(manifest.images.filter(i=>!i.deleted).map(i=>i.album||"未分组"));
   shell(`<div class="cards">
    <div class="card"><div class="num">${pub.length}</div>已发布文章</div>
    <div class="card"><div class="num">${drafts.length}</div>草稿</div>
    <div class="card"><div class="num">${cats.size}</div>分类</div>
    <div class="card"><div class="num">${tags.size}</div>标签</div>
    <div class="card"><div class="num">${manifest.images.filter(i=>!i.deleted).length}</div>图片（${albums.size} 个相册）</div>
    <div class="card"><div class="num">${pending}</div>待审（评论/友链申请）</div></div>
    <p class="row" style="margin-top:20px"><button class="primary" id="new">写文章</button>
    <button class="btn" id="up">传图片</button><button class="btn" id="mod">审评论</button>
    <span class="muted" id="health">${health}</span></p>
    <div class="split"><div><h3>最近发布</h3>${pub.slice(0,5).map(p=>`<p><a href="/posts/${p.data.slug}/" target="_blank">${esc(p.data.title)}</a> <span class="muted">${String(p.data.date).slice(0,10)}</span></p>`).join("")||'<p class="muted">暂无</p>'}
    <h3>草稿箱</h3>${drafts.slice(0,5).map(p=>`<p>${esc(p.data.title||"未命名")} <span class="muted">${String(p.data.date||"").slice(0,10)}</span></p>`).join("")||'<p class="muted">暂无草稿</p>'}</div>
    <div><h3>分类分布</h3>${[...cats.entries()].sort((a,b)=>b[1]-a[1]).map(([k,v])=>
      `<div class="bar-row"><span>${esc(k)}</span><div class="bar"><i style="width:${Math.round(v/maxCat*100)}%"></i></div><b>${v}</b></div>`).join("")||'<p class="muted">暂无</p>'}
    <h3>快捷入口</h3><p class="row"><a class="btn" href="/" target="_blank">站点首页</a>
    <a class="btn" href="/stats/" target="_blank">数据统计</a><a class="btn" href="/gallery/" target="_blank">图库</a></p></div></div>`);
   document.getElementById("new").onclick=()=>{view="posts";editing={data:{title:"",slug:"",category:"折腾记录",tags:[],draft:false},body:""};render()};
   document.getElementById("up").onclick=()=>{view="media";render()};
   document.getElementById("mod").onclick=()=>{view="comments";render()};
   (async()=>{const out=[];
     for(const [name,url] of [["站点","/"],["broker",RT.broker+"/healthz"],["图床",imgBase()+"/manifest.json"]]){
       try{const t=Date.now();const r=await fetch(url);out.push(`${name} ${r.status} ${Date.now()-t}ms`)}
       catch{out.push(name+" 失败")}}
     const el=document.getElementById("health");if(el)el.textContent=out.join(" · ")})();
 }
 else if(view==="posts"&&!editing){
   shell(`<p class="row"><button class="primary" id="new">新建文章</button></p>
   <table><tr><th>标题</th><th>日期</th><th>分类</th><th>状态</th><th></th></tr>
   ${posts.map((p,i)=>`<tr><td>${esc(p.data.title)}</td><td>${String(p.data.date).slice(0,10)}</td><td>${esc(p.data.category||"")}</td>
   <td>${p.data.draft?"草稿":"已发布"}</td><td><button class="btn" data-edit="${i}">编辑</button>
   <button class="btn danger" data-del="${i}">删除</button></td></tr>`).join("")}</table><p class="msg" id="msg"></p>`);
   document.getElementById("new").onclick=()=>{editing={data:{title:"",slug:"",category:"折腾记录",tags:[],draft:false},body:""};render()};
   app.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>{editing=JSON.parse(JSON.stringify(posts[+b.dataset.edit]));render()});
   app.querySelectorAll("[data-album]").forEach(b=>b.onclick=async()=>{
     const im=imgs[+b.dataset.album];
     const name=prompt("相册名（空=未分组）",im.album||"");if(name===null)return;
     im.album=name.trim()||"未分组";
     await commitFiles("main",{"manifest.json":JSON.stringify(manifest,null,2)},"media: album "+im.hash,[],imgRepo());
     triggerPurge();msg("相册已更新，图库页刷新后按相册分组。");render()});
   app.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{
     const p=posts[+b.dataset.del];if(!confirm(`删除《${p.data.title}》？评论数据一并删除，可从 git 历史恢复。`))return;
     msg("删除中…");
     try{
       await commitFiles("main",{},`post: delete ${p.data.title}`,[p.file,`content/comments/${p.data.slug}.json`]);
       posts=posts.filter(x=>x!==p);
       await renderAndPush(`post: delete ${p.data.title}`,{[`posts/${p.data.slug}/index.html`]:GONE},[`data/comments/${p.data.slug}.json`]);
       msg("已删除，列表与 sitemap 已同步。");render();
     }catch(e){msg("删除失败："+e.message)}
   });
 }
 else if(view==="posts"&&editing){
   const d=editing.data;
   shell(`<div class="row"><button class="btn" id="back">← 返回</button><span class="grow"></span>
   <button class="btn" data-ins="note">提示框</button><button class="btn" data-ins="fold">折叠</button>
   <button class="btn" data-ins="gallery">图组</button><button class="btn" data-ins="code">代码</button></div>
   <label>标题</label><input id="title" value="${esc(d.title||"")}">
   <div class="split"><div><label>Slug（小写字母/数字/连字符）</label><input id="slug" value="${esc(d.slug||"")}"></div>
   <div><label>分类</label><input id="cat" value="${esc(d.category||"")}"></div></div>
   <label>标签（逗号分隔）</label><input id="tags" value="${esc((d.tags||[]).join(","))}">
   <label>摘要</label><input id="summary" value="${esc(d.summary||"")}">
   <label>封面图链接（可空）</label><input id="cover" value="${esc(d.cover||"")}">
   <div class="split"><div><label>正文 Markdown（草稿自动存本地）</label><textarea id="body">${esc(editing.body||"")}</textarea></div>
   <div><label>预览</label><div class="preview" id="prev"></div></div></div>
   <p class="row"><label style="margin:0"><input type="checkbox" id="draft" style="width:auto" ${d.draft?"checked":""}> 存为草稿</label>
   <span class="grow"></span><button class="primary" id="pub">发布</button></p><p class="msg" id="msg"></p>`);
   const bodyEl=document.getElementById("body"),prev=document.getElementById("prev");
   const draftKey="si_draft_"+(d.slug||"new");
   try{const saved=JSON.parse(localStorage.getItem(draftKey)||"null");
     if(saved){for(const id of ["title","slug","cat","tags","summary","cover"])if(saved[id]!=null)document.getElementById(id).value=saved[id];
       if(saved.body&&!editing.body)bodyEl.value=saved.body;
       if(saved.draft!=null)document.getElementById("draft").checked=!!saved.draft;}}catch{}
   const upd=()=>{prev.innerHTML=renderMarkdown(bodyEl.value,manifest).html;
     const snap={body:bodyEl.value,draft:document.getElementById("draft").checked};
     for(const id of ["title","slug","cat","tags","summary","cover"])snap[id]=document.getElementById(id).value;
     localStorage.setItem(draftKey,JSON.stringify(snap))};
   bodyEl.oninput=upd;
   for(const id of ["title","slug","cat","tags","summary","cover","draft"])document.getElementById(id).addEventListener("input",upd);
   upd();
   document.getElementById("back").onclick=()=>{editing=null;render()};
   app.querySelectorAll("[data-ins]").forEach(b=>b.onclick=()=>{
     const t={note:"\n:::note 提示\n内容\n:::\n",fold:"\n:::fold 展开\n内容\n:::\n",gallery:"\n:::gallery\n![图](图片链接)\n:::\n",code:"\n```js\n// code\n```\n"}[b.dataset.ins];
     bodyEl.value+=t;upd()});
   document.getElementById("pub").onclick=async()=>{
     const title=document.getElementById("title").value.trim();
     const slug=document.getElementById("slug").value.trim()||slugify(title);
     if(!title)return msg("标题必填");
     if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))return msg("Slug 只能小写字母、数字、连字符");
     const now=new Date().toISOString();
     const data={id:d.id||("01"+Date.now().toString(36).toUpperCase().padEnd(24,"0").slice(0,24)),
       title,slug,date:d.date||now,updated:now,category:document.getElementById("cat").value.trim()||"随笔",
       tags:document.getElementById("tags").value.split(",").map(s=>s.trim()).filter(Boolean),
       summary:document.getElementById("summary").value.trim(),cover:document.getElementById("cover").value.trim(),
       draft:document.getElementById("draft").checked,
       pinned:!!d.pinned,comments:d.comments!==false};
     const fm=["---",`id: ${data.id}`,`title: ${title}`,`slug: ${slug}`,`date: ${data.date}`,`updated: ${now}`,
       `category: ${data.category}`,`tags: [${data.tags.join(", ")}]`,`summary: ${data.summary}`,
       ...(data.cover?[`cover: ${data.cover}`]:[]),
       `draft: ${data.draft}`,`pinned: ${data.pinned}`,`comments: ${data.comments}`,"---",""].join("\n");
     msg("保存源文件到 main…");
     try{
       const oldSlug=d.slug&&d.slug!==slug?d.slug:null;
       const mainDeletes=oldSlug&&editing.file?[`content/posts/${oldSlug}.md`]:[];
       await commitFiles("main",{[`content/posts/${slug}.md`]:fm+bodyEl.value},`post: ${title}`,mainDeletes);
       const i=posts.findIndex(p=>p.data.slug===(oldSlug||slug));
       const rec={file:`content/posts/${slug}.md`,data,body:bodyEl.value};
       if(i>=0)posts[i]=rec;else posts.unshift(rec);
       msg("渲染成品并推送 gh-pages…");
       const extra={},extraDel=[];
       if(oldSlug){extra[`posts/${oldSlug}/index.html`]=GONE;extraDel.push(`data/comments/${oldSlug}.json`)}
       if(data.draft){extra[`posts/${slug}/index.html`]=GONE;extraDel.push(`data/comments/${slug}.json`)}
       await renderAndPush(`post: ${title}`,extra,extraDel);
       localStorage.removeItem(draftKey);
       msg(`已发布，正在上线（约 20 秒）：${RT.site}/posts/${slug}/\n缓存将精准清理：${affectedUrls("publish",{slug}).join(" ")}`);
       editing=null;setTimeout(render,1500);
     }catch(e){msg("发布失败（源可能已保存，可重试续跑）："+e.message)}
   };
 }
 else if(view==="media"){
   const imgs=manifest.images;
   shell(`<p class="row"><input type="file" id="file" accept="image/*" multiple class="grow">
   <input id="album" placeholder="相册名（上传时填，空=未分组）" style="width:220px">
   <span class="muted">共 ${imgs.filter(i=>!i.deleted).length} 张 · ${(imgs.reduce((a,i)=>a+(i.size||0),0)/1048576).toFixed(2)} MB</span></p>
   <p class="muted">拖拽/粘贴也可上传；自动清 EXIF、哈希命名、同图秒传。回收站中原链接仍可达，彻底删除才失效。</p><p class="msg" id="msg"></p>
   <div class="thumbs">${imgs.map((im,i)=>`<figure><img src="${imgBase()}/media/${im.file}" alt="${esc(im.alt||"")}">
   <figcaption class="muted">${esc(im.originalName||im.hash)}${im.deleted?" · 回收站":""}<br>相册：${esc(im.album||"未分组")}
   <button class="btn" data-album="${i}">改相册</button><br>
   <button class="btn" data-copy="${i}">复制 Markdown</button>
   ${im.deleted?`<button class="btn" data-restore="${i}">恢复</button> <button class="btn danger" data-purge="${i}">彻底删除</button>`:`<button class="btn danger" data-del="${i}">移入回收站</button>`}
   </figcaption></figure>`).join("")}</div>`);
   const upload=async file=>{
     const bmp=await createImageBitmap(file);
     const canvas=document.createElement("canvas");canvas.width=bmp.width;canvas.height=bmp.height;
     canvas.getContext("2d").drawImage(bmp,0,0);
     const isPhoto=file.type==="image/jpeg";
     const blob=await new Promise(r=>canvas.toBlob(r,isPhoto?"image/webp":"image/png",0.9));
     const bytes=new Uint8Array(await blob.arrayBuffer());
     const hash=await sha16(bytes);
     const exist=findByHash(manifest,hash);
     if(exist&&!exist.deleted){msg(`秒传：已存在 ${imgBase()}/media/${exist.file}`);return}
     const ext=isPhoto?"webp":"png",now=new Date();
     const dir=`${now.getFullYear()}/${String(now.getMonth()+1).padStart(2,"0")}`;
     const filePath=`${dir}/${hash}.${ext}`;
     const toB64=b=>bytesToB64(new Uint8Array(b));
     const filesMain={[`media/${filePath}`]:{base64:toB64(bytes)}};
     const variants=[];
     for(const wdt of [400,800,1200])if(bmp.width>wdt){
       const c=document.createElement("canvas");c.width=wdt;c.height=Math.round(bmp.height*wdt/bmp.width);
       c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
       const vb=await new Promise(r=>c.toBlob(r,isPhoto?"image/webp":"image/png",0.85));
       const vf=`${dir}/${hash}-${wdt}.${ext}`;variants.push({width:wdt,file:vf});
       filesMain[`media/${vf}`]={base64:toB64(await vb.arrayBuffer())};
     }
     const entry={hash,file:filePath,album:document.getElementById("album")?.value.trim()||"未分组",
       originalName:file.name,alt:file.name.replace(/\.[^.]+$/,""),
       width:bmp.width,height:bmp.height,size:bytes.length,mime:blob.type,variants,
       uploaded:now.toISOString(),deleted:null};
     if(exist)Object.assign(exist,entry);else manifest.images.push(entry);
     filesMain["manifest.json"]=JSON.stringify(manifest,null,2);
     msg("上传到图床仓…");await commitFiles("main",filesMain,`media: ${file.name}`,[],imgRepo());triggerPurge();
     msg(`已上线：${imgBase()}/media/${filePath}`);
   };
   const handle=async list=>{for(const f of list){try{await upload(f)}catch(e){msg("上传失败："+e.message)}}render()};
   document.getElementById("file").onchange=e=>handle(e.target.files);
   document.onpaste=e=>{const fs=[...(e.clipboardData?.files||[])];if(fs.length&&view==="media")handle(fs)};
   app.ondragover=e=>e.preventDefault();
   app.ondrop=e=>{e.preventDefault();handle(e.dataTransfer.files)};
   app.querySelectorAll("[data-copy]").forEach(b=>b.onclick=()=>{
     const im=imgs[+b.dataset.copy];navigator.clipboard.writeText(`![${im.alt||""}](${imgBase()}/media/${im.file})`);msg("已复制 Markdown 链接")});
   app.querySelectorAll("[data-album]").forEach(b=>b.onclick=async()=>{
     const im=imgs[+b.dataset.album];
     const name=prompt("相册名（空=未分组）",im.album||"");if(name===null)return;
     im.album=name.trim()||"未分组";
     await commitFiles("main",{"manifest.json":JSON.stringify(manifest,null,2)},"media: album "+im.hash,[],imgRepo());
     triggerPurge();msg("相册已更新，图库页刷新后按相册分组。");render()});
   app.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{
     const im=imgs[+b.dataset.del];
     const sources={};posts.forEach(p=>sources[p.file]=p.body+" "+(p.data.cover||""));
     for(const f of (await listDir("content/pages")).filter(f=>f.name.endsWith(".md")))
       sources[f.path]=(await getFile(f.path)).content;
     sources["config"]=JSON.stringify(config);
     const refs=findReferences(sources,im.file,im.variants||[]);
     if(refs.length)return msg(`不能删除，仍被引用：${refs.join(", ")}`);
     im.deleted=new Date().toISOString();
     const m=JSON.stringify(manifest,null,2);
     await commitFiles("main",{"manifest.json":m},"media: recycle "+im.hash,[],imgRepo());triggerPurge();render()});
   app.querySelectorAll("[data-purge]").forEach(b=>b.onclick=async()=>{
     const im=imgs[+b.dataset.purge];
     if(!confirm("彻底删除后原链接失效，不可恢复。继续？"))return;
     manifest.images=manifest.images.filter(x=>x!==im);
     const dels=[`media/${im.file}`,...(im.variants||[]).map(v=>`media/${v.file}`)];
     await commitFiles("main",{"manifest.json":JSON.stringify(manifest,null,2)},"media: purge "+im.hash,dels,imgRepo());triggerPurge();render()});
   app.querySelectorAll("[data-restore]").forEach(b=>b.onclick=async()=>{
     const im=imgs[+b.dataset.restore];im.deleted=null;
     const m=JSON.stringify(manifest,null,2);
     await commitFiles("main",{"manifest.json":m},"media: restore "+im.hash,[],imgRepo());triggerPurge();render()});
 }
 else if(view==="comments"){
   shell(`<h3>待审队列</h3><div id="pending" class="muted">加载中…</div><p class="msg" id="msg"></p>
   <h3>审核模式</h3><p class="row"><select id="mode" style="width:auto">
   ${["smart|智能审核","auto|自动发布","manual|人工审核"].map(s=>{const[v,l]=s.split("|");
     return`<option value="${v}" ${config.comments.mode===v?"selected":""}>${l}</option>`}).join("")}</select>
   <button class="btn" id="saveMode">保存</button></p>`);
   try{
     let items=[];
     try{items=await brokerPending()}catch(e){console.warn("broker pending",e)}
     try{await ensureCommentLabel();items=[...items,...await pendingIssues()]}catch{}
     document.getElementById("pending").innerHTML=items.length?items.map((it,i)=>{const c=it.comment;return
      `<div class="card" style="margin:10px 0"><strong>${esc(c.author?.name||"访客")}</strong>
       <span class="muted">${c.slug==="friends-apply"?"友链申请（添加友链后点拒绝清除）":esc(c.slug)} · ${esc(c.author?.provider||"")} · 风险分 ${esc(c.moderation?.score??c.reason??"")}</span><p>${esc(c.content)}</p>
       <button class="btn" data-ok="${i}">通过</button> <button class="btn danger" data-no="${i}">拒绝</button></div>`}).join("")
      :"暂无待审评论。";
     const act=async(idx,action)=>{
       msg("处理中…");
       try{
         const item=items[idx];
         if(item.brokerId)await brokerModerate(item.brokerId,action);
         else{
           if(action==="approve")await approveComment(item.comment);
           await api(`/issues/${item.issue}`,{method:"PATCH",body:JSON.stringify({state:"closed"})});
         }
         msg("已处理。");render();
       }catch(e){msg("处理失败："+e.message)}};
     app.querySelectorAll("[data-ok]").forEach(b=>b.onclick=()=>act(+b.dataset.ok,"approve"));
     app.querySelectorAll("[data-no]").forEach(b=>b.onclick=()=>act(+b.dataset.no,"reject"));
   }catch(e){document.getElementById("pending").textContent="待审加载失败："+e.message}
   document.getElementById("saveMode").onclick=async()=>{
     config.comments.mode=document.getElementById("mode").value;
     await commitFiles("main",{"content/config.json":JSON.stringify(config,null,2)},"settings: comment mode");
     msg("已保存。")};
 }
 else if(view==="theme"){
   shell(`<div class="cards">${[["default","SpringIce 默认主题","蓝青配色，杂志式排版"],["journal","日志主题","时间线式个人日志"]]
    .map(([n,t,d])=>`<div class="card"><h3>${t}</h3><p class="muted">${d}</p>
    <p>${config.theme.name===n?"<strong>使用中</strong>":`<button class="btn" data-theme="${n}">启用</button>`}</p></div>`).join("")}</div>
   <label>主色 --color-accent</label><input type="color" id="accent" value="${esc(config.theme.tokens?.["--color-accent"]||"#4db8e8")}" style="width:80px;height:44px">
   <label>自定义 CSS</label><textarea id="css" style="min-height:120px">${esc(config.theme.customCss||"")}</textarea>
   <p><button class="primary" id="saveTheme">保存并全站生效</button></p><p class="msg" id="msg"></p>
   <p class="muted">换主题不动文章内容；切回旧主题即回滚。</p>`);
   const apply=async()=>{msg("保存配置并重渲染全站…");
     await commitFiles("main",{"content/config.json":JSON.stringify(config,null,2)},"theme: "+config.theme.name);
     await renderAndPush("theme: "+config.theme.name);msg("已生效。");render()};
   app.querySelectorAll("[data-theme]").forEach(b=>b.onclick=()=>{config.theme.name=b.dataset.theme;apply()});
   document.getElementById("saveTheme").onclick=()=>{
     config.theme.tokens={...(config.theme.tokens||{}),"--color-accent":document.getElementById("accent").value};
     config.theme.customCss=document.getElementById("css").value;apply()};
 }
 else if(view==="settings"){
   shell(`<label>站点标题</label><input id="st" value="${esc(config.site.title)}">
   <label>副标题/品牌</label><input id="ss" value="${esc(config.site.subtitle)}">
   <label>描述</label><input id="sd" value="${esc(config.site.description)}">
   <label>导航（每行：名称|链接）</label><textarea id="nav" style="min-height:120px">${esc((config.nav||[]).map(n=>n.label+"|"+n.href).join("\n"))}</textarea>
   <p><button class="primary" id="save">保存并生效</button></p><p class="msg" id="msg"></p>`);
   document.getElementById("save").onclick=async()=>{
     config.site.title=document.getElementById("st").value;
     config.site.subtitle=document.getElementById("ss").value;
     config.site.description=document.getElementById("sd").value;
     config.nav=document.getElementById("nav").value.split("\n").filter(Boolean).map(l=>{
       const[label,href]=l.split("|");return{label:label.trim(),href:(href||"/").trim()}});
     msg("保存并重渲染…");
     await commitFiles("main",{"content/config.json":JSON.stringify(config,null,2)},"settings: site");
     await renderAndPush("settings: site");msg("已生效。")};
 }
 else if(view==="system"){
   shell(`<div class="cards"><div class="card"><h3>健康检查</h3><p id="health" class="muted">检测中…</p></div>
   <div class="card"><h3>缓存</h3><p class="muted">发布后自动精准清理+预热（workflow）。</p>
   <button class="btn" id="warm">预热首页</button></div>
   <div class="card"><h3>导出</h3><button class="btn" id="exp">导出数据 JSON</button></div>
   <div class="card"><h3>版本</h3><p>SpringIce · 主题 ${esc(config.theme.name)}</p></div></div><p class="msg" id="msg"></p>`);
   const checks=[];
   for(const [name,url] of [["站点","/"],["broker",RT.broker+"/healthz"],["索引","/data/index.json"]]){
     try{const t=Date.now();const r=await fetch(url);checks.push(`${name} ${r.status} ${Date.now()-t}ms`)}
     catch{checks.push(name+" 失败")}}
   document.getElementById("health").textContent=checks.join(" · ");
   document.getElementById("warm").onclick=async()=>{const r=await fetch("/?warm="+Date.now());msg("预热请求完成："+r.status)};
   document.getElementById("exp").onclick=()=>{
     const blob=new Blob([JSON.stringify({config,posts,manifest},null,2)],{type:"application/json"});
     const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="springice-export.json";a.click()};
 }
}
// 已登录时评论登录回跳也带 code+state：直接跳回原页，别停在后台（凭证已在 sessionStorage）。
if(query.get("code")&&token){const back=query.get("state")||"";
 if(back.startsWith("/")&&!back.startsWith("//")&&back!=="/console.html")location.replace(back);else render()}
else if(query.get("code"))exchangeCode();else render();
