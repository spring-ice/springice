export function validateManifest(m,engine="2.0.0"){
 const errs=[];
 for(const k of ["name","version","author","license","engine"])if(!m?.[k])errs.push("missing "+k);
 if(m?.engine&&!String(m.engine).includes(engine.split(".")[0]+"."))errs.push("engine incompatible: "+m.engine);
 return errs;
}
export const TOKENS=["--color-bg","--color-surface","--color-text","--color-muted","--color-accent","--color-accent-2","--color-border","--font-sans","--font-serif","--radius","--content-width"];
