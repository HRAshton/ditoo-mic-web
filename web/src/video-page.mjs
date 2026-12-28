import {downloadVideo,clipRange,formatTime,MAX_VIDEO_BYTES} from "./video-source.mjs";
import {audioOutputControl} from "./audio-output.mjs";
import {prepareVideoDisplay,streamClip,sampleVideo} from "./video-display.mjs";
import {FRAMING_MODES,frameGeometry} from "./video-framing.mjs";
export function videoPage({main,el,button,field,row,section,desc,intro,tabs,safely,live,allowed,isBusy,note}){
  intro("Video clips");tabs("video");
  const url=el("input",{type:"url",placeholder:"https://www.youtube.com/watch?v=…","aria-label":"YouTube video URL"});
  const proxy=el("input",{type:"url",placeholder:"https://your-proxy.example/","aria-label":"Trusted CORS proxy"});
  const consent=el("input",{type:"checkbox"}),local=el("input",{type:"file",accept:"video/mp4,video/webm,video/*"});
  const message=el("p",{role:"status","aria-live":"polite"},"Choose a video to load into this browser.");
  const video=el("video",{controls:"",playsinline:"",preload:"metadata",class:"video-preview"});
  const output=audioOutputControl({media:video,el,button,field,row,desc});
  const canvas=el("canvas",{width:16,height:16,class:"video-matrix","aria-label":"Matrix preview"});
  const title=el("h2",{},"Preview");
  const selectFraming=(items,value)=>{const s=el("select",{},...items.map(([id,label])=>el("option",{value:id},label)));s.value=value;return s;};
  const framingMode=selectFraming(FRAMING_MODES,"fit");
  const alignX=selectFraming([["0","Left"],["0.5","Center"],["1","Right"]],"0.5");
  const alignY=selectFraming([["0","Top"],["0.5","Middle"],["1","Bottom"]],"0.5");
  const framingHelp=desc("Keep the entire picture, with black borders if needed.");
  const getFraming=()=>({mode:framingMode.value,x:Number(alignX.value),y:Number(alignY.value)});
  const framingDescriptions={
    fit:"Keep the entire picture, with black borders if needed.",
    fill:"Fill the square without stretching; crop the extra width or height.",
    width:"Use the full video width; crop or pad vertically.",
    height:"Use the full video height; crop or pad horizontally.",
    stretch:"Fill every pixel by changing the picture’s aspect ratio."
  };
  function updateFraming(){
    framingHelp.textContent=framingDescriptions[framingMode.value];
    let geometry;try{geometry=frameGeometry(video.videoWidth,video.videoHeight,getFraming());}catch{}
    alignX.disabled=!geometry?.cropX;alignY.disabled=!geometry?.cropY;
  }
  function redrawFraming(){
    updateFraming();
    if(!disposed&&video.readyState>=2){try{sampleVideo(video,canvas,getFraming());}catch{}}
  }
  framingMode.onchange=alignX.onchange=alignY.onchange=redrawFraming;
  const start=el("input",{type:"number",min:0,step:"0.01",value:0}),end=el("input",{type:"number",min:0,step:"0.01",value:0});
  const length=el("span",{class:"muted"},"No video loaded");
  let disposed=false,loading=false,ready=false,source=null,playback=null,objectURL=null,generation=0,activeRange=null;
  const load=button("Fetch full video",safely(fetchFull),true),cancel=button("Cancel download",()=>source?.abort());
  const play=button("Play clip on Ditoo",safely(()=>playRange(true)),true),preview=button("Preview clip",safely(()=>playRange(false))),stop=button("Stop",stopClip);
  const markStart=button("Set start here",()=>{start.value=video.currentTime.toFixed(2);rangeChanged();});
  const markEnd=button("Set end here",()=>{end.value=video.currentTime.toFixed(2);rangeChanged();});
  function update(){
    if(disposed)return;
    load.disabled=loading||Boolean(playback)||!consent.checked;
    cancel.disabled=!loading;local.disabled=loading||Boolean(playback);
    proxy.disabled=loading;url.disabled=loading;consent.disabled=loading;
    for(const x of [start,end,markStart,markEnd])x.disabled=!ready||Boolean(playback);
    let valid=false;try{clipRange(start.value,end.value,video.duration);valid=ready;}catch{}
    preview.disabled=!valid||Boolean(playback);play.disabled=!valid||Boolean(playback)||!allowed()||isBusy();
    stop.disabled=!playback;updateFraming();
  }
  consent.onchange=update;
  function rangeChanged(){
    try{const r=clipRange(start.value,end.value,video.duration);length.textContent=formatTime(r.start)+" – "+formatTime(r.end)+" · "+(r.end-r.start).toFixed(2)+" s";}
    catch{length.textContent="Choose an end time after the start.";}
    update();
  }
  start.oninput=end.oninput=rangeChanged;
  function clearVideo(){
    ready=false;video.pause();video.removeAttribute("src");video.load();
    if(objectURL)URL.revokeObjectURL(objectURL);objectURL=null;activeRange=null;update();
  }
  function useBlob(blob,name){
    clearVideo();objectURL=URL.createObjectURL(blob);title.textContent=name;video.src=objectURL;video.load();
    message.textContent="Video loaded locally. Choose a clip.";
  }
  video.onloadedmetadata=()=>{
    if(disposed||!Number.isFinite(video.duration)||video.duration<=0)return;
    ready=true;start.max=end.max=String(video.duration);start.value="0";end.value=String(Math.min(video.duration,10));rangeChanged();
  };
  video.onerror=()=>{if(disposed||!objectURL)return;ready=false;message.textContent="This video could not be decoded by the browser.";update();};
  async function fetchFull(){
    if(loading||playback||!consent.checked)return;
    const id=++generation;source=new AbortController();loading=true;clearVideo();update();
    try{
      const result=await downloadVideo({url:url.value,proxy:proxy.value,signal:source.signal,
        onStatus:s=>{if(!disposed&&id===generation)message.textContent=s;},
        onProgress:(n,total)=>{if(!disposed&&id===generation)message.textContent="Downloading "+(n/1048576).toFixed(1)+" MB"+(total?" / "+(total/1048576).toFixed(1)+" MB":"");}});
      if(!disposed&&id===generation&&!source.signal.aborted)useBlob(result.blob,result.title);
    }catch(e){if(!disposed&&id===generation)message.textContent=source.signal.aborted?"Download cancelled.":e.message;}
    finally{if(id===generation){loading=false;source=null;update();}}
  }
  local.onchange=()=>{const file=local.files?.[0];if(!file||loading||playback)return;if(file.size>MAX_VIDEO_BYTES){message.textContent="Choose a video under 40 MB for this experiment.";return;}useBlob(file,file.name);};
  function stopClip(){playback?.abort();video.pause();}
  // The media clock controls clipping even when the native video controls
  // are used. The serial loop never queues historical frames.
  function previewFrame(){if(!disposed&&video.readyState>=2&&!playback){try{sampleVideo(video,canvas,getFraming());}catch{}}}
  function enforceRange(){if(activeRange&&(video.currentTime>=activeRange.end||video.currentTime<activeRange.start-0.05))stopClip();}
  video.onloadeddata=previewFrame;video.onseeked=()=>{previewFrame();enforceRange();};
  video.ontimeupdate=()=>{if(activeRange){enforceRange();if(!video.paused&&video.readyState>=2){try{sampleVideo(video,canvas,getFraming());}catch{}}}else previewFrame();};
  video.onended=stopClip;
  async function seek(time,signal){
    if(Math.abs(video.currentTime-time)<0.005&&!video.seeking)return;
    await new Promise((resolve,reject)=>{
      const cleanup=()=>{clearTimeout(timer);video.removeEventListener("seeked",done);video.removeEventListener("error",fail);signal.removeEventListener("abort",abort);};
      const done=()=>{cleanup();resolve();},fail=()=>{cleanup();reject(Error("Could not seek video"));},abort=()=>{cleanup();reject(signal.reason);};
      const timer=setTimeout(fail,5000);video.addEventListener("seeked",done,{once:true});video.addEventListener("error",fail,{once:true});signal.addEventListener("abort",abort,{once:true});
      if(signal.aborted){abort();return;}video.currentTime=time;
    });
  }
  async function playRange(onDevice){
    if(!ready||playback||onDevice&&(!allowed()||isBusy()))return;
    output.ensure();
    const range=clipRange(start.value,end.value,video.duration),controller=new AbortController(),signal=controller.signal;
    playback=controller;activeRange=null;video.pause();update();
    const guard=setInterval(()=>{if(onDevice&&!allowed()||activeRange&&video.ended)stopClip();else enforceRange();},30);
    try{
      await seek(range.start,signal);
      async function playMedia(session){
        if(session)await prepareVideoDisplay(session,signal);
        if(signal.aborted)return;
        activeRange=range;
        await video.play();
        if(signal.aborted){video.pause();return;}
        if(session)await streamClip({session,video,canvas,end:range.end,signal,getFraming});
        else await new Promise(resolve=>{
          const finish=()=>{video.removeEventListener("pause",finish);signal.removeEventListener("abort",finish);resolve();};
          if(signal.aborted||video.paused){finish();return;}
          video.addEventListener("pause",finish,{once:true});signal.addEventListener("abort",finish,{once:true});
        });
      }
      if(onDevice)await live("video clip",playMedia);else await playMedia(null);
      if(!disposed)message.textContent="Clip stopped. The full video is still available locally.";
    }catch(e){if(!signal.aborted&&!disposed)message.textContent=e.message;}
    finally{clearInterval(guard);video.pause();playback=null;activeRange=null;previewFrame();update();}
  }
  const proxyDetails=el("details",{},el("summary",{},"Experimental downloader settings"),field("Trusted CORS proxy",proxy),desc("Use your working yt-dlp-wasm-compatible proxy if direct requests fail. Requests go through the configured proxy. No account cookies are sent."),el("a",{href:new URL("./vendor/yt-dlp-wasm/THIRD-PARTY.txt",import.meta.url).href,target:"_blank",rel:"noopener noreferrer"},"Downloader license and source"),el("a",{href:"https://github.com/Project516/yt-dlp-wasm/tree/js-v0.9.5",target:"_blank",rel:"noopener noreferrer"},"Upstream source (0.9.5)"));
  main.append(section("Load video",field("YouTube link",url),field("I have permission to download and process this video",consent),row(load,cancel),proxyDetails,field("Or open a local video",local),message),
    section("Local preview",title,el("div",{class:"video-layout"},video,el("div",{class:"matrix-preview"},canvas,desc("16 × 16 · experimental 5 fps"))),
      el("div",{class:"video-framing"},field("Matrix framing",framingMode),el("div",{class:"video-align"},field("Horizontal crop position",alignX),field("Vertical crop position",alignY)),framingHelp),
      output.element,el("div",{class:"fields"},field("Start (seconds)",start),field("End (seconds)",end)),row(markStart,markEnd),length,row(preview,play,stop),desc("Choose DitooMic-Audio above to route this player independently of the system default. Video frames use the serial connection. Playback uses the selected range of the complete local video; no persistent device slot is written.")));
  update();
  return ()=>{disposed=true;generation++;source?.abort();stopClip();output.dispose();video.removeAttribute("src");video.load();if(objectURL)URL.revokeObjectURL(objectURL);};
}
