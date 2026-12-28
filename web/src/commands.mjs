import {le16,read16,frame} from "./protocol.mjs";
// Registry definitions are wire specifications, not a model-wide hardware support claim.
const specs=new Map();
const int=(name,min=0,max=255)=>({name,min,max,type:"integer"});
const flag=name=>int(name,0,1), level=name=>int(name,0,100);
const text=name=>({name,type:"string"});
const choice=(name,...options)=>({name,type:"string",options});
const rgb=()=>["red","green","blue"].map(n=>int(n));
const slot=()=>int("slot",0,254), u16=name=>int(name,0,65535);
const utf8=s=>Array.from(new TextEncoder().encode(s));
const utf16=(s,big=false)=>Array.from({length:s.length},(_,i)=>{const a=le16(s.charCodeAt(i));return big?a.reverse():a;}).flat();
const zeros=n=>Array(n).fill(0);
const enumIndex=(v,a)=>a.indexOf(v);
const keys=["left","right","up","down","switch"],tools=["stopwatch","scoreboard","noise","countdown"];
export const icons=["d","n"].flatMap(p=>["01","02","03","04","09","10","11","13","50"].map(x=>x+p));
let domain="display";
function add(name,opcode,args=[],encode=v=>v,query=false,minimum=1){
  if(specs.has(name))throw Error("Duplicate "+name);
  specs.set(name,{name,domain,opcode,args,encode,query,minimum});
}
function get(name,op,p=[],min=1){add(name,op,[],()=>p,true,min);}
function pair(name,read,write,p=[],arg=flag("enabled")){get(name+"-get",read,p);add(name+"-set",write,[arg]);}
function extpair(name,sub){get(name+"-get",0xbd,[sub,255]);add(name+"-set",0xbd,[flag("enabled")],v=>[sub,...v]);}
get("display-status",0x46,[],7);get("display-settings",0x46,[],20);
get("brightness-get",0x31);add("brightness",0x74,[level("value")]);
add("visualizer",0x45,[int("preset")],v=>[4,...v,...zeros(8)]);
add("special-display",0x45,[int("preset")],v=>[3,...v]);
add("gallery-mode",0x45,[],()=>[2]);
add("visualizer-custom",0xb6,[int("index",0,254)]);get("visualizer-custom-get",0xb6,[255]);
add("slot-select",0xbd,[slot()],v=>[0x17,...v]);get("slot-current",0xbd,[0x17,255]);
add("slot-clear",0xbd,[slot()],v=>[0x16,...v]);get("slot-duration-get",0xbd,[0x15],2);
add("slot-duration-set",0xbd,[u16("duration")],v=>[0x14,...le16(v[0])]);
add("gif-duration",0xbd,[u16("duration")],v=>[0x1b,...le16(v[0])]);add("gif-speed",0x16,[u16("speed")],v=>le16(v[0]));
domain="clock";
add("clock",0x45,[],()=>[0]);pair("clock-format",0x2d,0x2d,[255],flag("flag"));
get("clock-preview-get",0x26,[255]);add("clock-preview",0x26,[flag("enabled")]);
add("clock-set",0x45,[int("face",0,13),...rgb(),int("variant"),flag("flag"),flag("humidity"),flag("weather"),flag("number")],
  ([face,r,g,b,variant,flag,h,w,n])=>[0,variant,face,flag,h,w,n,r,g,b]);
function wall(when) {
  const m=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?$/.exec(when);
  if(!m)throw Error("Expected ISO wall-clock timestamp");
  const [year,month,day,hour,minute,second]=m.slice(1).map(x=>Number(x??0));
  const d=new Date(0);d.setUTCFullYear(year,month-1,day);d.setUTCHours(hour,minute,second,0);
  if(year<1||d.getUTCFullYear()!==year||d.getUTCMonth()+1!==month||d.getUTCDate()!==day||hour>23||minute>59||second>59)throw Error("Invalid date/time");
  return {year,month,day,hour,minute,second,weekday:d.getUTCDay()};
}
add("time-set",0x18,[text("when")],([w])=>{const d=wall(w);return [d.year%100,Math.floor(d.year/100),d.month,d.day,d.hour,d.minute,d.second,d.weekday];});
domain="lighting";
add("light-set",0x45,[...rgb(),level("brightness"),int("effect",0,4),flag("enabled")],v=>[1,...v,0,0,0]);
add("button-light",0x23,[choice("selection","left","right","middle")],([v])=>[enumIndex(v,["left","right","middle"])]);
add("led-mode",0x6e,[flag("enabled")]);
add("led-speed",0x86,[int("speed",1,255)],v=>[0,...v]);
add("led-text",0x86,[text("text")],([s])=>{if(s.length>255)throw Error("Maximum 255 UTF-16 units");return [1,s.length,...utf16(s)];});
domain="audio";
get("volume-get",9);add("volume-set",8,[level("value")]);get("playback-get",0xb);add("playback-set",0xa,[flag("state")]);
get("audio-source-get",0x13);add("audio-source",5,[choice("source","bluetooth","sd")],([v])=>[v==="sd"?3:0]);
add("track",0x12,[choice("direction","previous","next")],([v])=>[v==="next"?1:0]);
get("sd-status",0x15);get("sd-count",0x7d,[],2);get("sd-info",0xb4);
add("sd-track",0x11,[u16("id")],v=>le16(v[0]));add("sd-position",0xb8,[u16("position")],v=>le16(v[0]));add("sd-mode",0xb9,[int("mode")]);
extpair("save-volume",0x19);pair("song-name",0x83,0x83,[255]);
get("song-name-style-get",0xbd,[0x1c,0]);add("song-name-style",0xbd,[int("speed"),...rgb()],v=>[0x1c,1,...v]);
add("mixer-start",0x6a,[],()=>[0,0,1]);add("mixer-stop",0x6a,[],()=>[0,0,0]);
add("mixer-track",0x6a,[int("track"),int("sample"),flag("enabled")]);add("mixer-new",0xbc,[int("group"),int("value")]);
domain="karaoke";
get("mic-status",0xbd,[0x20,0]);get("karaoke-get",0xbd,[0x1e,0],4);
add("karaoke-set",0xbd,[flag("streaming"),flag("original"),flag("lower_background"),int("mode",0,8)],(v,model)=>{
  if(model==="DitooMic5"&&[1,2].includes(v[3]))throw Error("EDM presets unavailable on DitooMic5");return [0x1e,1,v[1],v[2],v[0],v[3],...zeros(8)];});
