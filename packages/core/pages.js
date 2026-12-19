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
 files.set("index.html",page(theme.templates.home,{posts:published.map(postCard).join("\n")||'<p class="muted">暂无文章。</p>'},"","", "/"));
 published.forEach((p,idx)=>{
   const {html,toc}=renderMarkdown(p.body,manifest);
   const cdata=commentsBySlug[p.slug]||{slug:p.slug,version:0,comments:[]};
   const prev=published[idx+1],next=published[idx-1];
   const body=fill(theme.templates.post,{...base,
     post:{...p,date:fmtDate(p.date),updated:fmtDate(p.updated||p.date),html,
       toc:toc.length?`<nav class="toc"><strong>目录</strong>${toc.map(t=>`<a class="lv${t.level}" href="#${t.id}">${esc(t.text)}</a>`).join("")}</nav>`:"",
       prev:prev?`<a href="${prev.url}">← ${esc(prev.title)}</a>`:"",next:next?`<a href="${next.url}">${esc(next.title)} →</a>`:""},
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
 const imgs=(manifest.images||[]).filter(i=>!i.deleted);
 const mediaBase=(config.media?.baseUrl||"/media").replace(/\/$/,"");
 const galleryStatic=imgs.length?`<div class="gallery">${imgs.map(i=>`<figure><img src="${esc(mediaBase)}/${i.file}" alt="${esc(i.alt||"")}" width="${i.width}" height="${i.height}" loading="lazy"></figure>`).join("")}</div>`:'<p class="muted">暂无图片。</p>';
 // 图库访客侧直读图床 manifest（上传后 purge+预热即更新），静态内容只作首屏/无 JS 兜底
 const gallery=config.media?.manifestUrl?`<div id="gallery-live">${galleryStatic}</div><script>
fetch(${JSON.stringify(config.media.manifestUrl)}).then(r=>r.json()).then(m=>{
 const imgs=(m.images||[]).filter(i=>!i.deleted);const el=document.getElementById("gallery-live");if(!el)return;
 el.innerHTML=imgs.length?'<div class="gallery">'+imgs.map(i=>'<figure><img src="${esc(mediaBase)}/'+i.file+'" alt="'+(i.alt||"").replace(/"/g,"&quot;")+'" width="'+i.width+'" height="'+i.height+'" loading="lazy"></figure>').join("")+"</div>":'<p class="muted">暂无图片。</p>';
}).catch(()=>{});
</script>`:galleryStatic;
 files.set("gallery/index.html",page(theme.templates.page,{page:{title:"图库",html:gallery},comments:{section:"",html:"",slug:"",version:0,broker:"",repo:""}},"图库","","/gallery/"));
 files.set("search/index.html",page(theme.templates.page,{page:{title:"搜索",html:`<input id="q" class="searchbox" placeholder="搜索文章…" autocomplete="off"><div id="results"></div><script src="/assets/search.js?v=${assetVersion}" defer></script>`},comments:{section:"",html:"",slug:"",version:0,broker:"",repo:""}},"搜索","","/search/"));
 files.set("404.html",page(theme.templates["404"],{},"页面不存在","","/404.html"));
 const index={version:Date.now(),generated:new Date().toISOString(),posts:published.map(p=>({id:p.id,slug:p.slug,title:p.title,date:p.date,category:p.category,categorySlug:p.categorySlug,tags:p.tags,tagSlugs:p.tagSlugs,cover:p.cover||"",summary:p.summary||plainText(p.body).slice(0,120),pinned:!!p.pinned,url:p.url}))};
 files.set("data/index.json",JSON.stringify(index,null,2));
 files.set("data/search.json",JSON.stringify(published.map(p=>({title:p.title,url:p.url,summary:p.summary||"",tags:p.tags,text:plainText(p.body).slice(0,2000)})),null,2));
 const urls=["/","/archive/","/category/","/tag/","/gallery/","/guestbook/","/search/",...pages.map(pg=>`/${(pg.data||pg).slug}/`),...published.map(p=>p.url),
   ...[...cats.keys()].map(s=>`/category/${s}/`),...[...tags.keys()].map(s=>`/tag/${s}/`)];
 files.set("sitemap.xml",`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u=>`<url><loc>${site.url}${u}</loc></url>`).join("")}</urlset>`);
 files.set("atom.xml",`<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><title>${esc(site.title)}</title><link href="${site.url}/"/><updated>${rfc3339(new Date())}</updated><id>${site.url}/</id>${published.map(p=>`<entry><title>${esc(p.title)}</title><link href="${site.url}${p.url}"/><id>${site.url}${p.url}</id><updated>${rfc3339(p.updated||p.date)}</updated><summary>${esc(p.summary||plainText(p.body).slice(0,120))}</summary></entry>`).join("")}</feed>`);
 files.set("robots.txt",`User-agent: *\nAllow: /\nDisallow: /console.html\nSitemap: ${site.url}/sitemap.xml\n`);
 files.set("assets/theme.css",theme.css);files.set("assets/theme.js",theme.js);
 return {files,published};
}
export {commentsHtml,postCard};
