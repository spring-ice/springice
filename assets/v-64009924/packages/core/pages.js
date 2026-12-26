import {esc,renderMarkdown,plainText} from "./markdown.js";
import {fill} from "./templates.js";
import {slugify} from "./slug.js";
import {fmtDate,rfc3339} from "./dates.js";

export function normalizePost(raw){
 const d=raw.data||raw;
 return {...d,body:raw.body||d.body||"",tags:Array.isArray(d.tags)?d.tags:(d.tags?[d.tags]:[]),
  category:d.category||"随笔",url:`/posts/${d.slug}/`,
  categorySlug:slugify(d.categorySlug||d.category||"notes"),
  tagSlugs:(Array.isArray(d.tags)?d.tags:[]).map(t=>slugify(t))};
}
function postCard(p){
 return `<article class="card">${p.cover?`<a href="${p.url}"><img class="cover" src="${esc(p.cover)}" alt=""></a>`:""}
 <div class="cardbody"><div class="meta"><time>${fmtDate(p.date)}</time><a href="/category/${p.categorySlug}/">${esc(p.category)}</a>${p.pinned?'<span class="pin">置顶</span>':""}</div>
 <h2><a href="${p.url}">${esc(p.title)}</a></h2><p>${esc(p.summary||plainText(p.body).slice(0,120))}</p>
 <div class="tags">${p.tags.map((t,i)=>`<a href="/tag/${p.tagSlugs[i]}/">#${esc(t)}</a>`).join(" ")}</div></div></article>`;
}
function commentsHtml(data){
 const list=data?.comments||[];
 if(!list.length)return '<p class="muted">暂无评论，来写第一条。</p>';
 return list.map(c=>`<div class="comment" data-id="${esc(c.id)}"><div class="chead"><span class="avatar">${esc((c.author?.name||"访")[0])}</span><strong>${esc(c.author?.name||"访客")}</strong><time>${fmtDate(c.created)}</time></div><p>${esc(c.content).replace(/\n/g,"<br>")}</p></div>`).join("\n");
}
function commentsSection(config,slug,cdata,returnPath,assetVersion="1"){
 if(!slug||config.comments?.enabled===false)return "";
 const broker=config.broker?.url||"",repo=config.repo||"",mode=config.comments?.mode||"smart";
 return `<section class="comments" data-slug="${esc(slug)}" data-version="${cdata?.version||0}" data-broker="${esc(broker)}" data-repo="${esc(repo)}" data-mode="${esc(mode)}">
<h2>评论</h2><div class="clist">${commentsHtml(cdata)}</div>
<form class="cform"><p class="cwho muted"></p>
<div class="cguest"><input name="name" placeholder="昵称（访客必填）" maxlength="30">
<input name="email" type="email" placeholder="邮箱（可选，不公开）" maxlength="120">
<input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true"></div>
<textarea name="content" placeholder="写下你的想法…" maxlength="2000" required></textarea>
<div class="crow"><button type="submit">发表评论</button></div>
<p class="cmsg muted">GitHub / Linux.do 登录或访客均可评论，低风险自动公开，其余审核后公开。</p></form></section>
<script src="/assets/comments.js?v=${assetVersion}" defer></script>`;
}

function wordCount(body){const t=plainText(body);const cjk=(t.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g)||[]).length;
 const words=(t.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g," ").match(/[A-Za-z0-9]+/g)||[]).length;return cjk+words}
