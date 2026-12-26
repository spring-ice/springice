// 评论前端三通道：GitHub / Linux.do 登录或纯访客，统一提交 broker 代写。
// broker 风险分审核：低风险自动公开，待审进 KV 不公开，高风险拦截。
// 登录状态感知：已登录显示身份，访客显示昵称/邮箱填写。
document.querySelectorAll(".comments[data-slug]").forEach(sec=>{
if(sec.dataset.slug){
 const slug=sec.dataset.slug,broker=sec.dataset.broker,list=sec.querySelector(".clist");
 const esc=s=>String(s??"").replace(/[&<>\"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const hash=new URLSearchParams(location.hash.slice(1));
 if(hash.get("comment_token")){
   sessionStorage.setItem("si_comment_token",hash.get("comment_token"));
   sessionStorage.setItem("si_provider",hash.get("provider")||"linuxdo");
   if(hash.get("name"))sessionStorage.setItem("si_name",hash.get("name"));
   history.replaceState(null,"",location.pathname);
 }
 if(hash.get("token")){
   sessionStorage.setItem("si_token",hash.get("token"));
   sessionStorage.setItem("si_provider",hash.get("provider")||"github");
   if(hash.get("name"))sessionStorage.setItem("si_name",hash.get("name"));
   history.replaceState(null,"",location.pathname);
 }
 const provider=sessionStorage.getItem("si_provider")||"guest";
 const name=sessionStorage.getItem("si_name")||"";
 const loggedIn=!!(sessionStorage.getItem("si_token")||sessionStorage.getItem("si_comment_token"));
 const who=sec.querySelector(".cwho");
 if(who){
   who.innerHTML=loggedIn
     ?`已登录为 <strong>${esc(name||provider)}</strong>（${esc(provider)}）<button type="button" class="clogout">退出</button>`
     :`访客可直接评论，或 <a href="${esc(broker)}/auth/github?return=${esc(location.pathname)}">GitHub 登录</a> / <a href="${esc(broker)}/auth/linuxdo?return=${esc(location.pathname)}">Linux.do 登录</a> 后发表（低风险自动公开）`;
   who.querySelector(".clogout")?.addEventListener("click",()=>{
     sessionStorage.removeItem("si_token");sessionStorage.removeItem("si_comment_token");
     sessionStorage.removeItem("si_provider");sessionStorage.removeItem("si_name");location.reload()});
 }
 const guestFields=sec.querySelector(".cguest");
 if(guestFields&&loggedIn)guestFields.style.display="none";
 const render=cs=>{list.innerHTML=cs.length?cs.map(c=>`<div class="comment"><div class="chead"><span class="avatar">${esc((c.author?.name||"访")[0])}</span><strong>${esc(c.author?.name||"访客")}</strong><time>${String(c.created||"").slice(0,10)}</time></div><p>${esc(c.content).replace(/\n/g,"<br>")}</p></div>`).join(""):'<p class="muted">暂无评论，来写第一条。</p>'};
 if(sec.dataset.kind!=="friend-apply")fetch(`/data/comments/${slug}.json`,{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(d=>{
   if(d&&d.version>Number(sec.dataset.version||0))render(d.comments)}).catch(()=>{});
 const form=sec.querySelector(".cform"),msg=sec.querySelector(".cmsg");
 form?.addEventListener("submit",async e=>{e.preventDefault();
   const content=form.content.value.trim();if(!content)return;
   const token=sessionStorage.getItem("si_comment_token")||sessionStorage.getItem("si_token")||"";
   const composed=sec.dataset.kind==="friend-apply"
     ?`【友链申请】${form.sitename?.value.trim()||""} ${form.siteurl?.value.trim()||""}\n${content}`:content;
   const payload={slug,content:composed,
     nickname:form.name?.value.trim()||"",email:form.email?.value.trim()||"",
     website:form.website?.value||""};
   msg.textContent="提交中…";
   try{
     const r=await fetch(`${broker}/comments`,{method:"POST",
       headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{})},
       body:JSON.stringify(payload)});
     const d=await r.json().catch(()=>({}));
     if(!r.ok)throw new Error(d.error==="rate_limited"?"发表太频繁，请稍后再试":
       d.error==="invalid_nickname"?"请填写昵称":d.error==="unauthorized"?"登录凭证已失效，请重新登录":
       "提交失败（"+(d.error||r.status)+"），请稍后再试");
     if(sec.dataset.kind==="friend-apply"){
       msg.textContent="申请已提交，审核通过后站长会手动添加。";form.reset();return;
     }
     const displayName=name||payload.nickname||"访客";
     const cur=list.querySelector(".muted");if(cur)list.innerHTML="";
     list.insertAdjacentHTML("beforeend",`<div class="comment"><div class="chead"><span class="avatar">${esc(displayName[0])}</span><strong>${esc(displayName)}</strong></div><p>${esc(content).replace(/\n/g,"<br>")}</p></div>`);
     msg.textContent=d.status==="approved"?"已发表，其他访客刷新后可见。":"已提交，等待站长审核后公开。";
     form.content.value="";
   }catch(err){msg.textContent=err.message}
 });
}
});
