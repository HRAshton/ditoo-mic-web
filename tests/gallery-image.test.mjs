import test from "node:test";
import assert from "node:assert/strict";
import {inspectGalleryImage} from "../web/src/gallery-image.mjs";
import {prunePreviews} from "../web/src/gallery-previews.mjs";
import {fetchArtwork} from "../web/src/gallery-art.mjs";
const be32=n=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255];
const le16=n=>[n&255,n>>>8];
const le32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,n>>>24];
const txt=s=>Array.from(s,c=>c.charCodeAt(0));
const pngChunk=(name,data)=>[...be32(data.length),...txt(name),...data,0,0,0,0];
function png(w,h,count=0){
 return Uint8Array.from([137,80,78,71,13,10,26,10,...pngChunk("IHDR",[...be32(w),...be32(h),8,2,0,0,0]),
 ...(count?pngChunk("acTL",[...be32(count),0,0,0,0]):[]),...pngChunk("IDAT",[0]),...pngChunk("IEND",[])]);
}
function gif(w,h,count,fw=w,fh=h){
 const frame=[0x2c,0,0,0,0,...le16(fw),...le16(fh),0,2,1,0,0];
 return Uint8Array.from([...txt("GIF89a"),...le16(w),...le16(h),0,0,0,...Array.from({length:count},()=>frame).flat(),0x3b]);
}
function jpeg(w,h){
 return Uint8Array.of(255,216,255,192,0,11,8,h>>>8,h&255,w>>>8,w&255,1,1,17,0,255,217);
}
function webp(w,h){
 const bits=(w-1)|((h-1)<<14),body=[...txt("VP8L"),...le32(5),0x2f,...le32(bits),0];
 return Uint8Array.from([...txt("RIFF"),...le32(body.length+4),...txt("WEBP"),...body]);
}
test("inspect all supported image headers and reject large dimensions before decode",()=>{
 for(const [type,make] of [["image/png",png],["image/gif",(w,h)=>gif(w,h,1)],["image/jpeg",jpeg],["image/webp",webp]]){
   assert.deepEqual(inspectGalleryImage(make(16,16),type),{width:16,height:16,frames:1});
   assert.throws(()=>inspectGalleryImage(make(4096,4096),type),/budget/);
 }
});
test("animated image budgets include full canvas per frame and validate subframes",()=>{
 assert.deepEqual(inspectGalleryImage(gif(16,16,16),"image/gif"),{width:16,height:16,frames:16});
 assert.throws(()=>inspectGalleryImage(gif(512,512,31),"image/gif"),/budget/);
 assert.throws(()=>inspectGalleryImage(gif(16,16,256),"image/gif"),/budget/);
 assert.throws(()=>inspectGalleryImage(gif(16,16,1,1024,16),"image/gif"),/budget/);
 assert.throws(()=>inspectGalleryImage(png(512,512,31),"image/png"),/budget/);
 assert.throws(()=>inspectGalleryImage(gif(16,16,1).slice(0,-1),"image/gif"),/Malformed/);
});
test("oversized remote still and animation fail before browser decode",async()=>{
 for(const bytes of [png(4096,4096),gif(512,512,31)]){
   await assert.rejects(fetchArtwork({asset:"https://example.com/large"},undefined,async()=>new Response(bytes)),/budget/);
 }
});
test("prune disconnected preview resources independently of animation",()=>{
 const active={canvas:{isConnected:true},frames:[{}]},old={canvas:{isConnected:false},frames:[{}]};
 const previews=new Set([active,old]);prunePreviews(previews);assert.deepEqual([...previews],[active]);
 for(let i=0;i<100;i++){previews.add({canvas:{isConnected:false},frames:[{}]});prunePreviews(previews);}
 assert.equal(previews.size,1);
});
