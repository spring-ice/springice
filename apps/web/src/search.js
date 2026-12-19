const q=document.getElementById("q"),box=document.getElementById("results");
let data=null,seq=0;
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
fetch("/data/search.json").then(r=>r.json()).then(d=>{data=d;render()}).catch(()=>{data=[]});
function render(){
 const my=++seq,k=q.value.trim().toLowerCase();
 if(!k){box.innerHTML="";return}
 if(!data){box.innerHTML='<p class="muted">索引加载中…</p>';return}
 const hits=data.filter(p=>(p.title+p.summary+p.text+(p.tags||[]).join(" ")).toLowerCase().includes(k));
 if(my!==seq)return;
 box.innerHTML=hits.length?hits.map(p=>`<article class="card" style="margin:12px 0"><div class="cardbody"><h2><a href="${esc(p.url)}">${esc(p.title)}</a></h2><p>${esc(p.summary||"")}</p></div></article>`).join(""):'<p class="muted">没有找到。</p>';
}
q?.addEventListener("input",render);
