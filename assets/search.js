const q=document.getElementById("q"),box=document.getElementById("results");let data=[];
fetch("/data/search.json").then(r=>r.json()).then(d=>data=d);
q?.addEventListener("input",()=>{const k=q.value.trim().toLowerCase();if(!k){box.innerHTML="";return}
 const hits=data.filter(p=>(p.title+p.summary+p.text+(p.tags||[]).join(" ")).toLowerCase().includes(k));
 box.innerHTML=hits.length?hits.map(p=>`<article class="card" style="margin:12px 0"><div class="cardbody"><h2><a href="${p.url}">${p.title}</a></h2><p>${p.summary||""}</p></div></article>`).join(""):'<p class="muted">没有找到。</p>'});
