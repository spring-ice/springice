# SpringIce

开源、可扩展、主题驱动、静态优先的博客与媒体平台。用起来跟在正常服务器上运行没有区别，底下不用自己养服务器：内容存 GitHub 仓库，成品推部署分支，小 Worker 负责鉴权与评论代写（GitHub / Linux.do / 访客三通道，风险分审核，待审进 KV 不公开）。

## 特点

- 发文不走构建：后台浏览器渲染成品，一次提交上线，列表与订阅同步更新
- 主题与内容分离：换主题不动文章，主题走统一 Manifest 规范
- 即时评论：提交者立刻看到，智能审核，待审不公开
- 缓存精准清理 + 预热：只清受影响页面，访客拿到热缓存
- 图床：哈希命名、重复上传秒传、自动清 EXIF、删图先查引用、按相册分组
- 读者体验：首页侧边栏与打字机副标题、文章阅读进度/字数/相关文章/分享海报、数据统计页、友链申请

## 快速开始

完整图文步骤见 [docs/部署教程.md](docs/部署教程.md)。

1. Fork 本仓库。
2. 把 `config.example.json` 复制为 `content/config.json`，改成你的站点信息。
3. 本地运行 `node apps/web/scripts/rebuild.mjs dist` 生成成品，把 `dist/` 内容推到 `gh-pages` 分支。
4. 仓库 Settings → Pages：源选 `gh-pages` 分支，绑定你的域名。
5. 部署 `apps/broker`（Cloudflare Worker），密钥用 secret 设置，把地址写回 config 的 `broker.url`。
6. 打开 `https://你的域名/console.html`，GitHub 一键登录开始发文。

## 结构

```
apps/      web（成品生成）/ console（后台）/ broker（鉴权+评论代写）
packages/  core（渲染引擎）/ theme-api / comments / media / cache
themes/    主题，一个目录一个主题
content/   文章、页面、评论、站点配置（你的数据）
media/     图片与清单（你的数据）
docs/      使用与开发文档
```

成品只在 `gh-pages` 部署分支，`main` 保持干净。删掉部署分支可由 `content + media + themes` 全量重建。

## 许可证

MIT
