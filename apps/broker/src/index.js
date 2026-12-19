// SpringIce broker：只负责鉴权。GitHub/Linux.do 登录回调、换票、发临时凭证。
// 不接收评论内容、不写仓库、不存待审数据。评论由前端拿凭证直写仓库（见 apps/web/src/comments.js）。
// Secrets（Worker secret，不进仓库）：GH_CLIENT_ID/GH_CLIENT_SECRET、LINUXDO_CLIENT_ID/LINUXDO_CLIENT_SECRET。
// 变量：SITE_URL。无需 KV、无需仓库写令牌。
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{"content-type":"application/json","access-control-allow-origin":"*","access-control-allow-headers":"content-type,authorization","access-control-allow-methods":"GET,POST,OPTIONS"}});
const safeReturn=r=>{const v=String(r||"/");return v.startsWith("/")&&!v.startsWith("//")?v:"/"};
async function exchange(env,provider,code){
 const conf=provider==="github"
  ?{url:"https://github.com/login/oauth/access_token",id:env.GH_CLIENT_ID,secret:env.GH_CLIENT_SECRET}
  :{url:"https://connect.linux.do/oauth2/token",id:env.LINUXDO_CLIENT_ID,secret:env.LINUXDO_CLIENT_SECRET};
 const r=await fetch(conf.url,{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},
  body:JSON.stringify({client_id:conf.id,client_secret:conf.secret,code,grant_type:"authorization_code"})});
 const d=await r.json().catch(()=>({}));
 if(!d.access_token)throw new Error("exchange failed");
 return d.access_token;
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
     ?`https://github.com/login/oauth/authorize?client_id=${env.GH_CLIENT_ID}&scope=public_repo`
     :`https://connect.linux.do/oauth2/authorize?client_id=${env.LINUXDO_CLIENT_ID}&response_type=code`;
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
   }catch{const ret=safeReturn(url.searchParams.get("state"));
     return Response.redirect(`${env.SITE_URL}${ret}${ret.includes("?")?"&":"?"}error=auth_failed&error_description=${encodeURIComponent("换票失败，请重新登录")}`,302)}
 }
 if(path==="/console/exchange"&&req.method==="POST"){
   try{
     const {code}=await req.json();
     const token=await exchange(env,"github",code);
     const me=await identity("github",token);
     return json({token,login:me.name});
   }catch{return json({error:"auth failed"},502)}
 }
 return json({error:"not found"},404);
}};
