/** Shared source/destination geometry for the preview and transmitted RGB. */
export const FRAMING_MODES=Object.freeze([
  ["fit","Fit entire video"],["fill","Fill square (crop)"],
  ["width","Fit width"],["height","Fit height"],["stretch","Stretch to square"]
]);
export function frameGeometry(width,height,{mode="fit",x=0.5,y=0.5}={}){
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error("Video frame is not ready");
  if(!FRAMING_MODES.some(([id])=>id===mode))throw Error("Unknown framing mode");
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)throw Error("Invalid crop alignment");
  if(mode==="stretch")return {sx:0,sy:0,sw:width,sh:height,dx:0,dy:0,dw:16,dh:16,cropX:false,cropY:false};
  const scale=mode==="fill"?Math.max(16/width,16/height):mode==="width"?16/width:mode==="height"?16/height:Math.min(16/width,16/height);
  const sw=Math.min(width,16/scale),sh=Math.min(height,16/scale);
  const dw=Math.max(1,Math.min(16,Math.round(sw*scale))),dh=Math.max(1,Math.min(16,Math.round(sh*scale)));
  const cropX=width-sw>1e-6,cropY=height-sh>1e-6;
  return {sx:cropX?(width-sw)*x:0,sy:cropY?(height-sh)*y:0,sw,sh,dx:Math.floor((16-dw)/2),dy:Math.floor((16-dh)/2),dw,dh,cropX,cropY};
}
