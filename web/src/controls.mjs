/** Semantic labels and safe full-record editing helpers. */
export const VOICES=["Singing idol","EDM (C chord)","EDM (D chord)","Popular","Host","Studio","Original","Robot","Child"];
export const WEATHER=[["01d","Clear day"],["02d","Partly cloudy"],["03d","Cloudy"],["04d","Overcast"],["09d","Showers"],["10d","Rain"],["11d","Thunderstorm"],["13d","Snow"],["50d","Fog"],["01n","Clear night"],["02n","Partly cloudy night"],["03n","Cloudy night"],["04n","Overcast night"],["09n","Night showers"],["10n","Night rain"],["11n","Night thunderstorm"],["13n","Night snow"],["50n","Night fog"]];
export function rgbHex(r,g,b){return "#"+[r,g,b].map(v=>v.toString(16).padStart(2,"0")).join("");}
export function hexRGB(s){if(!/^#[0-9a-f]{6}$/i.test(s))throw Error("Choose a color");return s.slice(1).match(/../g).map(x=>parseInt(x,16));}
export function clockArgs(original,changes={}){
  if(!original)throw Error("Read clock settings before editing");
  const c={...original,...changes};
  return [c.face,c.red,c.green,c.blue,c.variant,c.flag,c.humidity,c.weather,c.number];
}
export function lightArgs(original,changes={}){
  if(!original)throw Error("Read lighting settings before editing");
  const c={...original,...changes};return [c.red,c.green,c.blue,c.brightness,c.effect,c.enabled];
}
export function alarmArgs(original,changes={}){
  if(!original)throw Error("Read the alarm before editing");
  const a={...original,...changes};
  return [a.index,Number(a.enabled),a.hour,a.minute,a.week_mask,a.mode,a.trigger_mode,a.frequency_tenths,a.volume];
}
export function powerArgs(original,changes={}){
  if(!original)throw Error("Read the power schedule before editing");
  const a={...original,...changes};return [a.index,Number(a.enabled),a.mode,a.hour,a.minute,a.week_mask,a.red,a.green,a.blue];
}
export function timeParts(value){
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))throw Error("Choose a valid time");
  return value.split(":").map(Number);
}
export function formatTime(h,m){return String(h).padStart(2,"0")+":"+String(m).padStart(2,"0");}
export function dayMask(days){return days.reduce((n,v,i)=>n|(v?1<<i:0),0);}
export function wallNow(d=new Date()){return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,19);}

/** A blank input is not slot zero. Validate before asking for overwrite consent. */
export function parseSlot(value){
  if(typeof value!=="string"||!/^\d+$/.test(value.trim()))throw Error("Choose a slot number from 0 to 254");
  const slot=Number(value);
  if(!Number.isInteger(slot)||slot<0||slot>254)throw Error("Choose a slot number from 0 to 254");
  return slot;
}
