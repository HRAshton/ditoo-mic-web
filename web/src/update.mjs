/** Release checks use the page URL, never the versioned module directory. */
export const isRevision=value=>typeof value==="string"&&/^[0-9a-f]{40}$/.test(value);
export async function checkRelease(current,pageURL=location.href,fetcher=fetch,now=Date.now()){
  if(!isRevision(current))return null;
  const manifest=new URL("./version.json",pageURL);manifest.searchParams.set("_",String(now));
  const response=await fetcher(manifest.href,{cache:"no-store",signal:AbortSignal.timeout(5000)});
  if(!response.ok)return null;
  const {revision}=await response.json();
  return isRevision(revision)&&revision!==current?revision:null;
}
export function releaseURL(pageURL,revision){
  if(!isRevision(revision))throw Error("Invalid release");
  const url=new URL(pageURL);url.searchParams.set("v",revision);url.searchParams.delete("reload");
  return url.href;
}
export function monitorRelease({current,onUpdate,interval=60000}){
  if(!isRevision(current))return ()=>{};
  let checking=false,stopped=false;
  async function check(){
    if(checking||stopped)return;checking=true;
    try{const revision=await checkRelease(current);if(!stopped)onUpdate(revision);}
    catch{}finally{checking=false;}
  }
  const visible=()=>{if(document.visibilityState==="visible")check();};
  const timer=setInterval(check,interval);
  document.addEventListener("visibilitychange",visible);window.addEventListener("focus",check);check();
  return ()=>{stopped=true;clearInterval(timer);document.removeEventListener("visibilitychange",visible);window.removeEventListener("focus",check);};
}
