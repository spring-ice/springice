// 评论前端：Worker 只鉴权发凭证；提交由前端拿 GitHub 凭证直写仓库 Issues 待审队列。
// 智能审核规则在前端先执行（与 packages/comments 同规则），仓库校验兜底（validate.mjs）。
// 待审只在仓库 Issues（标题前缀 [comment]，标签仅作辅助），不进公开成品 data/comments；
// 站长在 console 审核通过后，前端直写已通过评论到 main + gh-pages 并关闭 Issue。
const sec=document.querySelector(".comments[data-slug]");
if(sec&&sec.dataset.slug){
 const slug=sec.dataset.slug,repo=sec.dataset.repo,list=sec.querySelector(".clist");
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const hash=new URLSearchParams(location.hash.slice(1));
 if(hash.get("token")){
   sessionStorage.setItem("si_token",hash.get("token"));
   sessionStorage.setItem("si_provider",hash.get("provider")||"github");
   sessionStorage.setItem("si_name",hash.get("name")||"");
   history.replaceState(null,"",location.pathname);
 }
 const render=cs=>{list.innerHTML=cs.length?cs.map(c=>`<div class="comment"><div class="chead"><span class="avatar">${esc((c.author?.name||"访")[0])}</span><strong>${esc(c.author?.name||"访客")}</strong><time>${String(c.created||"").slice(0,10)}</time></div><p>${esc(c.content).replace(/\n/g,"<br>")}</p></div>`).join(""):'<p class="muted">暂无评论，来写第一条。</p>'};
 fetch(`/data/comments/${slug}.json`,{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(d=>{
   if(d&&d.version>Number(sec.dataset.version||0))render(d.comments)}).catch(()=>{});
 // 与 packages/comments/index.js 保持一致的智能审核规则
 const judge=({content,provider,recentCount,mode})=>{
   const text=String(content).trim();
   if(!text||text.length>2000)return{status:"rejected",reason:"内容为空或过长"};
   const norm=text.toLowerCase().replace(/[\s\-_.·]/g,"");
   if(["加微信","加qq","博彩","代开发票"].some(w=>norm.includes(w)))return{status:"rejected",reason:"命中违禁词"};
   const links=(text.match(/https?:\/\/|www\./gi)||[]).length;
   if(links>=3)return{status:"rejected",reason:"链接过多"};
   if(recentCount>=2)return{status:"rejected",reason:"发表太频繁"};
   if(mode==="manual")return{status:"pending",reason:"人工审核模式"};
   if(mode==="auto")return{status:"approved"};
   if(provider!=="github"&&links>=1)return{status:"pending",reason:"访客含链接"};
   if(/广告|推广|优惠|赚钱/.test(text))return{status:"pending",reason:"疑似推广"};
   return{status:"approved"};
 };
 const form=sec.querySelector(".cform"),msg=sec.querySelector(".cmsg");
 form?.addEventListener("submit",async e=>{e.preventDefault();
   const content=form.content.value.trim();if(!content)return;
   const token=sessionStorage.getItem("si_token")||"";
   const provider=sessionStorage.getItem("si_provider")||"guest";
   const name=sessionStorage.getItem("si_name")||form.name.value.trim()||"访客";
   const recent=Number(sessionStorage.getItem("si_recent")||0);
   const verdict=judge({content,provider,recentCount:recent,mode:sec.dataset.mode||"smart"});
   if(verdict.status==="rejected"){msg.textContent=verdict.reason;return}
   if(!token||provider!=="github"){
     msg.textContent="评论直写仓库需要 GitHub 登录凭证，请先点 GitHub 登录。";return;
   }
   msg.textContent="提交中…";
   const comment={id:"c_"+Date.now().toString(36),slug,parentId:null,
     author:{name,provider,avatar:""},content,created:new Date().toISOString(),
     status:verdict.status,reason:verdict.reason||""};
   const postIssue=async labels=>{
     const r=await fetch(`https://api.github.com/repos/${repo}/issues`,{method:"POST",
       headers:{authorization:`Bearer ${token}`,accept:"application/vnd.github+json","content-type":"application/json"},
       body:JSON.stringify({title:`[comment] ${slug}`,...(labels?{labels}:{}),
         body:"```json\n"+JSON.stringify(comment,null,2)+"\n```"})});
     if(r.ok)return r;
     const d=await r.json().catch(()=>({}));
     const e=new Error(`GitHub ${r.status}：${d.message||"请求被拒绝"}`);e.status=r.status;throw e;
   };
   try{
     // 标签不存在/无标签权限时 GitHub 可能拒绝整单；失败后去掉标签重试一次（队列靠标题前缀识别）。
     try{await postIssue(["springice-comment",verdict.status])}
     catch(e){if(e.status===401)throw e;await postIssue(null)}
     sessionStorage.setItem("si_recent",String(recent+1));
     setTimeout(()=>sessionStorage.setItem("si_recent","0"),60000);
     const cur=list.querySelector(".muted");if(cur)list.innerHTML="";
     list.insertAdjacentHTML("beforeend",`<div class="comment"><div class="chead"><span class="avatar">${esc(name[0])}</span><strong>${esc(name)}</strong></div><p>${esc(content).replace(/\n/g,"<br>")}</p></div>`);
     msg.textContent=verdict.status==="approved"?"已发表，站长同步后其他访客可见。":"已提交，等待审核。";
     form.content.value="";
   }catch(e){
     if(e.status===401){sessionStorage.removeItem("si_token");msg.textContent="登录凭证已失效，请重新 GitHub 登录后再试。"}
     else if(e.status===403)msg.textContent="提交失败（"+e.message+"）。多为 GitHub App 未开通 Issues 写入权限，请站长在 App 设置里开通后重新授权。";
     else msg.textContent="提交失败（"+(e.message||"网络错误")+"），请稍后再试。";
   }
 });
}
