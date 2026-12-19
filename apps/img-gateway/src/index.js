// SpringIce img 网关：img.springice.cc/* -> blog.springice.cc/media/*
// 独立域名并行加载图片；窄路由只挂 img 域名；长缓存，访客拿 HIT。
export default {
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method !== "GET" && req.method !== "HEAD") {
      return new Response("method not allowed", { status: 405 });
    }
    const path = url.pathname === "/" ? "/manifest.json" : url.pathname;
    const upstream = `https://blog.springice.cc/media${path}${url.search}`;
    const cache = caches.default;
    const cacheKey = new Request(upstream, { method: "GET" });
    let res = await cache.match(cacheKey);
    if (!res) {
      res = await fetch(upstream, { cf: { cacheEverything: true, cacheTtl: 31536000 } });
      if (res.ok) {
        const headers = new Headers(res.headers);
        headers.set("cache-control", "public, max-age=31536000, immutable");
        headers.set("access-control-allow-origin", "*");
        res = new Response(res.body, { status: res.status, headers });
        await cache.put(cacheKey, res.clone());
      }
    }
    return res;
  },
};
