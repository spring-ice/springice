export const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function inline(s,manifest){
 s=esc(s);
 s=s.replace(/`([^`]+)`/g,"<code>$1</code>");
 s=s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g,(m,alt,src)=>{
   const img=(manifest?.images||[]).find(i=>src.endsWith("/media/"+i.file));
   const vs=img?.variants?.length?` srcset="${img.variants.map(v=>`${src.replace(/\/media\/.*$/,"")}/media/${v.file} ${v.width}w`).join(", ")}, ${src} ${img.width}w" sizes="(max-width:760px) 100vw, 760px" width="${img.width}" height="${img.height}"`:"";
   return `<img src="${src}" alt="${alt}" loading="lazy"${vs}>`});
 s=s.replace(/\[([^\]]+)\]\((https?:[^)\s]+|\/[^)\s]*)\)/g,'<a href="$2">$1</a>');
 s=s.replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>").replace(/(^|[^*])\*([^*]+)\*/g,"$1<em>$2</em>");
 s=s.replace(/~~([^~]+)~~/g,"<del>$1</del>");
 s=s.replace(/\$([^$\n]+)\$/g,'<span class="math">$1</span>');
 return s;
}
export function renderMarkdown(md,manifest){
 const lines=String(md||"").replace(/\r\n/g,"\n").split("\n");let html="",i=0,toc=[];
 const para=t=>{if(t.trim())html+=`<p>${inline(t.trim(),manifest)}</p>\n`};
 while(i<lines.length){
  const line=lines[i];
  if(/^```/.test(line)){const lang=line.slice(3).trim();let buf=[];i++;while(i<lines.length&&!/^```/.test(lines[i]))buf.push(lines[i++]);i++;
    html+=lang==="mermaid"?`<pre class="mermaid">${esc(buf.join("\n"))}</pre>\n`:`<div class="codeblock"><span class="codelang">${esc(lang)}</span><button class="copy" type="button">复制</button><pre><code>${esc(buf.join("\n"))}</code></pre></div>\n`;continue}
  const block=line.match(/^:::(note|warn|danger|fold|gallery)\s*(.*)$/);
  if(block){let buf=[];i++;while(i<lines.length&&lines[i].trim()!==":::")buf.push(lines[i++]);i++;
    if(block[1]==="gallery")html+=`<div class="gallery">${buf.filter(Boolean).map(l=>inline(l,manifest)).join("")}</div>\n`;
    else if(block[1]==="fold")html+=`<details><summary>${esc(block[2]||"展开")}</summary>${renderMarkdown(buf.join("\n"),manifest).html}</details>\n`;
    else html+=`<aside class="callout ${block[1]}">${block[2]?`<strong>${esc(block[2])}</strong>`:""}${renderMarkdown(buf.join("\n"),manifest).html}</aside>\n`;continue}
  if(/^\$\$/.test(line.trim())){let buf=[line.replace(/\$\$/g,"")];if(!/\$\$.*\$\$/.test(line)){i++;while(i<lines.length&&!/^\$\$/.test(lines[i].trim()))buf.push(lines[i++])}i++;html+=`<div class="math block">${esc(buf.join("\n"))}</div>\n`;continue}
  const h=line.match(/^(#{1,4})\s+(.+)$/);
  if(h){const lvl=h[1].length+1,id="h-"+toc.length;toc.push({level:lvl,text:h[2],id});html+=`<h${lvl} id="${id}">${inline(h[2],manifest)}</h${lvl}>\n`;i++;continue}
  if(/^---+$/.test(line.trim())){html+="<hr>\n";i++;continue}
  if(/^>\s?/.test(line)){let buf=[];while(i<lines.length&&/^>\s?/.test(lines[i]))buf.push(lines[i++].replace(/^>\s?/,""));html+=`<blockquote>${renderMarkdown(buf.join("\n"),manifest).html}</blockquote>\n`;continue}
  if(/^\s*[-*]\s+/.test(line)){html+="<ul>";while(i<lines.length&&/^\s*[-*]\s+/.test(lines[i]))html+=`<li>${inline(lines[i++].replace(/^\s*[-*]\s+/,""),manifest)}</li>`;html+="</ul>\n";continue}
  if(/^\s*\d+\.\s+/.test(line)){html+="<ol>";while(i<lines.length&&/^\s*\d+\.\s+/.test(lines[i]))html+=`<li>${inline(lines[i++].replace(/^\s*\d+\.\s+/,""),manifest)}</li>`;html+="</ol>\n";continue}
  if(/^\|.*\|$/.test(line.trim())&&/^\|[\s:|-]+\|$/.test((lines[i+1]||"").trim())){
    const cells=r=>r.trim().replace(/^\||\|$/g,"").split("|").map(c=>c.trim());
    html+="<table><thead><tr>"+cells(line).map(c=>`<th>${inline(c,manifest)}</th>`).join("")+"</tr></thead><tbody>";i+=2;
    while(i<lines.length&&/^\|.*\|$/.test(lines[i].trim()))html+="<tr>"+cells(lines[i++]).map(c=>`<td>${inline(c,manifest)}</td>`).join("")+"</tr>";
    html+="</tbody></table>\n";continue}
  if(!line.trim()){i++;continue}
  let buf=[line];i++;while(i<lines.length&&lines[i].trim()&&!/^(#{1,4}\s|```|:::|>\s?|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i]))buf.push(lines[i++]);
  para(buf.join(" "));
 }
 return {html,toc};
}
export function parseFrontmatter(text){
 const m=String(text).match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
 if(!m)return{data:{},body:String(text)};
 const data={};
 for(const line of m[1].split("\n")){
   const kv=line.match(/^([\w-]+):\s*(.*)$/);if(!kv)continue;let v=kv[2].trim();
   if(v.startsWith("[")&&v.endsWith("]"))v=v.slice(1,-1).split(",").map(x=>x.trim().replace(/^["']|["']$/g,"")).filter(Boolean);
   else if(v==="true")v=true;else if(v==="false")v=false;
   else v=v.replace(/^["']|["']$/g,"");
   data[kv[1]]=v;
 }
 return{data,body:m[2]};
}
export const plainText=md=>String(md||"").replace(/```[\s\S]*?```/g," ").replace(/[#>*`\-|\[\]()!]/g," ").replace(/\s+/g," ").trim();
