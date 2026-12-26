// SpringIce broker：鉴权 + 评论代写（旧系统三通道恢复，结构收紧版）。
// GitHub 登录走 console 回调换票；Linux.do 走 broker 回调发签名评论凭证；
// 纯访客直接提交。评论经风险分审核：低风险自动通过写仓库，待审只进 KV
// （不进公开仓库），高风险拦截。站长在 console 审核待审。
// Secrets（Worker secret，不进仓库）：GH_CLIENT_ID/GH_CLIENT_SECRET、
// LINUXDO_CLIENT_ID/LINUXDO_CLIENT_SECRET、COMMENT_SESSION_SECRET、
// GITHUB_APP_ID/GITHUB_APP_PRIVATE_KEY/GITHUB_INSTALLATION_ID。
// Vars：SITE_URL、ALLOWED_ORIGINS、COMMENTS_REPO、OWNER_LOGIN。KV：COMMENTS_KV。
const json=(d,s=200,origin="")=>new Response(JSON.stringify(d),{status:s,headers:{"content-type":"application/json","cache-control":"no-store",
 ...(origin?{"access-control-allow-origin":origin,"access-control-allow-headers":"content-type,authorization","access-control-allow-methods":"GET,POST,OPTIONS","vary":"Origin"}:{})}});
const safeReturn=r=>{const v=String(r||"/");return v.startsWith("/")&&!v.startsWith("//")?v:"/"};
const siteOrigin=env=>{try{return new URL(env.SITE_URL).origin}catch{return ""}};
const allowedOrigin=(env,origin)=>origin&&(origin===siteOrigin(env)||String(env.ALLOWED_ORIGINS||"").split(",").map(s=>s.trim()).includes(origin));
const githubCallback=env=>`${String(env.SITE_URL||"").replace(/\/$/,"")}/console.html`;
const nowSec=()=>Math.floor(Date.now()/1000);
const b64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const b64urlText=t=>b64url(new TextEncoder().encode(t));
const unb64url=t=>Uint8Array.from(atob(t.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(t.length/4)*4,"=")),c=>c.charCodeAt(0));
const b64encodeText=t=>{const b=new TextEncoder().encode(t);let s="";for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return btoa(s)};
async function hmacKey(env){if(!env.COMMENT_SESSION_SECRET)return null;
 return crypto.subtle.importKey("raw",new TextEncoder().encode(env.COMMENT_SESSION_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"])}
async function signPayload(env,payload){const key=await hmacKey(env);if(!key)return null;
 const body=b64urlText(JSON.stringify(payload));
 const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body));
 return body+"."+b64url(sig)}
async function verifyPayload(env,token){const key=await hmacKey(env);
 if(!key||typeof token!=="string")return null;
 const[body,sig,extra]=token.split(".");if(!body||!sig||extra)return null;
 try{if(!await crypto.subtle.verify("HMAC",key,unb64url(sig),new TextEncoder().encode(body)))return null;
  const p=JSON.parse(new TextDecoder().decode(unb64url(body)));
  return p.exp&&p.exp*1000>Date.now()?p:null}catch{return null}}
async function tokenRequest(url,body,headers={}){
 const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json",accept:"application/json",...headers},body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));
 if(d.access_token)return d.access_token;
 const e=new Error(d.error||"exchange failed");e.code=d.error||"exchange_failed";throw e}
async function exchangeGithub(env,code){
 const attempts=[
  {source:"GH_CLIENT_SECRET",client_id:env.GH_CLIENT_ID,client_secret:env.GH_CLIENT_SECRET},
  {source:"GITHUB_CLIENT_SECRET",client_id:env.GITHUB_CLIENT_ID||env.GH_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET}
 ].filter((v,i,a)=>v.client_id&&v.client_secret&&a.findIndex(x=>x.client_id===v.client_id&&x.client_secret===v.client_secret)===i);
 let last;for(const{source,...a}of attempts){
  try{return await tokenRequest("https://github.com/login/oauth/access_token",{...a,code,redirect_uri:githubCallback(env)})}
  catch(e){e.source=source;last=e;if(e.code!=="incorrect_client_credentials")throw e}}
 throw last||new Error("exchange failed")}
async function githubUser(token){
 const r=await fetch("https://api.github.com/user",{headers:{authorization:`Bearer ${token}`,accept:"application/vnd.github+json","user-agent":"SpringIce-Broker"}}).catch(()=>null);
 if(!r||!r.ok)return null;const u=await r.json().catch(()=>null);
 return u&&u.id?{provider:"github",id:String(u.id),login:u.login||"",name:String(u.name||u.login||"访客").slice(0,80),avatar:String(u.avatar_url||"")}:null}
async function linuxdoIdentity(env,url,code){
 if(!env.LINUXDO_CLIENT_ID||!env.LINUXDO_CLIENT_SECRET)return null;
 const basic=btoa(env.LINUXDO_CLIENT_ID+":"+env.LINUXDO_CLIENT_SECRET);
 const tr=await fetch("https://connect.linux.do/oauth2/token",{method:"POST",
  headers:{authorization:"Basic "+basic,"content-type":"application/x-www-form-urlencoded",accept:"application/json"},
  body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:url.origin+"/auth/linuxdo/callback"})}).catch(()=>null);
 if(!tr||!tr.ok)return null;const td=await tr.json().catch(()=>null);
 if(!td?.access_token)return null;
 const ur=await fetch("https://connect.linux.do/api/user",{headers:{authorization:"Bearer "+td.access_token,accept:"application/json"}}).catch(()=>null);
 if(!ur||!ur.ok)return null;const u=await ur.json().catch(()=>null);
 if(!u||!u.id||u.active===false||u.silenced)return null;
 let avatar=String(u.avatar_template||"").replace("{size}","80");
 if(avatar.startsWith("/"))avatar="https://linux.do"+avatar;
 if(!avatar.startsWith("https://"))avatar="";
 return{provider:"linuxdo",id:String(u.id),name:String(u.name||u.username||"访客").slice(0,80),avatar}}
