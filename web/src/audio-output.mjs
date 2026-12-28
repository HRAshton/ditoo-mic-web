// The chosen browser audio sink is independent of the Web Serial port.
// Keep it in memory across Music/Video navigation, not across browser sessions.
let selected={id:"",label:"System default"};
export function outputOptions(devices){
  const result=[{id:"",label:"System default"}],seen=new Set(["","default"]);
  for(const d of devices??[]){
    if(d.kind!=="audiooutput"||seen.has(d.deviceId)||!d.deviceId)continue;
    seen.add(d.deviceId);result.push({id:d.deviceId,label:d.label||"Audio output "+result.length});
  }
  return result;
}
// Filter the displayed list, never the set used to check sink availability.
// Preserve the system default and an explicitly chosen non-Ditoo output.
export function visibleOutputs(options,currentId=""){
  return options.some(o=>o.id&&/ditoo/i.test(o.label))
    ? options.filter(o=>!o.id||o.id===currentId||/ditoo/i.test(o.label))
    : options.slice();
}
export function outputError(error){
  if(error?.name==="NotAllowedError"||error?.name==="SecurityError")return "Audio output permission was not granted. Choose or allow access to the speaker.";
  if(error?.name==="NotFoundError")return "Selected audio output is unavailable. Reconnect it or choose another output.";
  return "Could not select audio output: "+(error?.message??String(error));
}
export function audioOutputControl({media,el,button,field,row,desc}){
  const devices=navigator.mediaDevices,supported=typeof media.setSinkId==="function";
  const select=el("select",{"aria-label":"Audio output"});
  const status=el("p",{role:"status","aria-live":"polite",class:"description"});
  let disposed=false,busy=false,ready=false,options=outputOptions([]),mutedBeforeBlock;
  const refresh=button("Refresh outputs",()=>refreshList());
  const choose=button(typeof devices?.selectAudioOutput==="function"?"Choose audio output":"Allow device discovery",()=>requestAccess());
  function block(){
    if(ready||mutedBeforeBlock===undefined)mutedBeforeBlock=media.muted;
    ready=false;media.pause();media.muted=true;
  }
  function unblock(){
    ready=true;if(mutedBeforeBlock!==undefined){media.muted=mutedBeforeBlock;mutedBeforeBlock=undefined;}
  }
  function controls(){
    if(disposed)return;
    select.disabled=!supported||busy;refresh.disabled=!supported||busy;
    choose.disabled=!supported||busy||!(devices?.selectAudioOutput||devices?.getUserMedia);
    const entries=visibleOutputs(options,selected.id);
    if(!entries.some(o=>o.id===selected.id))entries.push({id:selected.id,label:selected.label+" (unavailable)"});
    select.replaceChildren(...entries.map(o=>el("option",{value:o.id},o.label)));select.value=selected.id;
  }
  async function list(){
    options=outputOptions(await devices?.enumerateDevices?.()??[]);
    controls();
  }
  async function apply(){
    if(disposed)return;
    block();
    try{
      if(supported)await media.setSinkId(selected.id);
      else if(selected.id)throw Error("This browser cannot select an audio output");
      if(disposed)return;
      unblock();status.textContent=selected.id?"Audio output: "+selected.label:"Audio output: system default";
    }catch(e){if(!disposed)status.textContent=outputError(e);}
  }
  async function perform(fn){
    if(busy||disposed)return;
    busy=true;controls();
    try{await fn();}catch(e){if(!disposed)status.textContent=outputError(e);}
    finally{busy=false;controls();}
  }
  async function refreshList(){
    await perform(async()=>{
      await list();if(disposed)return;
      if(selected.id&&!options.some(o=>o.id===selected.id)){
        block();status.textContent="Selected audio output is unavailable. Reconnect it or choose another output.";
      }else if(!ready)await apply();
    });
  }
  async function requestAccess(){
    await perform(async()=>{
      if(typeof devices?.selectAudioOutput==="function"){
        const device=await devices.selectAudioOutput();
        if(disposed)return;
        selected={id:device.deviceId,label:device.label||"Selected audio output"};
        await apply();await list();
      }else if(devices?.getUserMedia){
        // Only after an explicit user click; no samples are read, stored or sent.
        const stream=await devices.getUserMedia({audio:true,video:false});
        try{if(!disposed)await list();}
        finally{for(const track of stream.getTracks())track.stop();}
        if(!disposed){
          if(selected.id&&!options.some(o=>o.id===selected.id)){block();status.textContent="Selected audio output is unavailable.";}
          else if(!ready)await apply();
          if(!selected.id)status.textContent="Choose DitooMic-Audio from the audio output list.";
        }
      }
    });
  }
  select.onchange=()=>{
    const option=options.find(o=>o.id===select.value);
    if(!option)return;
    selected=option;void perform(apply);
  };
  const guard=()=>{if(!ready)media.pause();};
  media.addEventListener("play",guard);
  devices?.addEventListener?.("devicechange",refreshList);
  controls();
  if(supported){
    block();
    void perform(async()=>{await apply();await list();});
  }else{
    if(!selected.id)unblock();else block();
    status.textContent="Independent output selection is unavailable in this browser. Use system audio settings.";
  }
  return {
    element:el("div",{class:"stack"},field("Audio output",select),row(choose,refresh),status,
      desc("Ditoo outputs are shown when available; otherwise all outputs are listed. Prefer Stereo over Hands-Free if both are available."),
      desc(typeof devices?.selectAudioOutput==="function"?"Choose a paired Bluetooth audio output.":"If the speaker is missing, Allow device discovery may request microphone permission. The microphone stream is stopped immediately; no audio is recorded.")),
    ensure(){if(!ready||busy)throw Error("Select an available audio output first.");},
    dispose(){disposed=true;block();media.removeEventListener("play",guard);devices?.removeEventListener?.("devicechange",refreshList);}
  };
}