function siteStats(config,published,commentsBySlug){
 const cats=new Map(),tags=new Map(),years=new Map();let comments=0;
 for(const post of published){
  cats.set(post.category,(cats.get(post.category)||0)+1);
  post.tags.forEach((t,i)=>{const e=tags.get(post.tagSlugs[i])||{name:t,count:0};e.count++;tags.set(post.tagSlugs[i],e)});
  const y=new Date(post.date).getFullYear();if(y)years.set(y,(years.get(y)||0)+1);
 }
 for(const d of Object.values(commentsBySlug||{}))comments+=(d.comments||[]).length;
 const since=config.site.since||published[published.length-1]?.date||new Date().toISOString();
 const days=Math.max(1,Math.floor((Date.now()-new Date(since))/864e5)+1);
 return {posts:published.length,cats,tags,years,comments,days,
  words:published.reduce((a,x)=>a+wordCount(x.body),0)};
}
function latestComments(published,pages,commentsBySlug,limit=5){
 const titles=new Map(published.map(x=>[x.slug,{title:x.title,url:x.url}]));
 for(const pg of pages){const d=pg.data||pg;titles.set(d.slug,{title:d.title,url:`/${d.slug}/`})}
 titles.set("guestbook",{title:"留言板",url:"/guestbook/"});
 const all=[];
 for(const [slug,d] of Object.entries(commentsBySlug||{}))
  for(const c of d.comments||[])all.push({slug,...c});
 return all.sort((a,b)=>new Date(b.created)-new Date(a.created)).slice(0,limit)
  .map(c=>{const t=titles.get(c.slug)||{title:c.slug,url:"/"};
   return `<li><a href="${esc(t.url)}">${esc(c.author?.name||"访客")}</a><span>${esc(String(c.content||"").slice(0,42))}</span><small>${esc(t.title)} · ${fmtDate(c.created)}</small></li>`}).join("");
}
function sidebarHtml(config,published,pages,commentsBySlug,stats){
 const tagCloud=[...stats.tags.entries()].map(([slug,t])=>
  `<a href="/tag/${slug}/" style="font-size:${Math.min(20,13+t.count*2)}px">#${esc(t.name)}<sup>${t.count}</sup></a>`).join(" ");
 const latest=latestComments(published,pages,commentsBySlug);
 return `<aside class="sidebar">
 <section class="side-card author-card"><span class="avatar big">${esc((config.site.author||"S")[0])}</span>
 <strong>${esc(config.site.author)}</strong><p class="muted">${esc(config.site.description)}</p></section>
 <section class="side-card"><h3>站点统计</h3><div class="stat-grid">
 <a href="/archive/"><b>${stats.posts}</b><span>文章</span></a>
 <a href="/category/"><b>${stats.cats.size}</b><span>分类</span></a>
 <a href="/tag/"><b>${stats.tags.size}</b><span>标签</span></a>
 <a href="/stats/"><b>${stats.days}</b><span>运行天数</span></a></div></section>
 ${tagCloud?`<section class="side-card"><h3>标签云</h3><div class="tagcloud">${tagCloud}</div></section>`:""}
 ${latest?`<section class="side-card"><h3>最新评论</h3><ul class="latest-comments">${latest}</ul></section>`:""}
 </aside>`;
}
function statsPageHtml(stats){
 const maxY=Math.max(1,...stats.years.values()),maxC=Math.max(1,...stats.cats.values());
 const bars=(entries,max)=>entries.map(([k,v])=>
  `<div class="bar-row"><span>${esc(k)}</span><div class="bar"><i style="width:${Math.round(v/max*100)}%"></i></div><b>${v}</b></div>`).join("");
 return `<div class="stat-grid wide">
 <div><b>${stats.posts}</b><span>文章</span></div><div><b>${stats.cats.size}</b><span>分类</span></div>
 <div><b>${stats.tags.size}</b><span>标签</span></div><div><b>${stats.comments}</b><span>公开评论</span></div>
 <div><b>${stats.words}</b><span>总字数</span></div><div><b>${stats.days}</b><span>运行天数</span></div></div>
 <h2>按年归档</h2>${bars([...stats.years.entries()].sort((a,b)=>a[0]-b[0]),maxY)||'<p class="muted">暂无数据。</p>'}
 <h2>分类占比</h2>${bars([...stats.cats.entries()].sort((a,b)=>b[1]-a[1]),maxC)||'<p class="muted">暂无数据。</p>'}
 <p class="muted">本页由成品静态生成，发布时随站点一起更新。</p>`;
}
function friendApplyHtml(config,assetVersion){
 const broker=config.broker?.url||"",repo=config.repo||"";
 return `<section class="comments friend-apply" data-slug="friends-apply" data-kind="friend-apply" data-version="0" data-broker="${esc(broker)}" data-repo="${esc(repo)}" data-mode="manual">
<h2>申请友链</h2><div class="clist" hidden></div>
<form class="cform"><p class="cwho muted"></p>
<div class="cguest"><input name="name" placeholder="昵称（访客必填）" maxlength="30">
<input name="email" type="email" placeholder="邮箱（可选，不公开）" maxlength="120">
<input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true"></div>
<input name="sitename" placeholder="站点名称" maxlength="60" required>
<input name="siteurl" type="url" placeholder="站点地址 https://example.com" maxlength="200" required>
<textarea name="content" placeholder="一句话介绍你的站点" maxlength="500" required></textarea>
<div class="crow"><button type="submit">提交申请</button></div>
<p class="cmsg muted">申请经审核后由站长手动添加，不会自动公开。</p></form></section>
<script src="/assets/comments.js?v=${assetVersion}" defer></script>`;
}

