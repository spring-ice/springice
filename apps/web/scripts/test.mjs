import assert from "node:assert";
import {renderMarkdown,parseFrontmatter} from "../../../packages/core/markdown.js";
import {buildSite} from "../../../packages/core/pages.js";
import {judgeComment} from "../../../packages/comments/index.js";
import {affectedUrls,prewarmOrder} from "../../../packages/cache/index.js";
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

// broker 代写三通道：healthz 标明 broker，评论接口存在且有来源/鉴权门
const broker=(await import("../../broker/src/index.js")).default;
const env={SITE_URL:"https://blog.example.com",GH_CLIENT_ID:"x",LINUXDO_CLIENT_ID:"y",COMMENTS_REPO:"a/b",GITHUB_APP_PRIVATE_KEY:"x"};
const hz=await broker.fetch(new Request("https://auth.example.com/healthz"),env);
const hzj=await hz.json();assert(hzj.ok&&hzj.role==="broker"&&hzj.features.includes("guest"));
const noOrigin=await broker.fetch(new Request("https://auth.example.com/comments",{method:"POST",body:"{}"}),env);
assert(noOrigin.status===403);
const pendingNoAuth=await broker.fetch(new Request("https://auth.example.com/comments/pending",
 {headers:{origin:"https://blog.example.com"}}),env);
assert(pendingNoAuth.status===401);
const linuxdo=await broker.fetch(new Request("https://auth.example.com/auth/linuxdo?return=/posts/a/"),env);
assert(linuxdo.status===302&&linuxdo.headers.get("location").includes("connect.linux.do"));
const login=await broker.fetch(new Request("https://auth.example.com/auth/github?return=/console.html"),env);
assert(login.status===302&&login.headers.get("location").includes("github.com/login/oauth"));
assert(decodeURIComponent(login.headers.get("location")).includes("redirect_uri=https://blog.example.com/console.html"));
assert(!login.headers.get("location").includes("scope=public_repo"));
const evil=await broker.fetch(new Request("https://auth.example.com/auth/github?return=//evil.example"),env);
assert(!decodeURIComponent(evil.headers.get("location")).includes("evil.example"));
console.log("broker three-channel ok");

// 修复回归：大图分块 base64、审核绕过、中文标签、根列表、sitemap about、空评论表单
const bytesToB64=b=>{let s="";const CH=0x8000;for(let i=0;i<b.length;i+=CH)s+=String.fromCharCode.apply(null,b.subarray(i,i+CH));return btoa(s)};
const big=new Uint8Array(2*1024*1024).map((_,i)=>i%251);
assert(atob(bytesToB64(big)).length===big.length);
assert(judgeComment({content:"加qq聊",provider:"github"}).status==="rejected");
assert(judgeComment({content:"看 www.example.com",provider:"guest"}).status==="pending");
assert(judgeComment({content:"好文",provider:"github",mode:"manual"}).status==="pending");
assert(judgeComment({content:"推广广告",provider:"github",mode:"auto"}).status==="approved");
const {slugify}=await import("../../../packages/core/slug.js");
assert(slugify("博客")!==slugify("日常")&&slugify("博客")!=="post");
assert(files.get("category/index.html")&&files.get("tag/index.html"));
assert(files.get("sitemap.xml").includes("/category/"));
const aboutFiles=buildSite({config,posts:[],pages:[parseFrontmatter("---\ntitle: 关于\nslug: about\ncomments: false\n---\n你好")],
 commentsBySlug:{},manifest:{images:[]},theme:{templates,css:"",js:""},assetVersion:"t"}).files;
assert(aboutFiles.get("sitemap.xml").includes("/about/"));
assert(!aboutFiles.get("about/index.html").includes("cform"));
assert(!aboutFiles.get("search/index.html").includes("cform"));
assert(affectedUrls("publish",{slug:"a",categorySlug:"c",tagSlugs:["t"]}).includes("/category/c/"));
assert(affectedUrls("media",{manifestUrl:"https://img.example.com/manifest.json"}).includes("https://img.example.com/manifest.json"));
assert(prewarmOrder(["https://img.example.com/manifest.json","/"]).includes("https://img.example.com/manifest.json"));
assert(files.get("gallery/index.html").includes("manifest.json"));
console.log("regression ok");
assert(files.get("posts/hello-springice/index.html").includes('data-mode="smart"'));
assert(files.get("posts/hello-springice/index.html").includes("访客均可评论"));

// 登录回归：GitHub App 回调直达 console.html?code= 时 console 必须换票，不能停登录卡
const consoleMain=fs.readFileSync("apps/console/js/main.js","utf8");
assert(consoleMain.includes("/console/exchange")&&consoleMain.includes('query.get("code")'));
assert(consoleMain.includes("authError"));
const cbFail=await broker.fetch(new Request("https://auth.example.com/auth/github/callback?code=bad&state=%2Fconsole.html"),
 {...env,GH_CLIENT_SECRET:"x"});
assert(cbFail.status===302&&cbFail.headers.get("location").includes("error=auth_failed"));
console.log("login exchange ok");

// 9 项借鉴回归：侧边栏/打字机/文章页补齐/统计页/友链申请/相册分组/仪表盘/海报
const home=files.get("index.html"),post=files.get("posts/hello-springice/index.html");
assert(home.includes("sidebar")&&home.includes("站点统计")&&home.includes("typer"));
assert(post.includes("reading-progress")&&post.includes("字")&&post.includes("版权声明")&&post.includes("share-poster"));
assert(files.get("stats/index.html").includes("数据统计")&&files.get("sitemap.xml").includes("/stats/"));
const friendFiles=buildSite({config,posts:[],pages:[parseFrontmatter("---\ntitle: 友链\nslug: friends\ncomments: true\n---\n欢迎交换友链。")],
 commentsBySlug:{},manifest:{images:[]},theme:{templates,css:"",js:""},assetVersion:"t"}).files;
assert(friendFiles.get("friends/index.html").includes("申请友链")&&friendFiles.get("friends/index.html").includes('data-slug="friends-apply"'));
assert(!friendFiles.has("data/comments/friends-apply.json"));
const albumFiles=buildSite({config,posts:[],pages:[],commentsBySlug:{},
 manifest:{images:[{file:"2026/12/a.webp",alt:"甲",width:800,height:600,album:"日常"},
                    {file:"2026/12/b.webp",alt:"乙",width:800,height:600}]},
 theme:{templates,css:"",js:""},assetVersion:"t"}).files;
assert(albumFiles.get("gallery/index.html").includes("日常")&&albumFiles.get("gallery/index.html").includes("未分组"));
const themeJs=fs.readFileSync("themes/default/assets/theme.js","utf8");
assert(themeJs.includes("share-poster")&&themeJs.includes("reading-progress")&&themeJs.includes("typer"));
assert(consoleMain.includes("分类分布")&&consoleMain.includes("草稿箱")&&consoleMain.includes("data-album"));
const brokerSrc=fs.readFileSync("apps/broker/src/index.js","utf8");
assert(brokerSrc.includes('slug==="friends-apply"?"manual"'));
console.log("nine-features ok");
