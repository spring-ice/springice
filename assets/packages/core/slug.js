export const slugify=s=>String(s||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"")||"post";
export const validSlug=s=>/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s||"");
