// 评论审核：旧系统风险分模型（0 干净 .. 100 垃圾），broker 与前端共用同一规则。
// 低风险登录用户自动通过，高风险直接拦截，中间进待审；访客默认待审。
export const DEFAULT_BANNED=["博彩","赌场","代开发票","刷单","兼职日结","色情视频","casino","viagra","crypto giveaway","加微信","加qq"];
export function scoreComment({content="",provider="guest",author=null,history=[],guestEmailHash="",mode="smart",cfg={}}={}){
 const body=String(content).trim(),guest=provider==="guest";
 const approveScore=cfg.approveScore??25,rejectScore=cfg.rejectScore??70,trustedCount=cfg.trustedCount??3;
 const banned=cfg.banned||DEFAULT_BANNED;
 const reasons=[];let score=0;const add=(p,r)=>{score+=p;reasons.push(r)};
 const text=body.toLowerCase(),chars=[...body].length;
 const links=(body.match(/https?:\/\/|www\./gi)||[]).length;
 if(!body||chars>2000)return{score:100,reasons:["invalid_body"],decision:"rejected",status:"rejected"};
 if(guest){add(10,"guest");if(!guestEmailHash)add(5,"guest_no_email")}
 if(links)add(guest?25:links*10,"links:"+links);
 if(links&&chars<30)add(25,"short_with_link");
 if(/(bit\.ly|tinyurl\.com|t\.co|shorturl|rebrand\.ly)\//.test(text))add(20,"shortener_link");
 const norm=text.replace(/[\s\-_.·]/g,"");
 const bannedHits=banned.filter(k=>k&&norm.includes(String(k).toLowerCase().replace(/[\s\-_.·]/g,"")));
 if(bannedHits.length)add(Math.min(70,bannedHits.length*35),"banned_keyword");
 if(/(微信号|qq群|telegram|t\.me\/|whatsapp|私聊我)/.test(norm))add(30,"contact_info");
 if(/广告|推广|优惠|赚钱/.test(text))add(20,"promotion");
 const run=Math.max(0,...[...body.matchAll(/(.)\1+/gu)].map(m=>[...m[0]].length));
 if(run>=20)add(35,"repeated_chars");else if(run>=8)add(20,"repeated_chars");
 const lines=body.split("\n").map(s=>s.trim()).filter(Boolean);
 const lc=new Map();for(const l of lines)lc.set(l,(lc.get(l)||0)+1);
 if([...lc.values()].some(n=>n>=3))add(20,"repeated_text");
 if((body.match(/[!！?？]{2,}/g)||[]).join("").length>=6)add(10,"excessive_punctuation");
 if(chars>1500)add(20,"long_text");else if(chars>800)add(10,"long_text");
 const sameAuthor=c=>author&&c?.author&&c.author.provider===author.provider&&String(c.author.id)===String(author.id);
 const sameEmail=c=>guestEmailHash&&c?.author?.email_hash===guestEmailHash;
 const approvedHistory=history.filter(c=>c.status==="approved"&&(sameAuthor(c)||sameEmail(c))).length;
 const pendingHistory=history.filter(c=>c.status!=="approved"&&(sameAuthor(c)||sameEmail(c))).length;
 const normalize=s=>String(s||"").trim().toLowerCase().replace(/\s+/g," ");
 if(history.some(c=>normalize(c.content||c.body)===normalize(body)))add(45,"duplicate");
 if(pendingHistory>=3)add(20,"many_pending");else if(pendingHistory>=1&&guest)add(10,"repeat_pending");
 const trusted=approvedHistory>=trustedCount;
 if(trusted)add(-30,"trusted_history");else if(approvedHistory>=1)add(-15,"approved_history");
 score=Math.min(100,Math.max(0,score));
 const hardFlag=bannedHits.length>0||reasons.includes("duplicate");
 let decision;
 if(score>=rejectScore||bannedHits.length)decision="rejected";
 else if(mode==="manual")decision="pending";
 else if(mode==="auto"&&!hardFlag)decision="approved";
 else if(!guest&&!hardFlag&&(score<=approveScore||(trusted&&score<=50)))decision="approved";
 else decision="pending";
 return{score,reasons,decision,status:decision,trusted,approvedHistory};
}
export function judgeComment({content="",provider="guest",recentCount=0,mode="smart"}={}){
 if(recentCount>=2)return{status:"rejected",reason:"发表太频繁",score:100,reasons:["rate_limited"]};
 const r=scoreComment({content,provider,mode});
 const reason=r.reasons.includes("banned_keyword")?"命中违禁词":r.reasons.some(x=>x.startsWith("links"))?"含链接待审核":r.decision==="pending"?"等待审核":"";
 return{status:r.decision,reason,score:r.score,reasons:r.reasons};
}
