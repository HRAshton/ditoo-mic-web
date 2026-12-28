import {hex} from "./protocol.mjs";
import {videoPage} from "./video-page.mjs";
import {audioOutputControl} from "./audio-output.mjs";
import {monitorRelease,releaseURL} from "./update.mjs";
import {WebSerialTransport} from "./serial.mjs";
import {commands,build,decode} from "./commands.mjs";
import {show,saveSlot} from "./pixels.mjs";
import {Studio,paintCanvas,importImage,download,downloadNative} from "./studio.mjs";
import {searchGallery,browseGallery,galleryURL,PAGE_SIZE} from "./gallery.mjs";
import {fetchArtwork} from "./gallery-art.mjs";
import {prunePreviews} from "./gallery-previews.mjs";
import {starterArt,copyStarter} from "./starter-art.mjs";
import {verifyDevice,connectionMessage,workspaceAllowed} from "./connection.mjs";
import {VOICES,WEATHER,rgbHex,hexRGB,clockArgs,lightArgs,alarmArgs,powerArgs,timeParts,formatTime,dayMask,wallNow,parseSlot} from "./controls.mjs";
import {GAMES,CLOCKS,SLEEP_SOUNDS,withCurrent} from "./presets.mjs";
const $=id=>document.getElementById(id),main=$("main"),setup=$("setup"),workspace=$("workspace");
const studio=new Studio(),logs=[];let availableRevision=null,updating=false,session=null,verified=false,busy=false,connecting=false,selectedModel="DitooMic",display=null,lastResponse=null,viewCleanup=()=>{},noticeTimer,setupError="";
const readPref=k=>{try{return localStorage.getItem(k);}catch{return null;}};
const writePref=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
selectedModel=readPref("ditoo-model")==="DitooMic5"?"DitooMic5":"DitooMic";
const model={get value(){return selectedModel;}};
document.documentElement.dataset.theme=readPref("ditoo-theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");
$("theme").onclick=()=>{const v=document.documentElement.dataset.theme==="light"?"dark":"light";document.documentElement.dataset.theme=v;writePref("ditoo-theme",v);};
function el(tag,attrs={},...children){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==="class")e.className=v;else if(k.startsWith("on"))e.addEventListener(k.slice(2),v);else if(k==="text")e.textContent=v;else if(["disabled","checked","value"].includes(k))e[k]=v;else e.setAttribute(k,v);}for(const c of children)if(c!=null)e.append(c);return e;}
function button(text,fn,primary=false){return el("button",{type:"button",class:primary?"primary":"",onclick:fn},text);}
const card=(title,...c)=>el("section",{class:"card"},el("h2",{},title),...c);
const section=(title,...c)=>el("section",{class:"section"},el("h2",{},title),...c);
const row=(...c)=>el("div",{class:"row"},...c);
const pre=data=>el("pre",{text:typeof data==="string"?data:JSON.stringify(data,null,2)});
const field=(name,input)=>{if(!input.hasAttribute("aria-label")&&!input.hasAttribute("aria-labelledby"))input.setAttribute("aria-label",name);return el("label",{class:"field"},name,input);};
const desc=text=>el("p",{class:"description"},text);
function note(text){$("notice").textContent=text;$("notice").hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$("notice").hidden=true,5500);}
function log(name,status){logs.unshift({time:new Date().toISOString(),name,status});logs.splice(100);}
const allowed=()=>workspaceAllowed({session,verified,connecting});
function state(){
  const open=allowed();workspace.hidden=!open;setup.hidden=open;
  const status=$("status");status.dataset.state=open?"connected":setupError?"error":"offline";
  status.textContent=connecting?"Connecting…":open?selectedModel+(busy?" · Working…":" · Connected"):"Not connected";
  $("disconnect").hidden=!open;
  const update=$("update-app");update.hidden=!availableRevision;update.disabled=busy||connecting||updating;
  for(const b of main.querySelectorAll("[data-live]"))b.disabled=!open||busy;
}
function deviceArt(){const x=el("div",{class:"device-art","aria-hidden":"true"});for(let i=0;i<25;i++)x.append(el("i",{class:[6,8,16,17,18].includes(i)?"on":""}));return x;}
function setupView(){
  const compatible=WebSerialTransport.supported();
  const select=el("select",{id:"device-model","aria-label":"Speaker model"},el("option",{value:"DitooMic"},"DitooMic"),el("option",{value:"DitooMic5"},"DitooMic 5"));
  select.value=selectedModel;select.onchange=()=>{selectedModel=select.value;writePref("ditoo-model",selectedModel);};
  const connect=button("Choose speaker",()=>connectDevice(false),true);connect.disabled=!compatible||connecting||busy;
  const manual=button("Choose a serial port instead",()=>connectDevice(true));manual.disabled=!compatible||connecting||busy;
  select.disabled=connecting;
  setup.replaceChildren(deviceArt(),el("div",{class:"stack"},el("h1",{id:"setup-title",tabindex:"-1"},"Connect your Ditoo"),desc("Choose your speaker to open its controls.")),
    el("ol",{class:"steps"},el("li",{},"Switch on your speaker and pair it in your computer’s Bluetooth settings."),el("li",{},"Close the Divoom app or any other device controller."),el("li",{},"Choose the speaker below. Select DitooMic-Audio or its outgoing serial port in the browser dialog.")),
    el("div",{class:"pairing"},field("Your speaker model",select),connect,el("div",{role:"alert",text:setupError}),connecting?desc("Checking the connection. Please keep the speaker switched on."):null,
      !compatible?el("p",{class:"warning"},"Use a current desktop Chrome or Edge browser over HTTPS. This browser cannot access the speaker."):null,
      el("details",{},el("summary",{},"Can't find your speaker?"),desc("Make sure it is paired first. If your operating system exposes a COM port instead of a Bluetooth entry, select it manually. Do not choose DitooMic-Light."),manual)),
    desc("The selected port is checked before the controls open. The model must be selected manually; the protocol does not provide a reliable model identifier."));
}
async function connectDevice(manual){
  if(connecting||busy||session)return;
  connecting=true;setupError="";setupView();state();
  try{
    const transport=await WebSerialTransport.connect(false,manual);
    const checked=await verifyDevice(transport,selectedModel);
    session=checked.session;display=checked.display;verified=true;lastResponse=new Date().toLocaleTimeString();log("connect","display response received");
    transport.onLost=()=>{if(session?.transport===transport)loseConnection("The speaker disconnected. Connect again to continue.");};
    if(transport.error)throw transport.error;
  }catch(e){const old=session;session=null;verified=false;await old?.close();setupError=connectionMessage(e);log("connect","failed");}
  finally{connecting=false;setupView();render();if(allowed())main.focus();else $("setup-title")?.focus();}
}
async function loseConnection(message=""){
  const old=session;session=null;verified=false;display=null;connecting=true;setupError=message;setupView();render();try{await old?.close();}finally{connecting=false;setupView();state();$("setup-title")?.focus();}
}
$("disconnect").onclick=()=>loseConnection();
navigator.serial?.addEventListener("disconnect",e=>{if(session?.transport.port===e.target||session?.transport.port===e.port)loseConnection("The speaker disconnected. Connect again to continue.");});
async function live(name,fn){
  if(!allowed())throw Error("Connect your speaker first");
  if(busy)throw Error("Wait for the current operation to finish");
  const active=session;busy=true;state();
  try{const result=await fn(active);if(session!==active)throw Error("Connection closed");log(name,"completed");return result;}
  catch(e){log(name,"failed");if(session===active&&(active.failed||active.transport.error))await loseConnection("The speaker did not respond. Connect again to continue.");throw e;}
  finally{busy=false;if(!allowed())setupView();state();}
}
const safely=fn=>async(...a)=>{try{await fn(...a);}catch(e){note(e.message);}};
async function run(name,values=[]){
  const cmd=build(name,values,selectedModel);
  return live(name,async s=>{
    const response=await s.execute(cmd);
    if(response===null)return {status:"sent",acknowledged:false};
    lastResponse=new Date().toLocaleTimeString();
    const data=decode(name,response);
    if(name==="display-status"||name==="display-settings")display=data;
    return {status:"response",data,hex:hex(response),raw:response};
  });
}
function liveButton(text,fn,primary=false){const b=button(text,safely(fn),primary);b.dataset.live="";return b;}
function intro(title,description){main.append(el("div",{class:"intro"},el("h1",{},title),description?desc(description):null));}
const groups={dashboard:["dashboard","display","lighting"],studio:["studio","gallery"],audio:["audio","karaoke","video"],alarms:["alarms","sleep","power","planner","celebrations"],tools:["tools","games","weather","notifications"],settings:["settings","diagnostics"]};
const labels={dashboard:"Overview",display:"Clock",lighting:"Lighting",studio:"Editor",gallery:"Gallery",audio:"Music",karaoke:"Karaoke",video:"Video",alarms:"Alarms",sleep:"Sleep",power:"Power",planner:"Planner",celebrations:"Dates",tools:"Timers & scores",games:"Games",weather:"Weather",notifications:"Messages",settings:"Preferences",diagnostics:"Developer"};
function tabs(route){const g=Object.values(groups).find(v=>v.includes(route));if(g)main.append(el("div",{class:"tabs","aria-label":"Section navigation"},...g.map(r=>el("a",{href:"#"+r,"aria-current":r===route?"page":"false"},labels[r]))));}
function setting(label,...c){return el("div",{class:"setting"},el("div",{class:"setting-label"},label),row(...c));}
function number(value,min,max){return el("input",{type:"number",value,min,max,step:1});}
function check(value=false){return el("input",{type:"checkbox",checked:Boolean(value)});}
function select(options,value){const s=el("select",{},...withCurrent(options,value).map(([v,l])=>el("option",{value:v},l)));s.value=String(value??options[0][0]);return s;}
function slider(value,min=0,max=100){const i=el("input",{type:"range",min,max,value});const v=el("span",{class:"value"},String(value));i.oninput=()=>v.textContent=i.value;return {i,v,set(n){i.value=n;v.textContent=n;}};}
function toggle(label,value,fn){const i=check(value);i.dataset.live="";i.setAttribute("aria-label",label);i.onchange=safely(()=>fn(i.checked?1:0));return setting(label,i);}
function action(text,name,values=[]){return liveButton(text,async()=>{await run(name,typeof values==="function"?values():values);note("Sent to speaker");});}
function loaded(label,read,renderFields){
  const box=el("div",{class:"stack"},desc("Read the current settings before making changes."));
  const load=liveButton("Load "+label,async()=>{const r=await run(read);box.replaceChildren(renderFields(r.data,r.raw));});
  return el("div",{class:"stack"},row(load),box);
}
function dashboard(){
  intro("Your device");tabs("dashboard");
  const b=slider(display?.brightness??0),v=slider(0);
  b.i.setAttribute("aria-label","Brightness");v.i.setAttribute("aria-label","Volume");
  main.append(el("div",{class:"hero-device"},deviceArt(),el("div",{class:"stack"},el("h2",{},selectedModel),desc("Connected over Bluetooth"))),
    section("Display",setting("Brightness",b.i,b.v,liveButton("Apply",async()=>{await run("brightness",[Number(b.i.value)]);const r=await run("display-status");b.set(r.data.brightness);note("Brightness read back: "+r.data.brightness);})),setting("Display mode",action("Show clock","clock"),el("a",{href:"#studio"},"Show artwork"))),
    section("Sound",setting("Volume",v.i,v.v,liveButton("Apply",async()=>{await run("volume-set",[Number(v.i.value)]);const r=await run("volume-get");v.set(r.data.volume);note("Volume read back: "+r.data.volume);}),liveButton("Read",async()=>v.set((await run("volume-get")).data.volume))),setting("Playback",action("Play","playback-set",[1]),action("Pause","playback-set",[0]))),
    section("Shortcuts",el("div",{class:"quicklinks"},...["studio","gallery","karaoke","alarms","lighting","tools"].map(r=>el("a",{href:"#"+r},labels[r])))));
}
function clockPage(){
  intro("Clock");tabs("display");
  main.append(section("Time",setting("Set to computer time",action("Synchronize","time-set",()=>[wallNow()])),setting("Display",action("Show clock","clock"))),
    section("Clock appearance",loaded("clock settings","display-settings",data=>{
      let c=data.clock;const color=el("input",{type:"color",value:rgbHex(c.red,c.green,c.blue)});
      const face=select(CLOCKS,c.face);
      const weather=check(c.weather),humidity=check(c.humidity);
      return el("div",{class:"stack"},field("Clock design",face),field("Clock color",color),field("Show weather",weather),field("Show humidity",humidity),
        liveButton("Apply clock",async()=>{const [red,green,blue]=hexRGB(color.value);await run("clock-set",clockArgs(c,{face:Number(face.value),red,green,blue,weather:Number(weather.checked),humidity:Number(humidity.checked)}));c=(await run("display-settings")).data.clock;note("Clock settings read back.");},true));
    })));
}
function lightingPage(){
  intro("Lighting");tabs("lighting");
  main.append(section("Color and brightness",loaded("lighting","display-settings",data=>{
    let l=data.lighting;const color=el("input",{type:"color",value:rgbHex(l.red,l.green,l.blue)}),b=slider(l.brightness),enabled=check(l.enabled);
    return el("div",{class:"stack"},field("Light color",color),setting("Brightness",b.i,b.v),field("Lighting on",enabled),liveButton("Apply lighting",async()=>{const [red,green,blue]=hexRGB(color.value);await run("light-set",lightArgs(l,{red,green,blue,brightness:Number(b.i.value),enabled:Number(enabled.checked)}));l=(await run("display-settings")).data.lighting;note("Lighting settings read back.");},true));
  })),section("Keyboard",setting("Light position",action("Left","button-light",["left"]),action("Center","button-light",["middle"]),action("Right","button-light",["right"]))),section("Scrolling text",(()=>{const t=el("input",{type:"text",placeholder:"Your message",maxlength:255});return el("div",{class:"stack"},field("Message",t),row(action("Show text","led-text",()=>[t.value]),action("Stop text","led-mode",[0])),desc("Text display depends on installed speaker fonts."));})()));
}
function audioPage(){
  intro("Music");tabs("audio");
  const v=slider(0);
  main.append(section("Speaker",setting("Volume",v.i,v.v,liveButton("Apply",async()=>{await run("volume-set",[Number(v.i.value)]);v.set((await run("volume-get")).data.volume);note("Volume read back.");}),liveButton("Read",async()=>v.set((await run("volume-get")).data.volume))),
    setting("Playback",action("Previous","track",["previous"]),action("Play","playback-set",[1]),action("Pause","playback-set",[0]),action("Next","track",["next"])),
    setting("Music source",action("Bluetooth","audio-source",["bluetooth"]),action("Memory card","audio-source",["sd"]))));
  audioExtra();
}
function karaokePage(){
  intro("Karaoke");tabs("karaoke");
  main.append(section("Microphone and effects",loaded("karaoke settings","karaoke-get",c=>{
    const voice=select(VOICES.map((v,i)=>[i,v]).filter(([i])=>selectedModel!=="DitooMic5"||![1,2].includes(i)),c.mode);
    const original=check(c.original),background=check(c.lower_background),streaming=check(c.streaming);
    return el("div",{class:"stack"},field("Voice effect",voice),field("Original sound",original),field("Reduce background music",background),field("Streaming mode",streaming),
      liveButton("Apply voice settings",async()=>{const values=[Number(streaming.checked),Number(original.checked),Number(background.checked),Number(voice.value)];await run("karaoke-set",values);const r=(await run("karaoke-get")).data;const actual=[r.streaming,r.original,r.lower_background,r.mode];note(actual.every((value,i)=>value===values[i])?"Voice settings confirmed":"Speaker reported different voice settings");streaming.checked=Boolean(r.streaming);original.checked=Boolean(r.original);background.checked=Boolean(r.lower_background);if(!Array.from(voice.options).some(o=>o.value===String(r.mode)))voice.append(el("option",{value:r.mode},"Current device setting"));voice.value=String(r.mode);},true));
  })),section("Record to memory card",setting("Recording",liveButton("Record",async()=>{if(confirm("Start recording microphone audio to the speaker's memory card?"))await run("record",["start"]);}),action("Stop","record",["stop"]),action("Play recording","record",["play"]),action("Stop playback","record",["stop-playback"])),desc("A memory card is required. Record only with permission.")));
}
function scheduleEditor(records,power=false){
  const index=select(records.map(a=>[a.index,(power?"Schedule ":"Alarm ")+(a.index+1)+(a.enabled?" · "+formatTime(a.hour,a.minute):" · Off")]),records[0].index);
  const edit=el("div",{class:"stack"});let a;
  function populate(){
    a=records.find(r=>r.index===Number(index.value));
    const enabled=check(a.enabled),time=el("input",{type:"time",value:formatTime(a.hour,a.minute)}),days=Array.from({length:7},(_,i)=>check(a.week_mask&(1<<i)));
    const dayRow=el("div",{class:"days"},...days.map((d,i)=>el("label",{},["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][i],d)));
    const volume=power?null:slider(a.volume),color=power?el("input",{type:"color",value:rgbHex(a.red,a.green,a.blue)}):null;
    edit.replaceChildren(field("Enabled",enabled),field("Time",time),el("div",{class:"field"},"Repeat",dayRow),power?field("Display color",color):setting("Alarm volume",volume.i,volume.v),desc("Other device-specific settings are preserved."),
      liveButton("Save "+(power?"schedule":"alarm"),async()=>{
        const [hour,minute]=timeParts(time.value),changes={enabled:Number(enabled.checked),hour,minute,week_mask:dayMask(days.map(d=>d.checked))};
        if(power){const [red,green,blue]=hexRGB(color.value);Object.assign(changes,{red,green,blue});}else changes.volume=Number(volume.i.value);
        await run(power?"power-schedule-set":"alarm-set",power?powerArgs(a,changes):alarmArgs(a,changes));
        const fresh=(await run(power?"power-schedule-get":"alarm-get")).data;records.splice(0,records.length,...fresh);populate();note("Schedule read back from speaker.");
      },true));
  }
  index.onchange=populate;populate();return el("div",{class:"stack"},field(power?"Power schedule":"Alarm",index),edit);
}
function alarmPage(power=false){
  const route=power?"power":"alarms";intro(power?"Power schedules":"Alarms");tabs(route);
  main.append(section(power?"Scheduled power":"Wake-up alarms",loaded(power?"schedules":"alarms",power?"power-schedule-get":"alarm-get",a=>{if(!Array.isArray(a))throw Error("Could not read schedules");return scheduleEditor(a,power);})));
}
function sleepPage(){
  intro("Sleep");tabs("sleep");
  main.append(section("Sleep mode",setting("Sleep display",action("Start","sleep-mode",[1]),action("Stop","sleep-mode",[0]))),section("Sleep scene",loaded("sleep settings","sleep-scene-get",a=>{
    const minutes=number(a.minutes,0,255),volume=slider(a.volume),light=slider(a.light),color=el("input",{type:"color",value:rgbHex(a.red,a.green,a.blue)}),enabled=check(a.enabled),sound=select(SLEEP_SOUNDS,a.mode);
    return el("div",{class:"stack"},field("Duration (minutes)",minutes),field("Sleep sound",sound),setting("Volume",volume.i,volume.v),setting("Night light",light.i,light.v),field("Light color",color),field("Enabled",enabled),
      liveButton("Save sleep timer",async()=>{await run("sleep-timer",[Number(minutes.value),Number(sound.value),Number(enabled.checked),a.frequency_tenths,Number(volume.i.value),...hexRGB(color.value),Number(light.i.value)]);note("Timer sent; check the speaker.");},true));
  })));
}
function plannerPage(){intro("Planner");tabs("planner");main.append(section("Daily planner",loaded("planner state","planner-get",a=>setting("Planner",desc(a.enabled?"Enabled":"Off"),action("Stop","planner-stop"))),desc("Creating new planner entries requires a compatible stored pixel asset. This transfer is not available in the current web app.")));}
function celebrationPage(){
  intro("Celebrations");tabs("celebrations");
  const slot=select(Array.from({length:10},(_,i)=>[i,"Date "+(i+1)]),0),date=el("input",{type:"date",value:new Date().toISOString().slice(0,10)}),time=el("input",{type:"time",value:"09:00"}),title=el("input",{maxlength:16}),enabled=check(true);
  main.append(section("Annual reminder",desc("Choose an entry to replace. Existing titles cannot yet be read by the web app."),field("Entry",slot),field("Title",title),field("Date (repeats annually)",date),field("Time",time),field("Enabled",enabled),liveButton("Save reminder",async()=>{if(!date.value)throw Error("Choose a date");if(!confirm("Replace the selected annual reminder?"))return;const [,m,d]=date.value.split("-").map(Number);await run("celebration-set",[Number(slot.value),Number(enabled.checked),m,d,...timeParts(time.value),0,title.value]);note("Reminder sent; check the speaker.");},true)));
}
function toolsPage(){
  intro("Tools");tabs("tools");
  const min=number(5,0,59),sec=number(0,0,59),red=number(0,0,999),blue=number(0,0,999);
  main.append(section("Stopwatch",row(action("Start","stopwatch",["start"]),action("Stop","stopwatch",["stop"]),action("Reset","stopwatch",["reset"]))),
    section("Countdown",row(field("Minutes",min),field("Seconds",sec)),row(action("Start timer","countdown",()=>[1,Number(min.value),Number(sec.value)]),action("Stop","countdown",[0,0,0]))),
    section("Scoreboard",row(field("Red team",red),field("Blue team",blue)),row(action("Show score","scoreboard",()=>[1,Number(red.value),Number(blue.value)]),action("Hide","scoreboard",[0,0,0]))),
    section("Noise meter",row(action("Show","noise",["on"]),action("Hide","noise",["off"]))));
}
function gamesPage(){
  intro("Games");tabs("games");
  const game=select(GAMES,1);
  const pad=el("div",{class:"dpad"});
  // Atomic press/release prevents a busy button or navigation from leaving a key held.
  for(const [key,label,cls] of [["up","↑","up"],["left","←","left"],["switch","OK","middle"],["right","→","right"],["down","↓","down"]]){
    const b=liveButton(label,async()=>{await live("game key",s=>s.run(async p=>{await p.write(0x17,build("key-down",[key]).payload);await new Promise(r=>setTimeout(r,90));await p.write(0x21,build("key-up",[key]).payload);}));});b.className=cls;b.setAttribute("aria-label",key);pad.append(b);
  }
  main.append(section("Choose a game",field("Game",game),row(action("Start game","game-start",()=>[Number(game.value)]),action("Exit game","game-stop"))),section("Controls",pad));
}
function weatherPage(){
  intro("Weather");tabs("weather");
  const temperature=number(20,-128,127),icon=select(WEATHER,"01d");
  main.append(section("Current conditions",field("Temperature (speaker's configured unit)",temperature),field("Conditions",icon),action("Update display","weather-now",()=>[Number(temperature.value),icon.value])));
}
function messagesPage(){
  intro("Messages");tabs("notifications");
  const text=el("textarea",{rows:3,maxlength:128,placeholder:"Message to display"});
  main.append(section("Send a message",field("Text",text),action("Show message","notify",()=>[1,text.value]),desc("Messages use a device notification icon. Automatic computer notifications are not available in the browser.")));
}
function settingsPage(){
  intro("Settings");tabs("settings");
  const name=el("input",{maxlength:60,placeholder:"Speaker name"});
  main.append(section("Device",field("Name",name),liveButton("Rename speaker",async()=>{if(confirm("Change the Bluetooth name?"))await run("name-set",[name.value]);})),
    section("Connection",setting("Selected model",desc(selectedModel)),setting("Disconnect",button("Disconnect speaker",()=>loseConnection()))),
    section("Advanced",desc("Technical settings and unverified firmware values are kept out of ordinary controls."),el("a",{href:"#diagnostics"},"Open developer tools")));
}
function commandCard(spec){
  const result=pre(""),inputs=spec.args.map(a=>{if(a.options)return select(a.options.map(x=>[x,x]));if(a.type==="integer"&&a.min===0&&a.max===1)return check();if(a.type==="integer")return number(a.min,a.min,a.max);return el("input",{type:"text",value:a.name==="when"?wallNow():a.name==="points_json"?'[[20,"01d"]]':""});});
  const vals=()=>inputs.map((x,i)=>spec.args[i].type==="integer"?(x.type==="checkbox"?Number(x.checked):x.value===""?NaN:Number(x.value)):x.value);
  return el("div",{class:"stack"},el("div",{class:"fields"},...inputs.map((input,i)=>field(spec.args[i].name.replaceAll("_"," "),input))),row(button("Preview packet",safely(()=>{result.textContent=hex(build(spec.name,vals(),selectedModel).packet);})),liveButton("Send",async()=>{const v=vals(),c=build(spec.name,v,selectedModel);if(!c.query&&!confirm("Send this raw device command? It may change settings or start recording."))return;const r=await run(spec.name,v);result.textContent=JSON.stringify({...r,raw:undefined},null,2);})),result);
}
function developerPage(){
  intro("Developer tools");tabs("diagnostics");
  const search=el("input",{type:"search",placeholder:"Filter commands", "aria-label":"Filter commands"}),list=el("div",{class:"stack"});
  function update(){list.replaceChildren(...commands.filter(s=>s.name.includes(search.value.trim().toLowerCase())).map(spec=>{const d=el("details",{},el("summary",{},spec.name));d.addEventListener("toggle",()=>{if(d.open&&d.childElementCount===1){d.append(commandCard(spec));state();}});return d;}));}
  search.oninput=update;update();
  main.append(section("Connection diagnostics",desc("Last valid response: "+(lastResponse??"None")),row(liveButton("Probe speaker",async()=>note("Display responded: "+JSON.stringify((await run("display-status")).data))),button("Copy operation log",safely(()=>navigator.clipboard.writeText(JSON.stringify(logs,null,2)))))),section("Raw protocol commands",desc("These are engineering controls. Unknown values are not interpreted as verified options."),search,list));
}
function studioPage(){
  intro("Pixel editor");tabs("studio");
  const color=el("input",{type:"color",value:"#df523d","aria-label":"Paint color"}),tool=el("select",{"aria-label":"Drawing tool"},...["pencil","eraser","fill"].map(v=>el("option",{value:v},v)));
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
  card("Import / export",input,row(button("Project JSON",()=>download(new Blob([JSON.stringify(studio.toJSON())],{type:"application/json"}),"pixel-project.json")),button("PNG",()=>{const c=el("canvas",{width:16,height:16});paintCanvas(c,studio.current);c.toBlob(b=>download(b,"pixel.png"));}),button("Device file",safely(()=>downloadNative(studio.frames))))),
  card("Device",liveButton("Show on speaker",async()=>{const r=await live("show",s=>show(s,studio.frames));if(r)note(r);},true),field("Stored channel",slot),el("p",{class:"warning"},"Saving overwrites the selected slot. "),liveButton("Save to slot",async()=>{const target=parseSlot(slot.value);if(!confirm("Overwrite all artwork in device slot "+target+"?"))return;const r=await live("slot upload",s=>saveSlot(s,studio.frames,target,true));if(r)note("Transfer sent. Select slot and inspect the display; persistence not verified.");})))));
  refresh();viewCleanup=()=>{clearTimeout(previewTimer);window.removeEventListener("pointerup",stop);window.removeEventListener("pointercancel",stop);};
}
function galleryPage(){
  intro("Gallery");tabs("gallery");
  const query=el("input",{type:"search",placeholder:"Search artwork",maxlength:100,"aria-label":"Artwork search"});
  const results=el("div",{class:"gallery-grid"}),message=el("p",{role:"status","aria-live":"polite"});
  const category=select([["recommended","Recommended"],["new","New"],["cartoons","Characters"],["emoji","Emoji"],["nature","Nature"],["patterns","Patterns"]],"recommended");
  const auto=check(readPref("ditoo-gallery-auto")!=="off");
  auto.onchange=()=>writePref("ditoo-gallery-auto",auto.checked?"on":"off");
  let page=1,requestId=0,activeQuery="",activeCategory="recommended",request=null,disposed=false,selecting=false;
  const previous=button("Previous",()=>load(page-1)),next=button("Next",()=>load(page+1));
  const previews=new Set(),reduceMotion=matchMedia("(prefers-reduced-motion: reduce)").matches;
  const previewTimer=setInterval(()=>{
    prunePreviews(previews);
    if(reduceMotion||document.hidden)return;
    const now=performance.now();
    for(const p of previews){if(p.frames.length>1&&now>=p.at){p.index=(p.index+1)%p.frames.length;paintCanvas(p.canvas,p.frames[p.index]);p.at=now+Math.max(25,p.frames[p.index].duration);}}
  },25);
  previous.disabled=next.disabled=true;
  function animate(canvas,frames){paintCanvas(canvas,frames[0]);previews.add({canvas,frames,index:0,at:performance.now()+frames[0].duration});}
  async function selectArtwork(frames){
    if(disposed||selecting)return;
    selecting=true;
    try{
      if(busy||!allowed())throw Error("Wait for the current operation to finish");
      studio.checkpoint();studio.frames=frames.map(f=>({rgb:f.rgb.slice(),duration:f.duration}));studio.index=0;
      writePref("ditoo-draft",JSON.stringify(studio.toJSON()));
      if(auto.checked){
        // Temporary display only. Never overwrite a stored slot from the gallery.
        try{const r=await live("gallery display",s=>show(s,studio.frames));if(r)note("Artwork sent to speaker");}
        catch(e){note("Artwork imported. Could not show it on the speaker: "+e.message);}
      }
      if(!disposed&&allowed())location.hash="studio";
    }finally{selecting=false;}
  }
  const samples=el("div",{class:"gallery-grid"},...starterArt.map(item=>{
    const canvas=el("canvas",{width:16,height:16,"aria-hidden":"true"});animate(canvas,item.frames);
    const choose=liveButton("",()=>selectArtwork(copyStarter(item)));choose.className="gallery-preview";choose.setAttribute("aria-label","Select "+item.title);choose.append(canvas);
    return el("article",{class:"gallery-item"},choose,el("h3",{},item.title));
  }));
  function tile(item,signal){
    const canvas=el("canvas",{width:16,height:16,"aria-hidden":"true"});
    const preview=liveButton("",async()=>{
      if(!frames){note("Artwork preview is not ready");return;}
      await selectArtwork(frames);
    });
    preview.className="gallery-preview";preview.setAttribute("aria-label","Select "+item.title);preview.disabled=true;preview.removeAttribute("data-live");
    // A live button may be re-enabled by global state(). Guard the handler
    // until its content is decoded, including while a transfer is running.
    const placeholder=el("span",{class:"gallery-placeholder"},"Loading…");
    preview.append(placeholder);
    const source=el("a",{href:item.source,target:"_blank",rel:"noopener noreferrer"},"Open original");
    const c=el("article",{class:"gallery-item"},preview,el("h3",{},item.title),desc(item.artist||"Divoom community"),source);
    let frames=null;
    async function prepare(){
      try{
        frames=await fetchArtwork(item,signal);
        if(disposed||signal.aborted)return;
        preview.replaceChildren(canvas);animate(canvas,frames);preview.dataset.live="";preview.disabled=busy||!allowed();
      }catch(e){
        if(disposed||signal.aborted)return;
        placeholder.textContent="Preview unavailable";preview.removeAttribute("data-live");preview.disabled=true;
        source.textContent="Download from Divoom";
      }
    }
    return {element:c,prepare};
  }
  async function load(target=1){
    if(disposed||selecting)return;
    const q=query.value.trim(),cat=category.value;
    if(q!==activeQuery||cat!==activeCategory)target=1;
    page=Math.max(1,Math.min(500,target));activeQuery=q;activeCategory=cat;
    request?.abort();const controller=new AbortController();request=controller;
    const id=++requestId;
    message.textContent=q?"Searching…":"Loading community artwork…";
    previous.disabled=next.disabled=true;results.replaceChildren();prunePreviews(previews);
    try{
      const items=q?await searchGallery(q,page,fetch,controller.signal):await browseGallery(cat,page,fetch,controller.signal);
      if(disposed||id!==requestId)return;
      message.textContent=items.length?(q?"Search results":"Community artwork")+" · Page "+page:"No artwork found. Try a different category or search.";
      const tiles=items.map(item=>tile(item,controller.signal));
      results.append(...tiles.map(t=>t.element));
      previous.disabled=page<=1;next.disabled=page>=500||items.length<PAGE_SIZE;
      let index=0;
      // At most three artwork downloads at once, cancelled when changing the listing.
      await Promise.all(Array.from({length:Math.min(3,tiles.length)},async()=>{while(!controller.signal.aborted&&index<tiles.length)await tiles[index++].prepare();}));
    }catch(e){
      if(disposed||id!==requestId)return;
      message.replaceChildren(document.createTextNode("Community gallery is unavailable. "),
        button("Retry",()=>load(page)),document.createTextNode(" You can still use starter artwork or open the official gallery."));
      if(e.code!==undefined)message.append(el("small",{class:"description"}," (Divoom error "+String(e.code)+": "+e.message+")"));
      previous.disabled=page<=1;
    }
  }
  const form=el("form",{class:"row"},query,el("button",{type:"submit",class:"primary"},"Search"),button("Clear",()=>{query.value="";load(1);}));
  form.onsubmit=e=>{e.preventDefault();load(1);};
  category.onchange=()=>{query.value="";load(1);};
  main.append(section("Divoom community",form,row(field("Browse by category",category),field("Show on speaker when selected",auto)),message,results,row(previous,next),
      el("a",{href:galleryURL,target:"_blank",rel:"noopener noreferrer"},"Browse the official gallery")),
    section("Starter artwork",desc("Available without internet. Click a preview to select."),samples));
  viewCleanup=()=>{disposed=true;request?.abort();clearInterval(previewTimer);previews.clear();};load(1);
}
function audioExtra(){
  const audio=el("audio",{controls:""}),file=el("input",{type:"file",accept:"audio/*"}),url=el("input",{type:"url",placeholder:"https://…","aria-label":"Radio stream URL"});let objectURL;
  file.onchange=()=>{if(!file.files[0])return;if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(file.files[0]);audio.src=objectURL;};
  const output=audioOutputControl({media:audio,el,button,field,row,desc});
  main.append(card("Music from this computer",output.element,file,row(url,button("Load stream",safely(()=>{const u=new URL(url.value);if(u.protocol!=="https:"||u.username||u.password)throw Error("Use an HTTPS stream URL");audio.src=u.href;}))),audio));
  viewCleanup=()=>{output.dispose();audio.pause();if(objectURL)URL.revokeObjectURL(objectURL);};
}

const pages={dashboard,display:clockPage,lighting:lightingPage,studio:studioPage,gallery:galleryPage,audio:audioPage,karaoke:karaokePage,video:()=>{viewCleanup=videoPage({main,el,button,field,row,section,desc,intro,tabs,safely,live,allowed,isBusy:()=>busy,note});},alarms:()=>alarmPage(),power:()=>alarmPage(true),sleep:sleepPage,planner:plannerPage,celebrations:celebrationPage,tools:toolsPage,games:gamesPage,weather:weatherPage,notifications:messagesPage,settings:settingsPage,diagnostics:developerPage};
function render(){
  viewCleanup();viewCleanup=()=>{};main.replaceChildren();
  if(!allowed()){state();return;}
  const requested=location.hash.slice(1)||"dashboard",route=Object.hasOwn(pages,requested)?requested:"dashboard";
  const group=Object.keys(groups).find(g=>groups[g].includes(route));
  for(const a of $("nav").querySelectorAll("a"))a.setAttribute("aria-current",a.hash==="#"+group?"page":"false");
  pages[route]();state();
}
try{const draft=readPref("ditoo-draft");if(draft)studio.load(JSON.parse(draft));}catch{}
window.addEventListener("hashchange",render);setupView();render();
const buildRevision=document.querySelector('meta[name="ditoo-build"]')?.content;
$("update-app").onclick=safely(async()=>{
  if(!availableRevision||busy||connecting||updating)return;
  const revision=availableRevision;
  // Persist the current artwork before closing the session. If storage fails,
  // do not navigate away and lose a user's draft.
  try{localStorage.setItem("ditoo-draft",JSON.stringify(studio.toJSON()));}
  catch{throw Error("Could not save your artwork. Export your project before reloading.");}
  updating=true;state();
  try{if(session)await loseConnection();location.replace(releaseURL(location.href,revision));}
  finally{updating=false;state();}
});
monitorRelease({current:buildRevision,onUpdate:revision=>{availableRevision=revision;state();}});

