import {displayPackets} from "./pixels.mjs";
import {sleep} from "./protocol.mjs";
export const VIDEO_FPS=5;
export function sampleVideo(video,canvas){
  const w=video.videoWidth,h=video.videoHeight;
  if(!w||!h)throw Error("Video frame is not ready");
  canvas.width=canvas.height=16;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.imageSmoothingEnabled=true;ctx.fillStyle="#000";ctx.fillRect(0,0,16,16);
  const scale=Math.min(16/w,16/h),dw=Math.max(1,Math.round(w*scale)),dh=Math.max(1,Math.round(h*scale));
  ctx.drawImage(video,Math.floor((16-dw)/2),Math.floor((16-dh)/2),dw,dh);
  const rgba=ctx.getImageData(0,0,16,16).data,rgb=new Uint8Array(768);
  for(let i=0;i<256;i++)rgb.set(rgba.subarray(i*4,i*4+3),i*3);
  return rgb;
}
export async function prepareVideoDisplay(session,signal,wait=sleep){
  if(signal?.aborted)return;
  await session.run(async s=>{await s.write(0x45,[5]);});
  await wait(1500);
}
export async function sendVideoFrame(session,rgb){
  const packet=displayPackets([{rgb,duration:200}])[0];
  await session.run(async s=>{
    // These are fire-and-forget display packets. No query can overlap the
    // exclusive video operation; discard stale ACKs to bound the RX queue.
    s.transport.discard();await s.write(packet.opcode,packet.payload);s.transport.discard();
  });
}
export function nextFrameDue(lastTime,time,fps=VIDEO_FPS){
  return Number.isFinite(time)&&(lastTime===null||time<lastTime||time-lastTime>=1/fps-0.005);
}
// No frame backlog: the next iteration samples the current media clock only
// after the previous serial write resolves. Slow connections drop frames.
export async function streamClip({session,video,canvas,end,signal,wait=sleep,sample=sampleVideo,send=sendVideoFrame}){
  let last=null;
  while(!signal.aborted&&!video.paused&&!video.ended&&video.currentTime<end){
    const time=video.currentTime;
    if(video.readyState>=2&&nextFrameDue(last,time)){
      const rgb=sample(video,canvas);if(signal.aborted)break;
      await send(session,rgb);last=time;
    }
    await wait(20);
  }
}
