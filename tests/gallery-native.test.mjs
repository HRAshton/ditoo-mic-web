import test from "node:test";
import assert from "node:assert/strict";
import {createCipheriv,webcrypto} from "node:crypto";
import {decodeNative} from "../web/src/gallery-native.mjs";
import {fetchArtwork} from "../web/src/gallery-art.mjs";
function fixture(format,frames){
 const cipher=createCipheriv("aes-128-cbc","78hrey23y28ogs89","1234567890123456");cipher.setAutoPadding(false);
 const raw=Buffer.concat(frames.map(f=>Buffer.from(f)));
 return Buffer.concat([Buffer.from(format===8?[8]:[9,0,0,120]),cipher.update(raw),cipher.final()]);
}
test("decode an unpadded native still and animation independently encrypted by Node",async()=>{
 const a=Uint8Array.from({length:768},(_,i)=>i%256),b=a.map(v=>255-v);
 const still=await decodeNative(fixture(8,[a]),webcrypto.subtle);assert.deepEqual(still,[{rgb:a,duration:100}]);
 const animation=await decodeNative(fixture(9,[a,b]),webcrypto.subtle);assert.deepEqual(animation,[{rgb:a,duration:120},{rgb:b,duration:120}]);
 await assert.rejects(decodeNative(Uint8Array.of(9,0,0,120),webcrypto.subtle));
 await assert.rejects(decodeNative(Uint8Array.of(26),webcrypto.subtle));
});
test("fetch extensionless artwork without account credentials",async()=>{
 const rgb=new Uint8Array(768).fill(17);
 const frames=await fetchArtwork({asset:"https://f.divoom-gz.com/group1/M00/native"},undefined,async(url,options)=>{
   assert.equal(url,"https://f.divoom-gz.com/group1/M00/native");assert.equal(options.credentials,"omit");
   return new Response(fixture(8,[rgb]));
 });
 assert.deepEqual(frames,[{rgb,duration:100}]);
});

test("distinct fallback works for unsupported native content and HTTP failure",async()=>{
 const rgb=new Uint8Array(768).fill(27),asset="https://example.com/native",image="https://example.com/fallback.png";
 for(const response of [()=>new Response(Uint8Array.of(26)),()=>new Response("",{status:404})]){
   const urls=[];
   const frames=await fetchArtwork({asset,image},undefined,async url=>{
     urls.push(url);return url===asset?response():new Response(fixture(8,[rgb]));
   });
   assert.deepEqual(urls,[asset,image]);assert.deepEqual(frames,[{rgb,duration:100}]);
 }
});
test("cancellation does not start fallback and identical URLs are not retried",async()=>{
 const asset="https://example.com/native",image="https://example.com/image.png",c=new AbortController();
 let calls=0;
 await assert.rejects(fetchArtwork({asset,image},c.signal,async()=>{calls++;c.abort();throw Error("cancelled");}),{name:"AbortError"});
 assert.equal(calls,1);calls=0;
 await assert.rejects(fetchArtwork({asset,image:asset},undefined,async()=>{calls++;return new Response("",{status:404});}));
 assert.equal(calls,1);
});
