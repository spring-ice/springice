
export function affectedUrls(event,post={}){
 const urls=new Set();
 const addPost=p=>{if(p.slug)urls.add(`/posts/${p.slug}/`);urls.add("/");urls.add("/archive/");
   urls.add("/category/");urls.add("/tag/");
   if(p.categorySlug)urls.add(`/category/${p.categorySlug}/`);
   for(const t of p.tagSlugs||[])urls.add(`/tag/${t}/`);
   urls.add("/atom.xml");urls.add("/sitemap.xml");urls.add("/data/index.json");urls.add("/data/search.json")};
 if(["publish","update","delete"].includes(event)){addPost(post);if(post.old)addPost(post.old);if(event==="delete"&&post.slug)urls.add(`/data/comments/${post.slug}.json`)}
 else if(event==="comment"){if(post.slug)urls.add(`/posts/${post.slug}/`);urls.add(`/data/comments/${post.slug}.json`)}
 else if(event==="media"){urls.add("/gallery/");if(post.manifestUrl)urls.add(post.manifestUrl)}
 else if(event==="theme"||event==="settings"){(post.allSlugs||[]).forEach(s=>urls.add(`/posts/${s}/`));
   (post.categorySlugs||[]).forEach(s=>urls.add(`/category/${s}/`));
   (post.tagSlugs||[]).forEach(s=>urls.add(`/tag/${s}/`));
   ["/","/archive/","/category/","/tag/","/gallery/","/guestbook/","/search/","/about/","/atom.xml","/sitemap.xml","/data/index.json","/data/search.json","/console.html"].forEach(u=>urls.add(u))}
 return [...urls];
}
export function prewarmOrder(urls){
 const rank=u=>u==="/"?0:u.startsWith("/posts/")?1:u==="/archive/"?2:3;
 return [...urls].filter(u=>u.endsWith("/")||u.endsWith(".json")).sort((a,b)=>rank(a)-rank(b));
}
