const BANNED=["加微信","加qq","博彩","代开发票"];
export function judgeComment({content="",provider="guest",recentCount=0,mode="smart"}={}){
 const text=String(content).trim();
 if(!text||text.length>2000)return{status:"rejected",reason:"内容为空或过长"};
 const norm=text.toLowerCase().replace(/[\s\-_.·]/g,"");
 if(BANNED.some(w=>norm.includes(w)))return{status:"rejected",reason:"命中违禁词"};
 const links=(text.match(/https?:\/\/|www\./gi)||[]).length;
 if(links>=3)return{status:"rejected",reason:"链接过多"};
 if(recentCount>=2)return{status:"rejected",reason:"发表太频繁"};
 if(mode==="manual")return{status:"pending",reason:"人工审核模式"};
 if(mode==="auto")return{status:"approved"};
 if(provider!=="github"&&links>=1)return{status:"pending",reason:"访客含链接"};
 if(/广告|推广|优惠|赚钱/.test(text))return{status:"pending",reason:"疑似推广"};
 return{status:"approved"};
}
