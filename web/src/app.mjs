import {Session,hex} from "./protocol.mjs";
import {WebSerialTransport} from "./serial.mjs";
import {commands,build,decode} from "./commands.mjs";
import {show,saveSlot} from "./pixels.mjs";
import {Studio,paintCanvas,importImage,download,downloadNative} from "./studio.mjs";
import {searchGallery,galleryURL} from "./gallery.mjs";
const $=id=>document.getElementById(id),main=$("main"),model=$("model");
const studio=new Studio(),logs=[];let session=null,busy=false,lastResponse=null,viewCleanup=()=>{},noticeTimer;
const readPref=(k)=>{try{return localStorage.getItem(k);}catch{return null;}};
const writePref=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
model.value=readPref("ditoo-model")==="DitooMic5"?"DitooMic5":"DitooMic";
model.onchange=()=>writePref("ditoo-model",model.value);
document.documentElement.dataset.theme=readPref("ditoo-theme")==="light"?"light":"dark";
$("theme").onclick=()=>{const v=document.documentElement.dataset.theme==="light"?"dark":"light";document.documentElement.dataset.theme=v;writePref("ditoo-theme",v);};
function el(tag,attrs={},...children){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==="class")e.className=v;else if(k.startsWith("on"))e.addEventListener(k.slice(2),v);else if(k==="text")e.textContent=v;else if(k==="disabled")e.disabled=v;else e.setAttribute(k,v);}for(const c of children)e.append(c);return e;}
function button(text,fn,primary=false){return el("button",{type:"button",class:primary?"primary":"",onclick:fn},text);}
const card=(title,...c)=>el("section",{class:"card"},el("h2",{},title),...c);
const row=(...c)=>el("div",{class:"row"},...c);
const pre=(data)=>el("pre",{text:typeof data==="string"?data:JSON.stringify(data,null,2)});
const field=(name,input)=>el("label",{class:"field"},name,input);
function note(text){$("notice").textContent=text;$("notice").hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$("notice").hidden=true,6500);}
function log(name,status){logs.unshift({time:new Date().toISOString(),name,status});logs.splice(100);}
function state(){
  const status=$("status");status.dataset.state=session?.failed?"error":session?"connected":"offline";
  status.textContent=session?.failed?"Reconnect required":busy?"Working…":session?"Connected":"Disconnected";
  $("connect").disabled=busy||!!session;$("disconnect").disabled=!session;model.disabled=!!session||busy;
  for(const b of main.querySelectorAll("[data-live]"))b.disabled=!session||session.failed||busy;
}
async function live(name,fn){
  if(!session||session.failed){note("Connect a device first");return;}
  if(busy){note("A device operation is in progress");return;}
  const active=session;busy=true;state();
  try{const result=await fn(active);if(session!==active)return;log(name,"completed");return result;}
  catch(e){log(name,"failed");note(e.message);throw e;}
  finally{busy=false;state();}
}
const safely=fn=>async(...a)=>{try{await fn(...a);}catch(e){note(e.message);}};
async function run(name,values=[]){const cmd=build(name,values,model.value);return live(name,async s=>{
  const response=await s.execute(cmd);if(response===null)return {status:"sent",acknowledged:false};
  lastResponse=new Date().toLocaleTimeString();return {status:"response",data:decode(name,response),hex:hex(response)};
});}
$("connect").onclick=safely(async()=>{
  if(busy||session)return;busy=true;state();
  try{
    const t=await WebSerialTransport.connect(false),s=new Session(t);session=s;
    const b=await s.execute(build("display-status"));lastResponse=new Date().toLocaleTimeString();
    log("connect","display response received");note("Device responded. Brightness: "+b[6]);render();
  }catch(e){if(session){await session.close();session=null;}throw e;}finally{busy=false;state();}
});
$("disconnect").onclick=safely(async()=>{const s=session;session=null;state();await s?.close();note("Disconnected");});
navigator.serial?.addEventListener("disconnect",e=>{if(session?.transport.port===e.target||session?.transport.port===e.port){const s=session;session=null;s.close().catch(()=>{});state();note("Serial port disconnected");}});
function liveButton(text,fn,primary=false){const b=button(text,safely(fn),primary);b.dataset.live="";return b;}
function intro(title,description){main.append(el("div",{class:"intro"},el("h1",{},title),el("p",{},description)));}
function commandCard(spec){
  const form=el("form",{class:"stack"}),result=pre("Ready");
  const inputs=spec.args.map(a=>{
    let input;if(a.options){input=el("select");a.options.forEach(v=>input.append(el("option",{value:v},v)));}
    else if(a.type==="integer")input=el("input",{type:"number",min:a.min,max:a.max,step:1,value:a.min});
    else input=el("input",{type:"text",value:a.name==="when"?"2026-01-01T12:00:00":a.name==="points_json"?'[[20,"01d"]]':""});
    return input;
  });
  const vals=()=>inputs.map((x,i)=>spec.args[i].type==="integer"?(x.value===""?NaN:Number(x.value)):x.value);
  const fields=el("div",{class:"fields"},...inputs.map((input,i)=>field(spec.args[i].name.replaceAll("_"," "),input)));
  const preview=button("Preview packet",safely(()=>{const c=build(spec.name,vals(),model.value);result.textContent=hex(c.packet);}));
  const execute=liveButton("Execute",async()=>{
    const v=vals(),c=build(spec.name,v,model.value);
    if(!c.query&&(/slot-clear|alarm-voice|record|alarm-set|power-schedule-set|celebration-set|sleep-timer|sleep-scene|karaoke-set|clock-set|light-set|name-set|notification-reset/.test(spec.name))&&!confirm("Send "+spec.name+"? This may change device settings or start recording. Verify the complete record and use only with consent."))return;
    const r=await run(spec.name,v);if(r)result.textContent=JSON.stringify(r,null,2);
  });
  form.onsubmit=e=>e.preventDefault();form.append(fields,row(preview,execute),result);
  return card(spec.name,el("small",{},typeof spec.query==="function"?"Action-dependent":spec.query?"Read":"Write · unconfirmed until readback"),form);
}
function dashboard(){
  intro("Dashboard","Pair your speaker in OS settings, then connect with desktop Chrome or Edge. The editor and offline command previews work without hardware.");
  const display=card("Display",el("div",{class:"metric",id:"brightness-value"},"—"),field("Brightness",el("input",{id:"brightness",type:"range",min:0,max:100,value:40})),
    row(liveButton("Set brightness",async()=>{await run("brightness",[Number($("brightness").value)]);const r=await run("display-status");if(r)$("brightness-value").textContent=r.data.brightness;}),liveButton("Clock",()=>run("clock"))));
  const audio=card("Audio",el("div",{class:"metric",id:"volume-value"},"—"),field("Volume",el("input",{id:"volume",type:"range",min:0,max:100,value:30})),
    row(liveButton("Set volume",async()=>{await run("volume-set",[Number($("volume").value)]);const r=await run("volume-get");if(r)$("volume-value").textContent=r.data.volume;}),liveButton("Play",()=>run("playback-set",[1])),liveButton("Pause",()=>run("playback-set",[0]))));
  const info=card("Device",el("p",{},WebSerialTransport.supported()?"Web Serial available. Actual Bluetooth connection needs verification.":"Web Serial unavailable here. Use a supported desktop browser over HTTPS."),
    el("p",{},"Last response: "+(lastResponse??"None")),liveButton("Refresh status",async()=>{const d=await run("display-status");if(d){$("brightness-value").textContent=d.data.brightness;$("brightness").value=d.data.brightness;}const a=await run("volume-get");if(a){$("volume-value").textContent=a.data.volume;$("volume").value=a.data.volume;}note("Readback received");},true));
  main.append(el("div",{class:"grid"},display,audio,info),el("p",{class:"muted"},"Preview build · Bluetooth, storage limits and firmware-specific commands require physical validation."));
}
function studioPage(){
  intro("Pixel Studio","Draw a 16 × 16 frame, build a timeline, import artwork and send it to the speaker.");
  const color=el("input",{type:"color",value:"#9be5bc","aria-label":"Paint color"}),tool=el("select",{"aria-label":"Drawing tool"},...["pencil","eraser","fill"].map(v=>el("option",{value:v},v)));
  const pixels=el("div",{class:"pixels",role:"group","aria-label":"16 by 16 pixel canvas"}),frames=el("div",{class:"frames"}),duration=el("input",{type:"number",min:1,max:65535,step:1});
  const cells=[];let dragging=false,focusIndex=0,previewTimer,previewIndex=0;
  const chosen=()=>tool.value==="eraser"?[0,0,0]:color.value.slice(1).match(/../g).map(x=>parseInt(x,16));
  function repaint(){cells.forEach((b,i)=>{const c=studio.current.rgb.slice(i*3,i*3+3);b.style.backgroundColor="rgb("+Array.from(c).join(",")+")";});}
  function timeline(){frames.replaceChildren();studio.frames.forEach((f,i)=>{const c=el("canvas",{width:16,height:16,class:"thumb","aria-label":"Frame "+(i+1)});paintCanvas(c,f);const b=button("",()=>{studio.index=i;refresh();});b.setAttribute("aria-label","Select frame "+(i+1));b.setAttribute("aria-current",String(i===studio.index));b.append(c);frames.append(b);});}
  function refresh(){repaint();timeline();duration.value=studio.current.duration;writePref("ditoo-draft",JSON.stringify(studio.toJSON()));}
  function paint(i){if(tool.value==="fill")studio.fill(i,chosen());else studio.paint(i,chosen());repaint();}
  for(let i=0;i<256;i++){const b=el("button",{type:"button",tabindex:i===0?0:-1,"aria-label":"Pixel "+(i%16+1)+", "+(Math.floor(i/16)+1),"data-pixel":i});cells.push(b);pixels.append(b);
    b.onpointerdown=e=>{if(e.button!==0)return;studio.checkpoint();dragging=true;paint(i);e.preventDefault();};
    b.onclick=e=>{if(e.detail===0){studio.checkpoint();paint(i);refresh();}};
    b.onkeydown=e=>{const n=({ArrowLeft:-1,ArrowRight:1,ArrowUp:-16,ArrowDown:16})[e.key];if(n===undefined)return;e.preventDefault();cells[focusIndex].tabIndex=-1;focusIndex=Math.max(0,Math.min(255,i+n));cells[focusIndex].tabIndex=0;cells[focusIndex].focus();};
  }
  pixels.onpointermove=e=>{if(!dragging||tool.value==="fill")return;const target=document.elementFromPoint(e.clientX,e.clientY);if(target?.parentElement===pixels&&target.dataset.pixel!==undefined)paint(Number(target.dataset.pixel));};
  const stop=()=>{if(dragging){dragging=false;refresh();}};window.addEventListener("pointerup",stop);window.addEventListener("pointercancel",stop);
  duration.onchange=safely(()=>{const d=Number(duration.value);if(!Number.isInteger(d)||d<1||d>65535)throw Error("Invalid duration");studio.checkpoint();studio.current.duration=d;refresh();});
  const input=el("input",{type:"file",accept:"image/*,.json","aria-label":"Import image or project"});
  input.onchange=safely(async()=>{const file=input.files[0];if(!file)return;if(file.name.endsWith(".json")){if(file.size>2_000_000)throw Error("Project too large");studio.load(JSON.parse(await file.text()));}else{const imported=await importImage(file);studio.checkpoint();studio.frames=imported;studio.index=0;}refresh();});
  const preview=el("canvas",{width:16,height:16,class:"thumb","aria-label":"Animation preview"});function tick(){const f=studio.frames[previewIndex++%studio.frames.length];paintCanvas(preview,f);previewTimer=setTimeout(tick,f.duration);}
  const slot=el("input",{type:"number",min:0,max:254,value:0});
  main.append(el("div",{class:"studio"},card("Canvas",row(field("Color",color),field("Tool",tool)),pixels,row(button("Undo",()=>{studio.step(true);refresh();}),button("Redo",()=>{studio.step(false);refresh();}),button("Clear",()=>{studio.clear();refresh();}))),
  el("div",{class:"stack"},card("Timeline",frames,row(button("Duplicate frame",safely(()=>{studio.add();refresh();})),button("Delete frame",()=>{studio.remove();refresh();})),field("Frame duration (ms)",duration),row(preview,button("Play preview",()=>{clearTimeout(previewTimer);tick();}),button("Stop",()=>clearTimeout(previewTimer)))),
  card("Import / export",input,row(button("Project JSON",()=>download(new Blob([JSON.stringify(studio.toJSON())],{type:"application/json"}),"pixel-project.json")),button("PNG",()=>{const c=el("canvas",{width:16,height:16});paintCanvas(c,studio.current);c.toBlob(b=>download(b,"pixel.png"));}),button("Native bytes",safely(()=>downloadNative(studio.frames))))),
  card("Device",liveButton("Show animation / image",async()=>{const r=await live("show",s=>show(s,studio.frames));if(r)note(r);},true),field("Stored channel",slot),el("p",{class:"warning"},"Saving overwrites the selected slot. Only a small slot animation has been verified on hardware."),liveButton("Save to slot",async()=>{if(!confirm("Overwrite this entire device slot?"))return;const r=await live("slot upload",s=>saveSlot(s,studio.frames,Number(slot.value),true));if(r)note("Transfer sent. Select slot and inspect the display; persistence not verified.");})))));
  refresh();viewCleanup=()=>{clearTimeout(previewTimer);window.removeEventListener("pointerup",stop);window.removeEventListener("pointercancel",stop);};
}
function galleryPage(){
  intro("Gallery","Search public community artwork, open the original gallery, and import compatible images into the studio.");
  const query=el("input",{type:"search",placeholder:"e.g. heart",maxlength:100,"aria-label":"Artwork search"}),results=el("div",{class:"grid"}),message=el("p",{},"Search requests go directly to Divoom's public API. Availability and CORS are not guaranteed.");
  let page=1,requestId=0,activeQuery="";
  async function search(next){const q=query.value.trim();if(!q)throw Error("Enter an artwork name");page=q===activeQuery?next:1;activeQuery=q;const id=++requestId;message.textContent="Searching…";results.replaceChildren();try{
    const items=await searchGallery(q,page);if(id!==requestId)return;message.textContent=items.length+" results · page "+page;
    for(const item of items){const link=el("a",{href:item.source,target:"_blank",rel:"noopener noreferrer"},"Open original");const c=card(item.title,el("p",{},item.artist||"Community artwork"),link);
      if(item.image&&/\.(gif|png|webp|jpe?g)(?:[?#]|$)/i.test(item.image)){const image=el("img",{src:item.image,alt:item.title,loading:"lazy",referrerpolicy:"no-referrer",width:80,height:80});c.append(image,button("Import to studio",safely(async()=>{const res=await fetch(item.image,{credentials:"omit",signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error("Image download failed");const blob=await res.blob();studio.checkpoint();studio.frames=await importImage(blob);studio.index=0;location.hash="studio";})));}results.append(c);}
  }catch(e){if(id===requestId)message.textContent="Search unavailable: "+e.message+". Open the official gallery, download an image and import it in Pixel Studio.";}}
  const form=el("form",{class:"row"},query,el("button",{type:"submit",class:"primary"},"Search"),button("Previous",safely(()=>search(Math.max(1,page-1)))),button("Next",safely(()=>search(page+1))));form.onsubmit=e=>{e.preventDefault();safely(()=>search(1))();};
  main.append(card("Divoom Gallery",form,message,el("a",{href:galleryURL,target:"_blank",rel:"noopener noreferrer"},"Open official gallery ↗")),el("p",{class:"muted"},"Artwork belongs to its respective creators. Use downloads under the applicable terms; no artwork is bundled."),results);
}
function audioExtra(){
  const audio=el("audio",{controls:""}),file=el("input",{type:"file",accept:"audio/*"}),url=el("input",{type:"url",placeholder:"https://…","aria-label":"Radio stream URL"});let objectURL;
  file.onchange=()=>{if(!file.files[0])return;if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(file.files[0]);audio.src=objectURL;};
  main.append(card("Host music & radio",el("p",{},"Choose the speaker as the system audio output. This does not control an FM tuner."),file,row(url,button("Load stream",safely(()=>{const u=new URL(url.value);if(u.protocol!=="https:"||u.username||u.password)throw Error("Use an HTTPS stream URL");audio.src=u.href;}))),audio));
  viewCleanup=()=>{audio.pause();if(objectURL)URL.revokeObjectURL(objectURL);};
}
function render(){viewCleanup();viewCleanup=()=>{};main.replaceChildren();const route=location.hash.slice(1)||"dashboard";for(const a of $("nav").querySelectorAll("a"))a.setAttribute("aria-current",a.hash==="#"+route?"page":"false");
  if(route==="dashboard")dashboard();else if(route==="studio")studioPage();else if(route==="gallery")galleryPage();else if(route==="diagnostics"){intro("Diagnostics","Read-only connection checks and offline packet previews.");main.append(card("Session",pre({webSerial:WebSerialTransport.supported(),connected:!!session,model:model.value,commands:commands.length}),liveButton("Probe",async()=>note(JSON.stringify(await run("display-status")))),button("Copy redacted logs",safely(()=>navigator.clipboard.writeText(JSON.stringify(logs,null,2))))),card("Recent operations",pre(logs)));}
  else{const group=route==="display"?["display","clock"]:[route];const specs=commands.filter(s=>group.includes(s.domain));intro(route.replace(/^./,c=>c.toUpperCase()),"Preview any request offline. Raw fields are intentionally exposed; firmware support varies.");if(route==="audio")audioExtra();if(specs.length)main.append(el("div",{class:"grid"},...specs.map(commandCard)));else main.append(el("p",{},"Section not found."));}
  state();
}
try{const draft=readPref("ditoo-draft");if(draft)studio.load(JSON.parse(draft));}catch{}
window.addEventListener("hashchange",render);render();
