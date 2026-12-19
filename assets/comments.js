const sec=document.querySelector(".comments[data-slug]");
if(sec&&sec.dataset.slug){
 const slug=sec.dataset.slug,broker=sec.dataset.broker,list=sec.querySelector(".clist");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const render=cs=>{list.innerHTML=cs.length?cs.map(c=>`<div class="comment"><div class="chead"><span class="avatar">${esc((c.author?.name||"访")[0])}</span><strong>${esc(c.author?.name||"访客")}</strong><time>${String(c.created||"").slice(0,10)}</time></div><p>${esc(c.content).replace(/\n/g,"<br>")}</p></div>`).join(""):'<p class="muted">暂无评论，来写第一条。</p>'};
 fetch(`/data/comments/${slug}.json`,{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(d=>{
   if(d&&d.version>Number(sec.dataset.version||0))render(d.comments)}).catch(()=>{});
 const form=sec.querySelector(".cform"),msg=sec.querySelector(".cmsg");
 form?.addEventListener("submit",async e=>{e.preventDefault();
   const name=form.name.value.trim(),content=form.content.value.trim();if(!content)return;
   msg.textContent="提交中…";
   try{
     const identity=JSON.parse(sessionStorage.getItem("si_identity")||"null");
     const r=await fetch(`${broker}/comments`,{method:"POST",headers:{"content-type":"application/json"},
       body:JSON.stringify({slug,content,name,identity})});
     const d=await r.json();
     if(d.status==="approved"&&d.comment){const el=document.createElement("div");el.innerHTML="";
       const cur=list.querySelector(".muted");if(cur)list.innerHTML="";
       list.insertAdjacentHTML("beforeend",`<div class="comment"><div class="chead"><span class="avatar">${esc((d.comment.author?.name||name||"访")[0])}</span><strong>${esc(d.comment.author?.name||name||"访客")}</strong></div><p>${esc(d.comment.content).replace(/\n/g,"<br>")}</p></div>`);
       msg.textContent="已发表。";form.content.value=""}
     else if(d.status==="pending"){msg.textContent="已提交，等待审核。";form.content.value=""}
     else msg.textContent=d.reason||"提交失败，请稍后再试。";
   }catch{msg.textContent="网络异常，请稍后再试。"}
 });
}