export function buildSite({config,posts=[],pages=[],commentsBySlug={},manifest={images:[]},theme,assetVersion="1"}){
 const files=new Map();
 const catSlug=n=>(config.categories||[]).find(c=>c.name===n)?.slug;
 const published=posts.map(r=>{const p=normalizePost(r);p.categorySlug=catSlug(p.category)||p.categorySlug;return p}).filter(p=>!p.draft&&new Date(p.date)<=new Date())
   .sort((a,b)=>(b.pinned-a.pinned)||(new Date(b.date)-new Date(a.date)));
 const site=config.site;
 const nav=(config.nav||[]).map(n=>`<a href="${esc(n.href)}">${esc(n.label)}</a>`).join("");
 const tokens=Object.entries(config.theme?.tokens||{}).map(([k,v])=>`${k}:${v}`).join(";");
 const base={site,nav,year:new Date().getFullYear(),tokens:tokens?`:root{${tokens}}`:"",
   customCss:config.theme?.customCss||"",
   assets:{themeCss:`/assets/theme.css?v=${assetVersion}`,themeJs:`/assets/theme.js?v=${assetVersion}`,commentsJs:`/assets/comments.js?v=${assetVersion}`}};
 const page=(tpl,vars,title,desc,canonical)=>{
   const content=fill(tpl,{...base,...vars});
   return fill(theme.templates.layout,{...base,...vars,content,
     page:{title:title?`${title} · ${site.title}`:site.title,description:desc||site.description,canonical:site.url+canonical}});
 };
 const stats=siteStats(config,published,commentsBySlug);
 const taglines=config.site.taglines?.length?config.site.taglines:[config.site.description];
 files.set("index.html",page(theme.templates.home,{posts:published.map(postCard).join("\n")||'<p class="muted">暂无文章。</p>',
  sidebar:sidebarHtml(config,published,pages,commentsBySlug,stats),
  taglines:esc(JSON.stringify(taglines)),tagline:esc(taglines[0])},"","", "/"));
 published.forEach((p,idx)=>{
   const {html,toc}=renderMarkdown(p.body,manifest);
   const cdata=commentsBySlug[p.slug]||{slug:p.slug,version:0,comments:[]};
   const prev=published[idx+1],next=published[idx-1];
   const body=fill(theme.templates.post,{...base,
     post:{...p,date:fmtDate(p.date),updated:fmtDate(p.updated||p.date),html,
       toc:toc.length?`<nav class="toc"><strong>目录</strong>${toc.map(t=>`<a class="lv${t.level}" href="#${t.id}">${esc(t.text)}</a>`).join("")}</nav>`:"",
       prev:prev?`<a href="${prev.url}">← ${esc(prev.title)}</a>`:"",next:next?`<a href="${next.url}">${esc(next.title)} →</a>`:"",
       words:wordCount(p.body),minutes:Math.max(1,Math.ceil(wordCount(p.body)/400)),
       canonical:site.url+p.url,author:esc(site.author),
       related:(()=>{const scored=published.filter(x=>x.slug!==p.slug).map(x=>({x,score:(x.categorySlug===p.categorySlug?2:0)+x.tagSlugs.filter(t=>p.tagSlugs.includes(t)).length})).filter(o=>o.score>0).sort((a,b)=>b.score-a.score||new Date(b.x.date)-new Date(a.x.date)).slice(0,3);
         return scored.length?`<section class="related"><h2>相关文章</h2>${scored.map(o=>`<p><a href="${o.x.url}">${esc(o.x.title)}</a> <span class="muted">${fmtDate(o.x.date)}</span></p>`).join("")}</section>`:""})(),
       random:(()=>{const others=published.filter(x=>x.slug!==p.slug);if(!others.length)return "";
         const pick=others[[...p.slug].reduce((a,c)=>a+c.charCodeAt(0),0)%others.length];
         return `<p class="random-post">随机一篇：<a href="${pick.url}">${esc(pick.title)}</a></p>`})()},
     comments:{section:p.comments===false?"":commentsSection(config,p.slug,cdata,p.url,assetVersion),html:commentsHtml(cdata),slug:p.slug,version:cdata.version,broker:config.broker?.url||"",repo:config.repo||""}});
   files.set(`posts/${p.slug}/index.html`,fill(theme.templates.layout,{...base,content:body,
     page:{title:`${p.title} · ${site.title}`,description:p.summary||plainText(p.body).slice(0,120),canonical:site.url+p.url}}));
   files.set(`data/comments/${p.slug}.json`,JSON.stringify(cdata,null,2));
 });
 const listPage=(title,items,path)=>{
   const content=fill(theme.templates.list,{...base,list:{title,posts:items.map(postCard).join("\n")||'<p class="muted">暂无文章。</p>'}});
   files.set(path,fill(theme.templates.layout,{...base,content,page:{title:`${title} · ${site.title}`,description:site.description,canonical:site.url+"/"+path.replace("index.html","")}}));
 };
 const cats=new Map(),tags=new Map();
 for(const p of published){(cats.get(p.categorySlug)||cats.set(p.categorySlug,{name:p.category,items:[]}).get(p.categorySlug)).items.push(p);
   p.tags.forEach((t,i)=>{(tags.get(p.tagSlugs[i])||tags.set(p.tagSlugs[i],{name:t,items:[]}).get(p.tagSlugs[i])).items.push(p)})}
 for(const [slug,c] of cats)listPage(c.name,c.items,`category/${slug}/index.html`);
 for(const [slug,t] of tags)listPage("#"+t.name,t.items,`tag/${slug}/index.html`);
 listPage("分类",published,"category/index.html");
 listPage("标签",published,"tag/index.html");
 listPage("归档",published,"archive/index.html");
 for(const pg of pages){
   const d=pg.data||pg;const {html}=renderMarkdown(pg.body||"",manifest);
   const cdata=commentsBySlug[d.slug]||{slug:d.slug,version:0,comments:[]};
   const content=fill(theme.templates.page,{...base,page:{title:d.title,html},
     comments:{section:d.comments?commentsSection(config,d.slug,cdata,`/${d.slug}/`,assetVersion):"",html:commentsHtml(cdata),slug:d.slug,version:cdata.version,broker:config.broker?.url||"",repo:config.repo||""}});
   files.set(`${d.slug}/index.html`,fill(theme.templates.layout,{...base,content,
     page:{title:`${d.title} · ${site.title}`,description:site.description,canonical:`${site.url}/${d.slug}/`}}));
   if(d.comments)files.set(`data/comments/${d.slug}.json`,JSON.stringify(cdata,null,2));
 }
 if(!pages.some(p=>(p.data||p).slug==="guestbook")){
   const cdata=commentsBySlug.guestbook||{slug:"guestbook",version:0,comments:[]};
   const content=fill(theme.templates.page,{...base,page:{title:"留言板",html:"<p>欢迎留言。</p>"},
     comments:{section:commentsSection(config,"guestbook",cdata,"/guestbook/",assetVersion),html:commentsHtml(cdata),slug:"guestbook",version:cdata.version,broker:config.broker?.url||"",repo:config.repo||""}});
   files.set("guestbook/index.html",fill(theme.templates.layout,{...base,content,page:{title:`留言板 · ${site.title}`,description:site.description,canonical:site.url+"/guestbook/"}}));
   files.set("data/comments/guestbook.json",JSON.stringify(cdata,null,2));
 }
 // 友链申请：复用 broker 代写+KV 待审，slug friends-apply 不生成公开评论数据页
 const friendsPath="friends/index.html";
 if(files.has(friendsPath))files.set(friendsPath,files.get(friendsPath).replace("</main>",friendApplyHtml(config,assetVersion)+"</main>"));
 files.set("stats/index.html",page(theme.templates.page,{page:{title:"数据统计",html:statsPageHtml(stats)},comments:{section:"",html:"",slug:"",version:0,broker:"",repo:""}},"数据统计","","/stats/"));
 const imgs=(manifest.images||[]).filter(i=>!i.deleted);
 const mediaBase=(config.media?.baseUrl||"/media").replace(/\/$/,"");
 const albumOf=i=>String(i.album||"未分组").trim()||"未分组";
 const galleryGroup=list=>{const groups=new Map();
   for(const i of list){const a=albumOf(i);if(!groups.has(a))groups.set(a,[]);groups.get(a).push(i)}
   return [...groups.entries()].map(([a,items])=>`<h2 class="album-title">${esc(a)} <span class="muted">${items.length} 张</span></h2><div class="gallery">${items.map(i=>`<figure><img src="${esc(mediaBase)}/${i.file}" alt="${esc(i.alt||"")}" width="${i.width}" height="${i.height}" loading="lazy">${i.alt?`<figcaption>${esc(i.alt)}</figcaption>`:""}</figure>`).join("")}</div>`).join("")};
 const galleryStatic=imgs.length?galleryGroup(imgs):'<p class="muted">暂无图片。</p>';
 // 图库访客侧直读图床 manifest（上传后 purge+预热即更新），静态内容只作首屏/无 JS 兜底；按相册分组
 const gallery=config.media?.manifestUrl?`<div id="gallery-live">${galleryStatic}</div><script>
fetch(${JSON.stringify(config.media.manifestUrl)}).then(r=>r.json()).then(m=>{
 const imgs=(m.images||[]).filter(i=>!i.deleted);const el=document.getElementById("gallery-live");if(!el)return;
 const esc2=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const groups=new Map();for(const i of imgs){const a=String(i.album||"未分组").trim()||"未分组";if(!groups.has(a))groups.set(a,[]);groups.get(a).push(i)}
 el.innerHTML=imgs.length?[...groups.entries()].map(([a,items])=>'<h2 class="album-title">'+esc2(a)+' <span class="muted">'+items.length+' 张</span></h2><div class="gallery">'+items.map(i=>'<figure><img src="${esc(mediaBase)}/'+i.file+'" alt="'+esc2(i.alt||"")+'" width="'+i.width+'" height="'+i.height+'" loading="lazy">'+(i.alt?'<figcaption>'+esc2(i.alt)+'</figcaption>':"")+'</figure>').join("")+"</div>").join(""):'<p class="muted">暂无图片。</p>';
}).catch(()=>{});
</script>`:galleryStatic;
 files.set("gallery/index.html",page(theme.templates.page,{page:{title:"图库",html:gallery},comments:{section:"",html:"",slug:"",version:0,broker:"",repo:""}},"图库","","/gallery/"));
 files.set("search/index.html",page(theme.templates.page,{page:{title:"搜索",html:`<input id="q" class="searchbox" placeholder="搜索文章…" autocomplete="off"><div id="results"></div><script src="/assets/search.js?v=${assetVersion}" defer></script>`},comments:{section:"",html:"",slug:"",version:0,broker:"",repo:""}},"搜索","","/search/"));
 files.set("404.html",page(theme.templates["404"],{},"页面不存在","","/404.html"));
 const index={version:Date.now(),generated:new Date().toISOString(),posts:published.map(p=>({id:p.id,slug:p.slug,title:p.title,date:p.date,category:p.category,categorySlug:p.categorySlug,tags:p.tags,tagSlugs:p.tagSlugs,cover:p.cover||"",summary:p.summary||plainText(p.body).slice(0,120),pinned:!!p.pinned,url:p.url}))};
 files.set("data/index.json",JSON.stringify(index,null,2));
 files.set("data/search.json",JSON.stringify(published.map(p=>({title:p.title,url:p.url,summary:p.summary||"",tags:p.tags,text:plainText(p.body).slice(0,2000)})),null,2));
 const urls=["/","/archive/","/category/","/tag/","/gallery/","/guestbook/","/search/","/stats/",...pages.map(pg=>`/${(pg.data||pg).slug}/`),...published.map(p=>p.url),
   ...[...cats.keys()].map(s=>`/category/${s}/`),...[...tags.keys()].map(s=>`/tag/${s}/`)];
 files.set("sitemap.xml",`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u=>`<url><loc>${site.url}${u}</loc></url>`).join("")}</urlset>`);
 files.set("atom.xml",`<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><title>${esc(site.title)}</title><link href="${site.url}/"/><updated>${rfc3339(new Date())}</updated><id>${site.url}/</id>${published.map(p=>`<entry><title>${esc(p.title)}</title><link href="${site.url}${p.url}"/><id>${site.url}${p.url}</id><updated>${rfc3339(p.updated||p.date)}</updated><summary>${esc(p.summary||plainText(p.body).slice(0,120))}</summary></entry>`).join("")}</feed>`);
 files.set("robots.txt",`User-agent: *\nAllow: /\nDisallow: /console.html\nSitemap: ${site.url}/sitemap.xml\n`);
 files.set("assets/theme.css",theme.css);files.set("assets/theme.js",theme.js);
 return {files,published};
}
export {commentsHtml,postCard};
