// SpringIce broker：只管登录换票、评论写入与审核分流。不代理页面、不做缓存层。
// Secrets（Worker secret，不进仓库）：GH_CLIENT_ID/GH_CLIENT_SECRET、LINUXDO_CLIENT_ID/LINUXDO_CLIENT_SECRET、
// GH_WRITE_TOKEN（仅本仓库 contents 写）、OWNER_LOGIN。KV 绑定：COMMENTS_KV。变量：REPO、SITE_URL。
import {judgeComment} from "../../../packages/comments/index.js";
const json=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{"content-type":"application/json","access-control-allow-origin":"*","access-control-allow-headers":"content-type,authorization","access-control-allow-methods":"GET,POST,OPTIONS"}});
const b64=s=>btoa(unescape(encodeURIComponent(s)));
const unb64=s=>decodeURIComponent(escape(atob(s.replace(/\n/g,""))));
async function gh(env,path,opts={}){
 const r=await fetch(`https://api.github.com/repos/${env.REPO}${path}`,{...opts,
  headers:{authorization:`Bearer ${env.GH_WRITE_TOKEN}`,accept:"application/vnd.github+json","content-type":"application/json","user-agent":"SpringIce-Broker"}});
 if(!r.ok)throw new Error("github "+r.status);return r.json();
}
async function readJson(env,path,branch,fallback){
 try{const d=await gh(env,`/contents/${path}?ref=${branch}`);return{data:JSON.parse(unb64(d.content)),sha:d.sha}}
 catch{return{data:fallback,sha:undefined}}
}
async function writeJson(env,path,branch,data,message,sha){
 await gh(env,`/contents/${path}`,{method:"PUT",body:JSON.stringify(
  {message,branch,content:b64(JSON.stringify(data,null,2)),...(sha?{sha}:{})})});
}
async function publishComment(env,comment){
 const path=`content/comments/${comment.slug}.json`;
 const {data,sha}=await readJson(env,path,"main",{slug:comment.slug,version:0,comments:[]});
 data.comments.push(comment);data.version=(data.version||0)+1;data.updated=new Date().toISOString();
 await writeJson(env,path,"main",data,"comment: "+comment.slug,sha);
 const pub=await readJson(env,`data/comments/${comment.slug}.json`,"gh-pages",{slug:comment.slug,version:0,comments:[]});
 await writeJson(env,`data/comments/${comment.slug}.json`,"gh-pages",data,"comment: "+comment.slug,pub.sha);
 if(env.CF_ZONE_ID&&env.CF_PURGE_TOKEN){
   await fetch(`https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/purge_cache`,
    {method:"POST",headers:{authorization:`Bearer ${env.CF_PURGE_TOKEN}`,"content-type":"application/json"},
     body:JSON.stringify({files:[`${env.SITE_URL}/data/comments/${comment.slug}.json`]})}).catch(()=>{});
 }
}
async function exchange(env,provider,code){
 const conf=provider==="github"
  ?{url:"https://github.com/login/oauth/access_token",id:env.GH_CLIENT_ID,secret:env.GH_CLIENT_SECRET}
  :{url:"https://connect.linux.do/oauth2/token",id:env.LINUXDO_CLIENT_ID,secret:env.LINUXDO_CLIENT_SECRET};
 const r=await fetch(conf.url,{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},
  body:JSON.stringify({client_id:conf.id,client_secret:conf.secret,code,grant_type:"authorization_code"})});
 const d=await r.json();return d.access_token;
}
export default{async fetch(req,env){
 const url=new URL(req.url),path=url.pathname;
 if(req.method==="OPTIONS")return json({});
 if(path==="/healthz")return json({ok:true,features:["comments","github","linuxdo"]});
 if(path==="/auth/github"||path==="/auth/linuxdo"){
   const provider=path.endsWith("github")?"github":"linuxdo";
   const ret=url.searchParams.get("return")||"/";
   const auth=provider==="github"
     ?`https://github.com/login/oauth/authorize?client_id=${env.GH_CLIENT_ID}&scope=public_repo`
     :`https://connect.linux.do/oauth2/authorize?client_id=${env.LINUXDO_CLIENT_ID}&response_type=code`;
   return Response.redirect(`${auth}&state=${encodeURIComponent(ret)}`,302);
 }
 if(path==="/auth/github/callback"||path==="/auth/linuxdo/callback"){
   const provider=path.includes("github")?"github":"linuxdo";
   const token=await exchange(env,provider,url.searchParams.get("code"));
   const ret=url.searchParams.get("state")||"/";
   return Response.redirect(`${env.SITE_URL}${ret}#token=${token}`,302);
 }
 if(path==="/console/exchange"&&req.method==="POST"){
   const {code}=await req.json();const token=await exchange(env,"github",code);
   const me=await fetch("https://api.github.com/user",{headers:{authorization:`Bearer ${token}`}}).then(r=>r.json());
   return json({token,login:me.login});
 }
 if(path==="/comments"&&req.method==="POST"){
   const body=await req.json();
   const ip=req.headers.get("cf-connecting-ip")||"unknown";
   const recent=Number(await env.COMMENTS_KV.get("rate:"+ip)||0);
   const verdict=judgeComment({content:body.content,provider:body.identity?.provider||"guest",recentCount:recent});
   await env.COMMENTS_KV.put("rate:"+ip,String(recent+1),{expirationTtl:60});
   if(verdict.status==="rejected")return json({status:"rejected",reason:verdict.reason});
   const comment={id:"c_"+Date.now().toString(36),slug:body.slug,parentId:body.parentId||null,
     author:{name:body.identity?.name||body.name||"访客",provider:body.identity?.provider||"guest",avatar:body.identity?.avatar||""},
     content:String(body.content).trim(),created:new Date().toISOString(),status:verdict.status,reason:verdict.reason||""};
   if(verdict.status==="pending"){
     await env.COMMENTS_KV.put("pending:"+comment.id,JSON.stringify(comment));
     return json({status:"pending"});
   }
   await publishComment(env,comment);
   return json({status:"approved",comment});
 }
 const isOwner=async()=>{
   const t=(req.headers.get("authorization")||"").replace("Bearer ","");
   if(!t)return false;
   const me=await fetch("https://api.github.com/user",{headers:{authorization:`Bearer ${t}`}}).then(r=>r.json()).catch(()=>({}));
   return me.login===env.OWNER_LOGIN;
 };
 if(path==="/comments/pending"){
   if(!await isOwner())return json({error:"unauthorized"},401);
   const list=await env.COMMENTS_KV.list({prefix:"pending:"});const items=[];
   for(const k of list.keys)items.push(JSON.parse(await env.COMMENTS_KV.get(k.name)));
   return json({items});
 }
 if(path==="/comments/moderate"&&req.method==="POST"){
   if(!await isOwner())return json({error:"unauthorized"},401);
   const {id,action}=await req.json();
   const raw=await env.COMMENTS_KV.get("pending:"+id);
   if(!raw)return json({error:"not found"},404);
   const comment=JSON.parse(raw);
   await env.COMMENTS_KV.delete("pending:"+id);
   if(action==="approve"){comment.status="approved";delete comment.reason;await publishComment(env,comment)}
   return json({ok:true});
 }
 return json({error:"not found"},404);
}};
