import test from "node:test";
import assert from "node:assert/strict";
import {youtubeURL,proxyURL,clipRange,downloadVideo,MAX_VIDEO_BYTES,DOWNLOAD_FORMAT} from "../web/src/video-source.mjs";
import {nextFrameDue,prepareVideoDisplay,streamClip,sendVideoFrame} from "../web/src/video-display.mjs";
test("only canonical single-video URLs and trusted HTTPS proxy bases",()=>{
 assert.equal(youtubeURL("https://youtu.be/abcdefghijk?t=20"),"https://www.youtube.com/watch?v=abcdefghijk");
 assert.equal(youtubeURL("https://www.youtube.com/shorts/abcdefghijk"),"https://www.youtube.com/watch?v=abcdefghijk");
 for(const u of ["https://youtube.com.evil/watch?v=abcdefghijk","https://youtube.com/playlist?list=123","http://youtu.be/abcdefghijk","https://a:b@youtu.be/abcdefghijk"])assert.throws(()=>youtubeURL(u));
 assert.equal(proxyURL(""),undefined);assert.throws(()=>proxyURL("https://user:pass@proxy.example/"));
 assert.deepEqual(clipRange("1.25","4.5",10),{start:1.25,end:4.5});
 for(const [a,b] of [["","5"],["5","5"],["0","11"],["-1","3"]])assert.throws(()=>clipRange(a,b,10));
});
test("download complete muxed video, then release engine; no section arguments",async()=>{
 let terminated=0;const info={title:"Test",duration:20,filesize:5};
 const result=await downloadVideo({url:"https://youtu.be/abcdefghijk",proxy:"https://proxy.example/",createEngine:async options=>{
   assert.equal(options.corsProxy,"https://proxy.example/");assert.equal(options.storage,"memory");
   return {extractInfo:async(u,o)=>{assert.equal(o.format,DOWNLOAD_FORMAT);return info;},
     download:async(i,o)=>{assert.strictEqual(i,info);assert.equal(o.max_filesize,MAX_VIDEO_BYTES);assert.equal("download_ranges" in o,false);return [{mimeType:"video/mp4",data:Uint8Array.of(1,2,3)}];},terminate(){terminated++;}};
 }});
 assert.equal(result.title,"Test");assert.equal(result.blob.size,3);assert.equal(terminated,1);
});
test("reject oversized or cancelled downloads",async()=>{
 let downloads=0,closed=0;
 const createEngine=async()=>({extractInfo:async()=>({duration:30,filesize:MAX_VIDEO_BYTES+1}),download:async()=>{downloads++;},terminate(){closed++;}});
 await assert.rejects(downloadVideo({url:"https://youtu.be/abcdefghijk",createEngine}),/40 MB/);
 assert.equal(downloads,0);assert.equal(closed,1);
 const c=new AbortController();c.abort();await assert.rejects(downloadVideo({url:"https://youtu.be/abcdefghijk",signal:c.signal,createEngine}),{name:"AbortError"});
});
test("frame pacing follows media clock; no persistent slot packets",async()=>{
 const calls=[],session={run:fn=>fn({write:async(op,p)=>calls.push(op),transport:{discard(){}}})};
 await prepareVideoDisplay(session,undefined,async()=>{});
 await sendVideoFrame(session,new Uint8Array(768));
 assert.deepEqual(calls,[0x45,0x44]);
 assert.equal(nextFrameDue(null,0),true);assert.equal(nextFrameDue(1,1.05),false);assert.equal(nextFrameDue(1,1.2),true);
 const video={paused:false,ended:false,currentTime:0,readyState:2},signal=new AbortController().signal,times=[];
 await streamClip({session,video,canvas:null,end:0.65,signal,sample:()=>new Uint8Array(768),send:async()=>{times.push(video.currentTime);},wait:async()=>{video.currentTime+=0.1;}});
 assert.deepEqual(times.map(x=>Math.round(x*10)),[0,2,4,6]);
});
