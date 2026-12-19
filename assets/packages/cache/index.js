export function affectedUrls(event,post={}){
 const urls=new Set();
 const addPost=p=>{if(p.slug)urls.add(`/posts/${p.slug}/`);urls.add("/");urls.add("/archive/");
   if(p.categorySlug)urls.add(`/category/${p.categorySlug}/`);
   for(const t of p.tagSlugs||[])urls.add(`/tag/${t}/`);
   urls.add("/atom.xml");urls.add("/sitemap.xml");urls.add("/data/index.json");urls.add("/data/search.json")};
 if(["publish","update","delete"].includes(event)){addPost(post);if(post.old)addPost(post.old);if(event==="delete"&&post.slug)urls.add(`/data/comments/${post.slug}.json`)}
 else if(event==="comment")urls.add(`/data/comments/${post.slug}.json`);
 else if(event==="media"){urls.add("/gallery/");urls.add("https://img.springice.cc/manifest.json")}
 else if(event==="theme"||event==="settings"){(post.allSlugs||[]).forEach(s=>urls.add(`/posts/${s}/`));urls.add("/");urls.add("/archive/");urls.add("/data/index.json")}
 return [...urls];
}
export function prewarmOrder(urls){
 const rank=u=>u==="/"?0:u.startsWith("/posts/")?1:u==="/archive/"?2:3;
 return [...urls].filter(u=>u.endsWith("/")).sort((a,b)=>rank(a)-rank(b));
}
