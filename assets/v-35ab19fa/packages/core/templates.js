import {esc} from "./markdown.js";
const RAW=new Set(["content","posts","post.html","post.toc","comments.html","comments.section","post.prev","post.next","nav","list.posts","gallery.html","page.html","tokens","customCss","assets.themeCss","assets.themeJs","assets.commentsJs"]);
export function fill(tpl,vars){
 return String(tpl).replace(/\{\{([\w.]+)\}\}/g,(m,key)=>{
   let v=vars;for(const p of key.split("."))v=v?.[p];
   if(v===undefined||v===null)return "";
   return RAW.has(key)?String(v):esc(v);
 });
}
