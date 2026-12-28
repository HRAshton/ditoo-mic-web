// Experimental, opt-in downloader for videos the user has permission to download.
export const MAX_VIDEO_BYTES=40*1024*1024;
export const DOWNLOAD_FORMAT="best[ext=mp4][height<=360][vcodec!=none][acodec!=none]/best[ext=webm][height<=360][vcodec!=none][acodec!=none]";
export function youtubeURL(input){
  let u;try{u=new URL(input.trim());}catch{throw Error("Enter a YouTube video URL");}
  if(u.protocol!=="https:"||u.username||u.password||u.port)throw Error("Use an HTTPS YouTube URL");
  const host=u.hostname.toLowerCase();let id;
  if(host==="youtu.be")id=u.pathname.split("/")[1];
  else if(["youtube.com","www.youtube.com","m.youtube.com"].includes(host)){
    if(u.pathname==="/watch")id=u.searchParams.get("v");
    else if(/^\/(shorts|live|embed)\//.test(u.pathname))id=u.pathname.split("/")[2];
  }
  if(!/^[A-Za-z0-9_-]{11}$/.test(id??""))throw Error("Enter a single YouTube video URL");
  return "https://www.youtube.com/watch?v="+id;
}
export function proxyURL(value){
  if(!value.trim())return undefined;
  const u=new URL(value.trim());
  if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash)throw Error("Use a trusted HTTPS proxy base URL");
  return u.href;
}
export function clipRange(start,end,duration){
  if(String(start).trim()===""||String(end).trim()==="")throw Error("Choose start and end times");
  const a=Number(start),b=Number(end);
  if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<=a||b>duration+0.001)throw Error("Choose a valid range within the video");
  return {start:a,end:Math.min(b,duration)};
}
export function formatTime(seconds){
  if(!Number.isFinite(seconds))return "0:00";
  const n=Math.max(0,Math.floor(seconds)),h=Math.floor(n/3600),m=Math.floor(n/60)%60,s=n%60;
  return (h?h+":"+String(m).padStart(2,"0"):m)+":"+String(s).padStart(2,"0");
}
export async function downloadVideo({url,proxy,signal,onStatus=()=>{},onProgress=()=>{},createEngine}){
  const videoURL=youtubeURL(url),corsProxy=proxyURL(proxy??"");
  signal?.throwIfAborted();
  // A same-origin package directory is required by the library's module worker.
  let create=createEngine,runtime={};
  if(!create){
    const base=new URL("./vendor/yt-dlp-wasm/",import.meta.url);
    const response=await fetch(new URL("runtime.json",base),{signal});
    if(!response.ok)throw Error("Video engine assets unavailable; republish this experimental branch");
    const assets=await response.json();
    for(const name of ["snapshotURL","wheelURL"]){if(assets[name])runtime[name]=new URL(assets[name],base).href;}
    create=(await import("./vendor/yt-dlp-wasm/src/browser.mjs")).createYtDlp;
  }
  signal?.throwIfAborted();onStatus("Starting video engine…");
  let engine,oversize=false;
  const abort=()=>engine?.terminate();
  signal?.addEventListener("abort",abort,{once:true});
  try{
    engine=await create({corsProxy,storage:"memory",...runtime});
    signal?.throwIfAborted();
    onStatus("Reading video information…");
    const info=await engine.extractInfo(videoURL,{noplaylist:true,format:DOWNLOAD_FORMAT});
    signal?.throwIfAborted();
    if(info.is_live||info.live_status==="is_live"||!Number.isFinite(info.duration)||info.duration<=0)throw Error("Choose a finished video, not a live stream");
    const estimate=info.filesize??info.filesize_approx;
    if(Number.isFinite(estimate)&&estimate>MAX_VIDEO_BYTES)throw Error("Full video exceeds the 40 MB experiment limit");
    onStatus("Downloading full video…");
    const files=await engine.download(info,{format:DOWNLOAD_FORMAT,noplaylist:true,max_filesize:MAX_VIDEO_BYTES,overwrites:true,outtmpl:"video.%(ext)s"},{
      onProgress:event=>{
        if(event.type!=="download")return;
        if((event.downloadedBytes??0)>MAX_VIDEO_BYTES||(event.totalBytes??0)>MAX_VIDEO_BYTES){oversize=true;engine.terminate();return;}
        if(!signal?.aborted)onProgress(event.downloadedBytes??0,event.totalBytes??null);
      }
    });
    signal?.throwIfAborted();
    const file=files.find(f=>f.data instanceof Uint8Array&&/^video\/(mp4|webm)$/.test(f.mimeType));
    if(!file||!file.data.length)throw Error("No complete browser-compatible video was downloaded");
    if(file.data.length>MAX_VIDEO_BYTES)throw Error("Full video exceeds the 40 MB experiment limit");
    return {blob:new Blob([file.data],{type:file.mimeType}),title:String(info.title??"YouTube video")};
  }catch(e){if(oversize)throw Error("Full video exceeds the 40 MB experiment limit");throw e;}
  finally{signal?.removeEventListener("abort",abort);engine?.terminate();}
}
