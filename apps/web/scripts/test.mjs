import assert from "node:assert";
import {renderMarkdown,parseFrontmatter} from "../../../packages/core/markdown.js";
import {buildSite} from "../../../packages/core/pages.js";
import {judgeComment} from "../../../packages/comments/index.js";
import {affectedUrls} from "../../../packages/cache/index.js";
import fs from "node:fs";
const {html,toc}=renderMarkdown("# 标题\n\n正文 **粗** [链](https://example.com)\n\n:::note 提示\n内容\n:::");
assert(html.includes("<strong>粗</strong>")&&html.includes("callout")&&toc.length===1);
assert(parseFrontmatter("---\ntitle: 你好\ntags: [a, b]\n---\n正文").data.tags.length===2);
assert(judgeComment({content:"加微信看广告",provider:"guest"}).status==="rejected");
assert(judgeComment({content:"看看 https://example.com",provider:"guest"}).status==="pending");
assert(judgeComment({content:"写得好",provider:"github"}).status==="approved");
assert(affectedUrls("publish",{slug:"a"}).includes("/posts/a/"));
const config=JSON.parse(fs.readFileSync("content/config.json","utf8"));
const templates={};for(const f of fs.readdirSync("themes/default/templates"))
  templates[f.replace(".html","")]=fs.readFileSync(`themes/default/templates/${f}`,"utf8");
const {files}=buildSite({config,posts:[parseFrontmatter(fs.readFileSync("content/posts/hello-springice.md","utf8"))],
  pages:[],commentsBySlug:{},manifest:{images:[]},
  theme:{templates,css:"",js:""},assetVersion:"t"});
assert(files.get("index.html").includes("你好，春天的冰"));
assert(files.get("sitemap.xml").includes("hello-springice"));
assert(!files.get("data/index.json").includes("pending"));
console.log("tests ok");

// broker 只鉴权：healthz 标明 auth-only，评论内容接口不存在
const broker=(await import("../../broker/src/index.js")).default;
const env={SITE_URL:"https://blog.example.com",GH_CLIENT_ID:"x",LINUXDO_CLIENT_ID:"y"};
const hz=await broker.fetch(new Request("https://auth.example.com/healthz"),env);
const hzj=await hz.json();assert(hzj.ok&&hzj.role==="auth-only");
for(const path of ["/comments","/comments/pending","/comments/moderate"]){
 const r=await broker.fetch(new Request("https://auth.example.com"+path,{method:"POST",body:"{}"}),env);
 assert(r.status===404,path+" should 404");
}
const login=await broker.fetch(new Request("https://auth.example.com/auth/github?return=/console.html"),env);
assert(login.status===302&&login.headers.get("location").includes("github.com/login/oauth"));
const evil=await broker.fetch(new Request("https://auth.example.com/auth/github?return=//evil.example"),env);
assert(!decodeURIComponent(evil.headers.get("location")).includes("evil.example"));
console.log("broker auth-only ok");
