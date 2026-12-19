export const slugify=s=>String(s||"").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-+|-+$/g,"")||"post";
export const validSlug=s=>/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s||"");
