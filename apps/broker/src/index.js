// SpringIce broker：只负责鉴权。GitHub/Linux.do 登录回调、换票、发临时凭证。
// 不接收评论内容、不写仓库、不存待审数据。评论由前端拿凭证直写仓库（见 apps/web/src/comments.js）。
// Secrets（Worker secret，不进仓库）：GH_CLIENT_ID/GH_CLIENT_SECRET、LINUXDO_CLIENT_ID/LINUXDO_CLIENT_SECRET。
// 兼容旧部署保留的 GITHUB_CLIENT_SECRET：仅当 GH_CLIENT_SECRET 被 GitHub 判定无效时重试一次。
// 变量：SITE_URL。无需 KV、无需仓库写令牌。
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{"content-type":"application/json","access-control-allow-origin":"*","access-control-allow-headers":"content-type,authorization","access-control-allow-methods":"GET,POST,OPTIONS"}});
const safeReturn=r=>{const v=String(r||"/");return v.startsWith("/")&&!v.startsWith("//")?v:"/"};
const githubCallback=env=>`${String(env.SITE_URL||"").replace(/\/$/,"")}/console.html`;
async function tokenRequest(url,body){
 const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},
  body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));
 if(d.access_token)return d.access_token;
 const e=new Error(d.error||"exchange failed");
 e.code=d.error||"exchange_failed";
 throw e;
}
async function exchange(env,provider,code){
 if(provider!=="github"){
  return tokenRequest("https://connect.linux.do/oauth2/token",{
   client_id:env.LINUXDO_CLIENT_ID,client_secret:env.LINUXDO_CLIENT_SECRET,code,
   grant_type:"authorization_code"});
 }
 const attempts=[
  {source:"GH_CLIENT_SECRET",client_id:env.GH_CLIENT_ID,client_secret:env.GH_CLIENT_SECRET},
  {source:"GITHUB_CLIENT_SECRET",client_id:env.GITHUB_CLIENT_ID||env.GH_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET}
 ].filter((v,i,a)=>v.client_id&&v.client_secret&&a.findIndex(x=>x.client_id===v.client_id&&x.client_secret===v.client_secret)===i);
 let lastError;
 for(const {source,...attempt} of attempts){
  try{
   return await tokenRequest("https://github.com/login/oauth/access_token",{
    ...attempt,code,redirect_uri:githubCallback(env)});
  }catch(e){
   e.source=source;
   lastError=e;
   // 只有凭据无效时才尝试旧 secret；code 无效/过期时立即返回，避免掩盖真实原因。
   if(e.code!=="incorrect_client_credentials")throw e;
  }
 }
 throw lastError||new Error("exchange failed");
}
async function identity(provider,token){
 try{
  if(provider==="github"){
   const me=await fetch("https://api.github.com/user",{headers:{authorization:`Bearer ${token}`,"user-agent":"SpringIce-Broker"}}).then(r=>r.json());
   return{name:me.login||"",avatar:me.avatar_url||""};
  }
  const me=await fetch("https://connect.linux.do/api/user",{headers:{authorization:`Bearer ${token}`}}).then(r=>r.json());
  return{name:me.username||me.name||"",avatar:me.avatar_url||""};
 }catch{return{name:"",avatar:""}}
}
export default{async fetch(req,env){
 const url=new URL(req.url),path=url.pathname;
 if(req.method==="OPTIONS")return json({});
 if(path==="/healthz")return json({ok:true,role:"auth-only",features:["github","linuxdo"]});
 if(path==="/auth/github"||path==="/auth/linuxdo"){
   const provider=path.endsWith("github")?"github":"linuxdo";
   const ret=safeReturn(url.searchParams.get("return"));
   const auth=provider==="github"
     ?`https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(env.GH_CLIENT_ID)}&redirect_uri=${encodeURIComponent(githubCallback(env))}`
     :`https://connect.linux.do/oauth2/authorize?client_id=${encodeURIComponent(env.LINUXDO_CLIENT_ID)}&response_type=code`;
   return Response.redirect(`${auth}&state=${encodeURIComponent(ret)}`,302);
 }
 if(path==="/auth/github/callback"||path==="/auth/linuxdo/callback"){
   const provider=path.includes("github")?"github":"linuxdo";
   try{
     const token=await exchange(env,provider,url.searchParams.get("code"));
     const me=await identity(provider,token);
     const ret=safeReturn(url.searchParams.get("state"));
     const frag=new URLSearchParams({token,provider,name:me.name,avatar:me.avatar});
     return Response.redirect(`${env.SITE_URL}${ret}#${frag}`,302);
   }catch(e){const ret=safeReturn(url.searchParams.get("state"));
     return Response.redirect(`${env.SITE_URL}${ret}${ret.includes("?")?"&":"?"}error=auth_failed&error_description=${encodeURIComponent("换票失败："+(e.code||e.message||"unknown"))}`,302)}
 }
 if(path==="/console/exchange"&&req.method==="POST"){
   try{
     const {code}=await req.json();
     const token=await exchange(env,"github",code);
     const me=await identity("github",token);
     return json({token,login:me.name});
   }catch(e){return json({error:"auth failed: "+(e.code||e.message||"unknown"),reason:e.code||"unknown",credential_source:e.source||null},502)}
 }
 return json({error:"not found"},404);
}};