function pkcs1ToPkcs8(der){ // GitHub App 私钥是 PKCS#1，WebCrypto 只收 PKCS#8，包一层
 const prefix=[0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00];
 const lenBytes=n=>n<128?[n]:n<256?[0x81,n]:[0x82,n>>8,n&255];
 const octet=[0x04,...lenBytes(der.length)];
 const body=[0x02,0x01,0x00,...prefix,...octet];
 const out=new Uint8Array(1+lenBytes(body.length+der.length).length+body.length+der.length);
 let i=0;out[i++]=0x30;for(const b of lenBytes(body.length+der.length))out[i++]=b;
 out.set(body,i);out.set(der,i+body.length);return out}
async function installationToken(env){
 const pem=String(env.GITHUB_APP_PRIVATE_KEY||"").replace(/\\n/g,"\n")
  .replace(/-----BEGIN [^-]+-----/,"").replace(/-----END [^-]+-----/,"").replace(/\s+/g,"");
 if(!pem||!env.GITHUB_APP_ID||!env.GITHUB_INSTALLATION_ID){globalThis.__appStage="missing_config";return null}
 let der;try{der=unb64url(pem.replace(/\+/g,"-").replace(/\//g,"_"))}
 catch{globalThis.__appStage="key_not_base64";return null}
 let key=null;
 for(const candidate of [der,pkcs1ToPkcs8(der)]){
  try{key=await crypto.subtle.importKey("pkcs8",candidate,
   {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);break}catch{}}
 if(!key){globalThis.__appStage="key_import_failed";return null}
 const header=b64urlText(JSON.stringify({alg:"RS256",typ:"JWT"}));
 const payload=b64urlText(JSON.stringify({iat:nowSec()-60,exp:nowSec()+540,iss:String(env.GITHUB_APP_ID)}));
 const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(header+"."+payload));
 const jwt=header+"."+payload+"."+b64url(sig);
 const appHeaders={authorization:"Bearer "+jwt,accept:"application/vnd.github+json","user-agent":"SpringIce-Broker"};
 const tokenFor=async id=>{
  const r=await fetch(`https://api.github.com/app/installations/${encodeURIComponent(id)}/access_tokens`,
   {method:"POST",headers:appHeaders}).catch(()=>null);
  if(!r)return{stage:"github_unreachable"};
  if(!r.ok)return{stage:"github_http_"+r.status};
  const d=await r.json().catch(()=>null);
  return d?.token?{token:d.token}:{stage:"no_token_in_response"}};
 let res=await tokenFor(globalThis.__installationId||env.GITHUB_INSTALLATION_ID);
 if(!res.token&&res.stage==="github_http_404"){
  // App 重装后 installation ID 会变：用 JWT 列出安装，找站长账号的那个
  const lr=await fetch("https://api.github.com/app/installations?per_page=100",{headers:appHeaders}).catch(()=>null);
  const list=lr&&lr.ok?await lr.json().catch(()=>[]):[];
  const owner=String(env.OWNER_LOGIN||"").toLowerCase();
  const found=(Array.isArray(list)?list:[]).find(x=>String(x.account?.login||"").toLowerCase()===owner)
   ||(Array.isArray(list)&&list.length===1?list[0]:null);
  if(found){globalThis.__installationId=found.id;res=await tokenFor(found.id)}
  else res={stage:"installation_not_found"}}
 globalThis.__appStage=res.token?"ok":res.stage;
 return res.token||null}
const ghHeaders=token=>({authorization:`Bearer ${token}`,accept:"application/vnd.github+json","user-agent":"SpringIce-Broker"});
async function readRepoJson(env,token,branch,path){
 const r=await fetch(`https://api.github.com/repos/${env.COMMENTS_REPO}/contents/${path}?ref=${branch}`,{headers:ghHeaders(token)}).catch(()=>null);
 if(!r)return null;if(r.status===404)return{data:null,sha:null};if(!r.ok)return null;
 const d=await r.json().catch(()=>null);if(!d)return null;
 try{return{data:JSON.parse(new TextDecoder().decode(unb64url(String(d.content||"").replace(/\s+/g,"").replace(/\+/g,"-").replace(/\//g,"_")))),sha:d.sha}}
 catch{return null}}
async function writeRepoJson(env,token,branch,path,data,message){
 for(let i=0;i<2;i++){
  const cur=await readRepoJson(env,token,branch,path);if(cur===null)return false;
  const r=await fetch(`https://api.github.com/repos/${env.COMMENTS_REPO}/contents/${path}`,
   {method:"PUT",headers:{...ghHeaders(token),"content-type":"application/json"},
    body:JSON.stringify({message,branch,content:b64encodeText(JSON.stringify(data,null,2)+"\n"),...(cur.sha?{sha:cur.sha}:{})})}).catch(()=>null);
  if(r&&r.ok)return true;if(!r||(r.status!==409&&r.status!==422))return false}
 return false}
async function publishApproved(env,token,comment){
 const slug=comment.slug;
 const cur=await readRepoJson(env,token,"main",`content/comments/${slug}.json`);
 if(cur===null)return false;
 const data=cur.data&&Array.isArray(cur.data.comments)?cur.data:{slug,version:0,comments:[]};
 if(!data.comments.some(c=>c.id===comment.id))data.comments.push(comment);
 data.slug=slug;data.version=(data.version||0)+1;data.updated=new Date().toISOString();
 if(!await writeRepoJson(env,token,"main",`content/comments/${slug}.json`,data,"comment: approve "+slug))return false;
 return writeRepoJson(env,token,"gh-pages",`data/comments/${slug}.json`,data,"comment: approve "+slug)}
// 风险分审核（与 packages/comments/index.js 同规则）
const BANNED=["博彩","赌场","代开发票","刷单","兼职日结","色情视频","casino","viagra","crypto giveaway","加微信","加qq"];
function scoreComment({content,provider,author,history,guestEmailHash,mode}){
 const body=String(content).trim(),guest=provider==="guest",reasons=[];let score=0;
 const add=(p,r)=>{score+=p;reasons.push(r)};
 const text=body.toLowerCase(),chars=[...body].length,links=(body.match(/https?:\/\/|www\./gi)||[]).length;
 if(guest){add(10,"guest");if(!guestEmailHash)add(5,"guest_no_email")}
 if(links)add(guest?25:links*10,"links:"+links);
 if(links&&chars<30)add(25,"short_with_link");
 if(/(bit\.ly|tinyurl\.com|t\.co|shorturl|rebrand\.ly)\//.test(text))add(20,"shortener_link");
 const norm=text.replace(/[\s\-_.·]/g,"");
 const bannedHits=BANNED.filter(k=>norm.includes(k));
 if(bannedHits.length)add(Math.min(70,bannedHits.length*35),"banned_keyword");
 if(/(微信号|qq群|telegram|t\.me\/|whatsapp|私聊我)/.test(norm))add(30,"contact_info");
 if(/广告|推广|优惠|赚钱/.test(text))add(20,"promotion");
 const run=Math.max(0,...[...body.matchAll(/(.)\1+/gu)].map(m=>[...m[0]].length));
 if(run>=20)add(35,"repeated_chars");else if(run>=8)add(20,"repeated_chars");
 const lines=body.split("\n").map(s=>s.trim()).filter(Boolean),lc=new Map();
 for(const l of lines)lc.set(l,(lc.get(l)||0)+1);
 if([...lc.values()].some(n=>n>=3))add(20,"repeated_text");
 if(chars>1500)add(20,"long_text");else if(chars>800)add(10,"long_text");
 const sameAuthor=c=>author&&c?.author&&c.author.provider===author.provider&&String(c.author.id)===String(author.id);
 const sameEmail=c=>guestEmailHash&&c?.author?.email_hash===guestEmailHash;
 const approvedHistory=history.filter(c=>c.status==="approved"&&(sameAuthor(c)||sameEmail(c))).length;
 const pendingHistory=history.filter(c=>c.status!=="approved"&&(sameAuthor(c)||sameEmail(c))).length;
 const normalize=s=>String(s||"").trim().toLowerCase().replace(/\s+/g," ");
 if(history.some(c=>normalize(c.content||c.body)===normalize(body)))add(45,"duplicate");
 if(pendingHistory>=3)add(20,"many_pending");else if(pendingHistory>=1&&guest)add(10,"repeat_pending");
 const trusted=approvedHistory>=3;
 if(trusted)add(-30,"trusted_history");else if(approvedHistory>=1)add(-15,"approved_history");
 score=Math.min(100,Math.max(0,score));
 const hardFlag=bannedHits.length>0||reasons.includes("duplicate");
 let decision;
 if(score>=70||bannedHits.length)decision="rejected";
 else if(mode==="manual")decision="pending";
 else if(mode==="auto"&&!hardFlag)decision="approved";
 else if(!guest&&!hardFlag&&(score<=25||(trusted&&score<=50)))decision="approved";
 else decision="pending";
 return{score,reasons,decision}}
const hits=new Map();
function rateLimited(key,gap=60000,perHour=10){
 const now=Date.now(),list=(hits.get(key)||[]).filter(t=>now-t<3600000);
 if(list.length&&now-list[list.length-1]<gap)return true;
 if(list.length>=perHour)return true;
 list.push(now);hits.set(key,list);if(hits.size>5000)hits.clear();return false}
async function commentMode(env){
 try{const r=await fetch(`https://raw.githubusercontent.com/${env.COMMENTS_REPO}/main/content/config.json`,{headers:{"user-agent":"SpringIce-Broker"}});
  if(r.ok){const c=await r.json();if(["smart","auto","manual"].includes(c.comments?.mode))return c.comments.mode}}catch{}
 return "smart"}
async function submitComment(req,env,origin){
 if(!env.COMMENTS_REPO)return json({error:"comments_not_configured"},503,origin);
 const input=await req.json().catch(()=>null);if(!input)return json({error:"bad_request"},400,origin);
 const slug=String(input.slug||""),content=String(input.content||input.body||"").trim();
 if(!/^[A-Za-z0-9_-]{1,120}$/.test(slug)||!content||[...content].length>2000)
  return json({error:"invalid_body"},400,origin);
 if(typeof input.website==="string"&&input.website.trim())
  return json({ok:true,status:"pending"},201,origin); // 蜜罐假成功
 const auth=req.headers.get("authorization")||"";
 const bearer=auth.startsWith("Bearer ")?auth.slice(7).trim():"";
 let who=null;
 if(bearer){
  const signed=await verifyPayload(env,bearer);
  if(signed&&signed.kind==="comment"&&["github","linuxdo"].includes(signed.provider))who=signed;
  else who=await githubUser(bearer);
  if(!who)return json({error:"unauthorized"},401,origin);
 }
 const guest=!who;let guestEmailHash="";
 if(guest){
  const name=String(input.nickname||input.name||"").trim().replace(/\s+/g," ");
  if(!name||[...name].length>40||/[<>&"'\\/]/.test(name))return json({error:"invalid_nickname"},400,origin);
  const email=String(input.email||"").trim().toLowerCase();
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:"invalid_email"},400,origin);
  if(email){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(email));
   guestEmailHash=[...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,"0")).join("")}
  who={provider:"guest",id:"guest-"+(guestEmailHash?guestEmailHash.slice(0,16):b64urlText(name).slice(0,16)),name,avatar:""};
 }
 const ip=req.headers.get("cf-connecting-ip")||"";
 if(rateLimited(guest?"guest:"+(ip||who.name):who.provider+":"+who.id,guest?300000:60000,guest?5:10))
  return json({error:"rate_limited"},429,origin);
 const token=await installationToken(env);
 let approved=[];
 if(token){const cur=await readRepoJson(env,token,"main",`content/comments/${slug}.json`);
  approved=cur?.data?.comments||[]}
 else{try{const r=await fetch(`https://raw.githubusercontent.com/${env.COMMENTS_REPO}/main/content/comments/${slug}.json`);
  if(r.ok)approved=(await r.json()).comments||[]}catch{}}
 let pending=[];
 if(env.COMMENTS_KV){const list=await env.COMMENTS_KV.list({prefix:"pending:"});
  for(const k of list.keys){const v=await env.COMMENTS_KV.get(k.name,"json");if(v&&v.slug===slug)pending.push(v)}}
 const author={name:who.name,provider:who.provider,id:String(who.id),avatar:who.avatar||"",
  ...(guestEmailHash?{email_hash:guestEmailHash}:{})};
 const mod=scoreComment({content,provider:who.provider,author,history:[...approved,...pending],
  guestEmailHash,mode:slug==="friends-apply"?"manual":await commentMode(env)}); // 友链申请永远人工审核，不自动公开
 const comment={id:"c_"+Date.now().toString(36)+Math.random().toString(36).slice(2,7),slug,parentId:null,
  author,content,created:new Date().toISOString(),status:mod.decision,
  moderation:{score:mod.score,reasons:mod.reasons}};
 if(mod.decision==="rejected")return json({ok:true,status:"pending",score:mod.score},201,origin);
 if(mod.decision==="approved"&&token){
  const clean={...comment};delete clean.moderation;
  if(await publishApproved(env,token,clean))
   return json({ok:true,id:comment.id,status:"approved",score:mod.score,comment:clean},201,origin);
  comment.status="pending"; // 发布失败降级待审，不丢评论
 }
 if(env.COMMENTS_KV)await env.COMMENTS_KV.put("pending:"+comment.id,JSON.stringify(comment));
 else if(!token)return json({error:"broker_write_unavailable"},502,origin);
 else{ // 无 KV 时退回旧行为：待审写入 main（公开），保证功能不丢
  const cur=await readRepoJson(env,token,"main",`content/comments/${slug}.json`);
  const data=cur?.data&&Array.isArray(cur.data.comments)?cur.data:{slug,version:0,comments:[]};
  data.comments.push(comment);
  if(!await writeRepoJson(env,token,"main",`content/comments/${slug}.json`,data,"comment: pending "+slug))
   return json({error:"publish_failed"},502,origin);
 }
 return json({ok:true,id:comment.id,status:"pending",score:mod.score},201,origin)}
async function ownerOk(req,env){
 const auth=req.headers.get("authorization")||"";
 if(!auth.startsWith("Bearer "))return false;
 const u=await githubUser(auth.slice(7).trim());
 return !!u&&u.login===(env.OWNER_LOGIN||"spring-ice")}
export default{async fetch(req,env){
 const url=new URL(req.url),path=url.pathname,origin=req.headers.get("origin")||"";
 const corsOrigin=allowedOrigin(env,origin)?origin:"";
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:corsOrigin?{
  "access-control-allow-origin":corsOrigin,"access-control-allow-headers":"content-type,authorization",
  "access-control-allow-methods":"GET,POST,OPTIONS"}:{}});
 if(path==="/healthz"){
  if(!globalThis.__appWrite||Date.now()-globalThis.__appWrite.at>300000)
   globalThis.__appWrite={at:Date.now(),ok:!!await installationToken(env)};
  return json({ok:true,role:"broker",
  features:["github","linuxdo","guest","comments"],
  comments:!!(env.COMMENTS_REPO&&env.GITHUB_APP_PRIVATE_KEY),
  app_write:globalThis.__appWrite.ok,app_stage:globalThis.__appStage||"unknown",
  pending_store:env.COMMENTS_KV?"kv":"repo"},200,corsOrigin);}
 if(path==="/auth/github"){
  const ret=safeReturn(url.searchParams.get("return"));
  const auth=`https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(env.GH_CLIENT_ID||env.GITHUB_CLIENT_ID||"")}&redirect_uri=${encodeURIComponent(githubCallback(env))}`;
  return Response.redirect(`${auth}&state=${encodeURIComponent(ret)}`,302);
 }
 if(path==="/auth/linuxdo"){
  const ret=safeReturn(url.searchParams.get("return"));
  const state=await signPayload(env,{kind:"state",provider:"linuxdo",return_to:ret,nonce:crypto.randomUUID(),exp:nowSec()+600})||ret;
  const auth=`https://connect.linux.do/oauth2/authorize?client_id=${encodeURIComponent(env.LINUXDO_CLIENT_ID||"")}&response_type=code&scope=${encodeURIComponent("openid profile")}&redirect_uri=${encodeURIComponent(url.origin+"/auth/linuxdo/callback")}`;
  return Response.redirect(`${auth}&state=${encodeURIComponent(state)}`,302);
 }
 if(path==="/auth/linuxdo/callback"){
  const state=await verifyPayload(env,url.searchParams.get("state")||"");
  const ret=safeReturn(state?.return_to||url.searchParams.get("state"));
  const who=await linuxdoIdentity(env,url,url.searchParams.get("code")||"");
  if(!who)return Response.redirect(`${env.SITE_URL}${ret}${ret.includes("?")?"&":"?"}error=auth_failed`,302);
  const token=await signPayload(env,{kind:"comment",...who,exp:nowSec()+3600});
  if(!token)return Response.redirect(`${env.SITE_URL}${ret}?error=auth_failed`,302);
  const frag=new URLSearchParams({comment_token:token,provider:"linuxdo",name:who.name});
  return Response.redirect(`${env.SITE_URL}${ret}#${frag}`,302);
 }
 if(path==="/auth/github/callback"){
  const ret=safeReturn(url.searchParams.get("state"));
  return Response.redirect(`${env.SITE_URL}${ret}${ret.includes("?")?"&":"?"}error=auth_failed`,302);
 }
 if(path==="/console/exchange"&&req.method==="POST"){
  if(origin&&!corsOrigin)return json({error:"forbidden_origin"},403);
  try{const{code}=await req.json();const token=await exchangeGithub(env,code);
   const me=await githubUser(token);return json({token,login:me?.login||""},200,corsOrigin)}
  catch(e){return json({error:"auth failed: "+(e.code||e.message||"unknown"),reason:e.code||"unknown",credential_source:e.source||null},502,corsOrigin)}
 }
 if(path==="/comments"&&req.method==="POST"){
  if(!corsOrigin)return json({error:"forbidden_origin"},403);
  return submitComment(req,env,corsOrigin);
 }
 if(path==="/comments/pending"&&req.method==="GET"){
  if(!corsOrigin)return json({error:"forbidden_origin"},403);
  if(!await ownerOk(req,env))return json({error:"unauthorized"},401,corsOrigin);
  const items=[];
  if(env.COMMENTS_KV){const list=await env.COMMENTS_KV.list({prefix:"pending:"});
   for(const k of list.keys){const v=await env.COMMENTS_KV.get(k.name,"json");if(v)items.push(v)}}
  items.sort((a,b)=>String(b.created).localeCompare(String(a.created)));
  return json({items},200,corsOrigin);
 }
 if(path==="/comments/moderate"&&req.method==="POST"){
  if(!corsOrigin)return json({error:"forbidden_origin"},403);
  if(!await ownerOk(req,env))return json({error:"unauthorized"},401,corsOrigin);
  const{id,action}=await req.json().catch(()=>({}));
  if(!id||!env.COMMENTS_KV)return json({error:"not_found"},404,corsOrigin);
  const comment=await env.COMMENTS_KV.get("pending:"+id,"json");
  if(!comment)return json({error:"not_found"},404,corsOrigin);
  if(action==="approve"){
   const token=await installationToken(env);
   if(!token)return json({error:"broker_write_unavailable"},502,corsOrigin);
   const clean={...comment,status:"approved"};delete clean.moderation;
   if(clean.author)delete clean.author.email_hash;
   if(!await publishApproved(env,token,clean))return json({error:"publish_failed"},502,corsOrigin);
  }
  await env.COMMENTS_KV.delete("pending:"+id);
  return json({ok:true},200,corsOrigin);
 }
 return json({error:"not found"},404,corsOrigin);
}};
