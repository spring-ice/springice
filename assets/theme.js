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