const actions=["status","start","stop","play","stop-playback"];
add("record",0xbd,[choice("action",...actions)],([v])=>[0x1d,enumIndex(v,actions)],v=>v[0]==="status");
domain="alarms";
get("alarm-get",0x42,[],100);
const hour=int("hour",0,23),minute=int("minute",0,59),week=int("week_mask",0,127),frequency=int("frequency_tenths",0,12799);
const base100=n=>[n%100,Math.floor(n/100)];
add("alarm-set",0x43,[int("index",0,9),flag("enabled"),hour,minute,week,int("mode"),int("trigger_mode"),frequency,level("volume")],
 v=>[...v.slice(0,7),...base100(v[7]),v[8]]);
add("alarm-preview",0xa5,[flag("enabled"),int("scene"),level("volume")]);
add("alarm-preview-volume",0xa6,[level("volume")]);
add("alarm-voice",0x82,[choice("action","record","play","stop"),int("index",0,9)],([a,i])=>[enumIndex(a,["record","play","stop"]),i]);
domain="sleep";
get("sleep-get",0x79,[255]);add("sleep-mode",0x79,[flag("enabled")]);get("sleep-scene-get",0xa2,[],10);
const sleepArgs=[int("mode"),flag("enabled"),frequency,level("volume"),...rgb(),level("light")];
const scene=([m,e,f,...rest])=>[m,e?255:0,...base100(f),...rest];
add("sleep-scene",0x41,sleepArgs,scene);add("sleep-timer",0x40,[int("minutes"),...sleepArgs],([m,...v])=>[m,...scene(v)]);
add("sleep-preview",0xa3,[flag("enabled"),int("scene"),level("volume")]);add("sleep-preview-volume",0xa4,[level("volume")]);
add("sleep-color",0xad,rgb());add("sleep-light",0xae,[level("level")]);
domain="power";
get("power-off-get",0xac,[],2);add("power-off-set",0xab,[u16("timer")],v=>le16(v[0]));
get("power-schedule-get",0x1f,[0],72);add("power-schedule-set",0x1f,[int("index",0,8),flag("enabled"),int("mode"),hour,minute,week,...rgb()],v=>[1,...v]);
get("power-channel-get",0x8a,[0]);add("power-channel-set",0x8a,[int("channel")],v=>[1,...v]);
pair("energy",0xb3,0xb2);get("startup-voice-volume-get",0xbb,[0,0]);add("startup-voice-volume-set",0xbb,[level("volume")],v=>[1,...v]);
domain="planner";get("planner-get",0x57,[0]);add("planner-stop",0x57,[],()=>[1]);
domain="celebrations";
add("celebration-set",0x54,[int("index",0,9),flag("enabled"),int("month",1,12),int("day",1,31),hour,minute,flag("gif"),text("title")],v=>{
  const [, ,m,d]=v;wall("2000-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0")+"T00:00");
  const s=v[7];if(s.length>16||s.includes("\0"))throw Error("Invalid title");
  return [...v.slice(0,7),...utf16(s,true),...zeros(32-s.length*2)];
});
domain="weather";
add("weather-now",0x5f,[int("temperature",-128,127),choice("icon",...icons)],([t,i])=>[t&255,icons.indexOf(i)+1]);
add("weather-forecast",0x5d,[text("when"),text("points_json")],([when,json])=>{
  const d=wall(when),p=JSON.parse(json);
  if(!Array.isArray(p)||p.length<1||p.length>255||p.some(v=>!Array.isArray(v)||v.length!==2||!Number.isInteger(v[0])||v[0]<-128||v[0]>127||!icons.includes(v[1])))throw Error("Invalid forecast pairs");
  return [...le16(d.year),d.month,d.day,d.hour,d.minute,p.length,...p.flatMap(([t,i])=>[t&255,icons.indexOf(i)+1]),0,0,0];
});
get("weather-display-get",0x73);add("weather-display-set",0x5e,[1,2,3,4,5].map(n=>int("mode"+n)).concat(u16("interval")),v=>[...v.slice(0,5),...le16(v[5])]);
get("temperature-unit-get",0x2b,[255]);add("temperature-unit",0x2b,[flag("flag")]);
domain="notifications";
add("notify",0x50,[int("code"),text("text")],([c,s])=>{const v=utf8(s);if(v.length>128)throw Error("Maximum 128 UTF-8 bytes");return [c,v.length,...v];});
add("notification-preview",0x50,[int("index",0,254)],([i])=>[i+(i>=8?1:0)]);add("notification-reset",0x84);
domain="games";
add("game-start",0xa0,[int("game",1,15)],v=>[1,...v]);add("game-stop",0xa0,[],()=>[0,0]);
for(const [name,op] of [["key-down",0x17],["key-up",0x21]])add(name,op,[choice("key",...keys)],([k])=>[keys.indexOf(k)+1]);
domain="tools";
add("tool-get",0x71,[choice("tool",...tools)],([t])=>[tools.indexOf(t)],true);
add("stopwatch",0x72,[choice("action","stop","start","reset")],([a])=>[0,enumIndex(a,["stop","start","reset"])]);
add("scoreboard",0x72,[flag("enabled"),int("red",0,999),int("blue",0,999)],([e,r,b])=>[1,e,...le16(r),...le16(b)]);
add("noise",0x72,[choice("state","on","off")],([v])=>[2,v==="on"?1:2]);
add("countdown",0x72,[flag("enabled"),int("minutes",0,59),int("seconds",0,59)],v=>[3,...v]);
domain="settings";
add("name-set",0x75,[text("name")],([s])=>{const v=utf8(s);if(!v.length||v.length>255||s.includes("\0"))throw Error("Invalid name");return [v.length,...v];});
get("device-info",0xbd,[0x2b,0]);get("firmware-get",0x97,[0]);extpair("auto-connect",0x1a);
pair("eye-guard",0x22,0x22,[255]);pair("sound-control",0xa8,0xa7);
export const commands=Object.freeze([...specs.values()]);
export function build(name,values=[],model="DitooMic"){
  const s=specs.get(name);if(!s||!["DitooMic","DitooMic5"].includes(model)||values.length!==s.args.length)throw Error("Invalid command or model");
  s.args.forEach((a,i)=>{const v=values[i];if(a.type==="integer"?(!Number.isInteger(v)||v<a.min||v>a.max):typeof v!=="string"||(a.options&&!a.options.includes(v)))throw Error("Invalid "+a.name);});
  const payload=s.encode(values,model),query=typeof s.query==="function"?s.query(values):s.query;
  return {opcode:s.opcode,payload,query,minimum:s.minimum,packet:frame(s.opcode,payload)};
}
export function decode(name,b){
  if(!b)return null;
  if(name==="display-status")return {mode:b[0],brightness:b[6]};
  if(name==="display-settings")return {mode:b[0],brightness:b[6],lighting:{red:b[3],green:b[4],blue:b[5],brightness:b[6],effect:b[7],enabled:b[8]},clock:{variant:b[11],red:b[12],green:b[13],blue:b[14],face:b[15],flag:b[16],humidity:b[17],weather:b[18],number:b[19]}};
  if(name==="volume-get")return {volume:b[0]};
  if(name==="karaoke-get")return {streaming:b[2],original:b[0],lower_background:b[1],mode:b[3]};
  if(name==="mic-status")return {code:b[0],warning:b[0]===0};
  if(name==="record")return {code:b[0],state:({1:"recording",2:"playing",3:"idle"})[b[0]]??"unknown"};
  if(name==="slot-current")return {slot:b[0]};
  if(name==="slot-duration-get")return {duration:read16(b)};
  if(name==="sd-status")return {present:b[0]===1};
  if(name==="planner-get")return {enabled:!!b[0]};
  if(name==="alarm-get"&&b.length===100)return Array.from({length:10},(_,i)=>{const x=b.slice(i*10);return {index:i,enabled:x[1],hour:x[2],minute:x[3],week_mask:x[4],mode:x[5],trigger_mode:x[6],frequency_tenths:x[7]+100*x[8],volume:x[9]};});
  if(name==="power-schedule-get"&&b.length===72)return Array.from({length:9},(_,i)=>{const x=b.slice(i*8);return {index:i,enabled:x[0],mode:x[1],hour:x[2],minute:x[3],week_mask:x[4],red:x[5],green:x[6],blue:x[7]};});
  if(name==="sleep-scene-get")return {minutes:b[0],mode:b[1],enabled:b[2]?1:0,frequency_tenths:b[3]+100*b[4],volume:b[5],red:b[6],green:b[7],blue:b[8],light:b[9]};
  return {raw:Array.from(b)};
}
