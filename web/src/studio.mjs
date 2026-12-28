import {encodeAnimation} from "./pixels.mjs";
const blank=()=>({rgb:new Uint8Array(768),duration:100});
const copy=f=>({rgb:f.rgb.slice(),duration:f.duration});
export class Studio {
  frames=[blank()];index=0;undo=[];redo=[];
  snapshot(){return {frames:this.frames.map(copy),index:this.index};}
  checkpoint(){this.undo.push(this.snapshot());if(this.undo.length>30)this.undo.shift();this.redo=[];}
  restore(s){this.frames=s.frames;this.index=s.index;}
  step(back){const a=back?this.undo:this.redo,b=back?this.redo:this.undo;if(!a.length)return;b.push(this.snapshot());this.restore(a.pop());}
  get current(){return this.frames[this.index];}
  paint(i,color){this.current.rgb.set(color,i*3);}
  fill(i,color){const a=this.current.rgb,target=Array.from(a.slice(i*3,i*3+3));if(target.every((x,k)=>x===color[k]))return;
    const queue=[i],seen=new Set();while(queue.length){const n=queue.pop();if(seen.has(n)||!target.every((x,k)=>a[n*3+k]===x))continue;seen.add(n);this.paint(n,color);if(n%16)queue.push(n-1);if(n%16<15)queue.push(n+1);if(n>=16)queue.push(n-16);if(n<240)queue.push(n+16);}}
  add(){if(this.frames.length>=255)throw Error("Editor limit: 255 frames");this.checkpoint();const duplicate=copy(this.current);this.index++;this.frames.splice(this.index,0,duplicate);}
  remove(){if(this.frames.length===1)return;this.checkpoint();this.frames.splice(this.index,1);this.index=Math.min(this.index,this.frames.length-1);}
  clear(){this.checkpoint();this.current.rgb.fill(0);}
  toJSON(){return {version:1,frames:this.frames.map(f=>({rgb:Array.from(f.rgb),duration:f.duration}))};}
  load(data){if(data.version!==1||!Array.isArray(data.frames)||!data.frames.length||data.frames.length>255)throw Error("Invalid project");const fs=data.frames.map(f=>{if(!Array.isArray(f.rgb)||f.rgb.length!==768||f.rgb.some(v=>!Number.isInteger(v)||v<0||v>255)||!Number.isInteger(f.duration)||f.duration<1||f.duration>65535)throw Error("Invalid frame");return {rgb:Uint8Array.from(f.rgb),duration:f.duration};});this.checkpoint();this.frames=fs;this.index=0;}
}
export function paintCanvas(canvas,frame){const ctx=canvas.getContext("2d");const image=ctx.createImageData(16,16);for(let i=0;i<256;i++){image.data.set(frame.rgb.subarray(i*3,i*3+3),i*4);image.data[i*4+3]=255;}ctx.putImageData(image,0,0);}
function fromBitmap(bitmap,duration=100){const c=document.createElement("canvas");c.width=c.height=16;const ctx=c.getContext("2d",{willReadFrequently:true});ctx.imageSmoothingEnabled=false;ctx.fillStyle="#000";ctx.fillRect(0,0,16,16);
  const w=bitmap.displayWidth??bitmap.width,h=bitmap.displayHeight??bitmap.height,scale=Math.min(16/w,16/h);const dw=Math.max(1,Math.round(w*scale)),dh=Math.max(1,Math.round(h*scale));ctx.drawImage(bitmap,Math.floor((16-dw)/2),Math.floor((16-dh)/2),dw,dh);
  const rgba=ctx.getImageData(0,0,16,16).data,rgb=new Uint8Array(768);for(let i=0;i<256;i++)rgb.set(rgba.subarray(i*4,i*4+3),i*3);return {rgb,duration};}
export async function importImage(file,{signal,expected}={}){
  signal?.throwIfAborted();
  if(file.size>20_000_000)throw Error("File exceeds 20 MB");
  const animated=expected?expected.frames>1:/gif|webp|apng/i.test(file.type)||/\.(gif|webp|apng)$/i.test(file.name??"");
  const mime=file.type||(/\.gif$/i.test(file.name??"")?"image/gif":/\.webp$/i.test(file.name??"")?"image/webp":"image/png");
  if(animated){
    if(!globalThis.ImageDecoder||!await ImageDecoder.isTypeSupported(mime))throw Error("Animated image decoder unavailable; use supported desktop Chromium or import PNG frames");
    const data=await file.arrayBuffer();signal?.throwIfAborted();
    const decoder=new ImageDecoder({data,type:mime});
    const abort=()=>{decoder.close();};signal?.addEventListener("abort",abort,{once:true});
    try{
      await decoder.tracks.ready;signal?.throwIfAborted();
      const count=decoder.tracks.selectedTrack.frameCount;
      if(count<1||count>255||expected&&count!==expected.frames)throw Error("Unexpected artwork frame count");
      const frames=[];
      for(let i=0;i<count;i++){
        signal?.throwIfAborted();
        const {image}=await decoder.decode({frameIndex:i});
        try{
          signal?.throwIfAborted();
          if(expected&&(image.codedWidth>expected.width||image.codedHeight>expected.height||image.displayWidth>expected.width||image.displayHeight>expected.height))throw Error("Unexpected artwork dimensions");
          frames.push(fromBitmap(image,Math.min(65535,Math.max(1,Math.round((image.duration??100000)/1000)))));
        }finally{image.close();}
      }
      return frames;
    }finally{signal?.removeEventListener("abort",abort);if(!decoder.closed)decoder.close();}
  }
  const bitmap=await createImageBitmap(file);try{signal?.throwIfAborted();if(expected&&(bitmap.width>Math.max(expected.width,expected.height)||bitmap.height>Math.max(expected.width,expected.height)))throw Error("Unexpected artwork dimensions");return [fromBitmap(bitmap)];}finally{bitmap.close();}
}
export function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function downloadNative(frames){download(new Blob([encodeAnimation(frames)],{type:"application/octet-stream"}),"animation.bin");}
