document.getElementById("themeToggle")?.addEventListener("click",()=>{
 const next=document.documentElement.dataset.theme==="dark"?"light":"dark";
 document.documentElement.dataset.theme=next;localStorage.setItem("theme",next)});
document.querySelectorAll(".copy").forEach(b=>b.addEventListener("click",async()=>{
 await navigator.clipboard.writeText(b.parentElement.querySelector("code").innerText);b.textContent="已复制";
 setTimeout(()=>b.textContent="复制",1200)}));
document.querySelectorAll(".gallery img").forEach(img=>img.addEventListener("click",()=>{
 const o=document.createElement("div");o.style.cssText="position:fixed;inset:0;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;z-index:50;cursor:zoom-out";
 o.innerHTML=`<img src="${img.src}" style="max-width:94vw;max-height:94vh;border-radius:10px">`;
 o.onclick=()=>o.remove();document.body.append(o)}));

// 阅读进度条
const progressBar=document.querySelector(".reading-progress i");
if(progressBar){
 const onScroll=()=>{const h=document.documentElement;
  const max=h.scrollHeight-h.clientHeight;
  progressBar.style.width=(max>0?Math.min(100,h.scrollTop/max*100):0)+"%"};
 addEventListener("scroll",onScroll,{passive:true});onScroll();
}
// 首页打字机副标题（静态短句轮换，尊重减少动态偏好）
const typer=document.querySelector(".typer");
if(typer&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
 let lines=[];try{lines=JSON.parse(typer.dataset.lines||"[]")}catch{}
 if(lines.length>1){
  let li=0,pos=lines[0].length,del=false;
  const tick=()=>{const cur=lines[li];
   typer.textContent=cur.slice(0,pos);
   let wait=del?36:95;
   if(!del&&pos===cur.length){del=true;wait=2200}
   else if(del&&pos===0){del=false;li=(li+1)%lines.length;wait=350}
   else pos+=del?-1:1;
   setTimeout(tick,wait)};
  setTimeout(tick,2200);
 }
}
// 分享海报：浏览器 canvas 本地生成，不上传、不引库
document.querySelectorAll(".share-poster").forEach(btn=>btn.addEventListener("click",()=>{
 const W=900,H=1200,c=document.createElement("canvas");c.width=W;c.height=H;
 const x=c.getContext("2d");
 const g=x.createLinearGradient(0,0,W,H);g.addColorStop(0,"#123a52");g.addColorStop(1,"#0e5f56");
 x.fillStyle=g;x.fillRect(0,0,W,H);
 x.fillStyle="rgba(255,255,255,.08)";x.beginPath();x.arc(W-120,140,260,0,7);x.fill();
 x.beginPath();x.arc(90,H-160,200,0,7);x.fill();
 x.fillStyle="#bfe6f7";x.font="600 34px system-ui,sans-serif";
 x.fillText(btn.dataset.site||"",80,150);
 x.fillStyle="#ffffff";x.font="700 64px Georgia,'Songti SC',serif";
 const title=btn.dataset.title||"";let line="",y=330;
 for(const ch of title){if(x.measureText(line+ch).width>W-160){x.fillText(line,80,y);y+=92;line=ch}else line+=ch}
 if(line)x.fillText(line,80,y);
 x.fillStyle="#bfe6f7";x.font="30px system-ui,sans-serif";
 x.fillText(btn.dataset.date||"",80,y+110);
 x.fillStyle="rgba(255,255,255,.85)";x.font="28px ui-monospace,monospace";
 const url=btn.dataset.url||"";let uline="",uy=H-190;
 for(const ch of url){if(x.measureText(uline+ch).width>W-160){x.fillText(uline,80,uy);uy+=44;uline=ch}else uline+=ch}
 if(uline)x.fillText(uline,80,uy);
 x.fillStyle="#8fd8c8";x.font="26px system-ui,sans-serif";
 x.fillText("打开链接阅读全文",80,H-80);
 c.toBlob(b=>{const a=document.createElement("a");
  a.href=URL.createObjectURL(b);a.download="springice-share.png";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000)},"image/png");
}));
