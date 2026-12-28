import test from "node:test";
import assert from "node:assert/strict";
import {FrameReader,hex,Session,ProtocolError,TimeoutError} from "../web/src/protocol.mjs";
import {build,commands,decode} from "../web/src/commands.mjs";
import {pixelFrame,displayPackets,slotPackets,encodeAnimation} from "../web/src/pixels.mjs";
import {Studio} from "../web/src/studio.mjs";
import {normalizeGallery,searchGallery,browseGallery,GalleryError} from "../web/src/gallery.mjs";
import {starterArt,copyStarter} from "../web/src/starter-art.mjs";

test("golden mic frame and fragmented/coalesced stream",()=>{
  const p=build("mic-status").packet;
  assert.equal(hex(p),"01 05 00 bd 20 00 e2 00 02");
  const r=new FrameReader();assert.equal(r.feed(p.slice(0,3)).length,0);
  const out=r.feed(Uint8Array.from([...p.slice(3),...p]));
  assert.equal(out.length,2);assert.equal(out[0].opcode,0xbd);
  assert.deepEqual([...out[1].payload],[0x20,0]);
  const bad=p.slice();bad[bad.length-2]^=1;
  assert.throws(()=>new FrameReader().feed(bad),ProtocolError);
});
test("command coverage, model validation and signed values",()=>{
  assert.equal(commands.length,109);
  assert.equal(new Set(commands.map(s=>s.name)).size,109);
  assert.deepEqual(build("countdown",[1,5,30]).payload,[3,1,5,30]);
  assert.deepEqual(build("weather-now",[-5,"01d"]).payload,[251,1]);
  assert.throws(()=>build("brightness",[101]));
  assert.throws(()=>build("karaoke-set",[0,0,0,1],"DitooMic5"));
  assert.equal(build("record",["status"]).query,true);
  assert.equal(build("record",["start"]).query,false);
});
test("pixel palette and slot chunking",()=>{
  const rgb=new Uint8Array(768);for(let i=0;i<256;i++)rgb.set(i%2?[255,255,255]:[0,0,0],3*i);
  const data=pixelFrame(rgb,100);
  assert.equal(data.length,45);assert.equal(data[0],0xaa);assert.equal(data[5],0);assert.equal(data[6],2);
  assert.equal(data[13],0xaa);
  assert.equal(displayPackets([{rgb,duration:100}])[0].opcode,0x44);
  const animation=encodeAnimation(Array.from({length:8},()=>({rgb,duration:100})));
  const p=slotPackets(animation,2);
  assert.equal(p.length,4);assert.equal(p[0][5],2);assert.equal(p[1].length,263);assert.deepEqual([...p.at(-1)],[2]);
});
test("editor fill, history and project format",()=>{
  const s=new Studio();s.checkpoint();s.fill(0,[255,0,0]);assert.equal(s.current.rgb[765],255);
  s.step(true);assert.equal(s.current.rgb[0],0);s.step(false);assert.equal(s.current.rgb[0],255);
  s.add();assert.equal(s.frames.length,2);assert.equal(s.current.rgb[0],255);
  const p=new Studio();p.load(s.toJSON());assert.deepEqual(p.toJSON(),s.toJSON());
});
test("gallery search uses root command and original keywords",async()=>{
  const data={ReturnCode:0,FileList:[{GalleryId:123,FileName:"Heart",GifUrl:"javascript:alert(1)"},{GalleryId:5,FileName:"Cat",userName:"Artist",FileSize:1,GifUrl:"https://example.org/cat.gif"}]};
  const r=normalizeGallery(data);assert.equal(r[0].image,null);assert.equal(r[1].image,"https://example.org/cat.gif");assert.equal(r[1].artist,"Artist");assert.equal(r[1].width,16);
  const results=await searchGallery("cat",2,async(url,options)=>{
    const body=JSON.parse(options.body);assert.equal(url,"https://app.divoom-gz.com/SearchGalleryV3");assert.equal(body.Command,"SearchGalleryV3");
    assert.equal(body.StartNum,21);assert.equal(body.EndNum,40);assert.equal(body.Keywords,"cat");assert.equal(body.KeywordsEn,"cat");
    assert.equal(body.FileSize,1);assert.equal(options.credentials,"omit");assert.equal("Token" in body,false);assert.equal("UserId" in body,false);
    assert.equal("SearchKey" in body,false);return {ok:true,json:async()=>data};
  });
  assert.equal(results.length,2);
});
test("gallery browse loads recommendations without a search and reports vendor errors",async()=>{
  const result=await browseGallery("recommended",1,async(url,o)=>{
    assert.equal(url,"https://app.divoom-gz.com/GetCategoryFileListV2");const body=JSON.parse(o.body);
    assert.equal(body.Command,"GetCategoryFileListV2");assert.equal(body.Classify,18);assert.equal(body.StartNum,1);assert.equal(body.FileSize,1);
    return {ok:true,json:async()=>({ReturnCode:0,FileList:[{GalleryId:7,FileName:"Pixel",FileId:"group1/M00/a.png"},{GalleryId:8,PrivateFlag:1}]})};
  });
  assert.equal(result.length,1);assert.equal(result[0].image,"https://f.divoom-gz.com/group1/M00/a.png");
  await assert.rejects(searchGallery("cat",1,async()=>({ok:true,json:async()=>({ReturnCode:10,ReturnMessage:"Command is not match"})})),e=>e instanceof GalleryError&&e.code===10&&e.message==="Command is not match");
  assert.equal(normalizeGallery({ReturnCode:0,FileList:[{FileId:"group1/M00/native"}]})[0].image,null);
});
test("starter artwork is editable without network and does not mutate templates",()=>{
  assert.equal(starterArt.length,4);
  const original=starterArt[0].frames[0].rgb.slice(),frames=copyStarter(starterArt[0]);
  assert.equal(frames[0].rgb.length,768);assert.ok(frames[0].rgb.some(v=>v!==0));frames[0].rgb.fill(0);
  assert.deepEqual(starterArt[0].frames[0].rgb,original);
});
test("ordered barrier discards stale extended reply",async()=>{
  const sent=[],q=[];
  const t={discard(){q.length=0;},async write(p){const op=p[3];sent.push(op);if(op===0x46)q.push({opcode:4,payload:Uint8Array.of(0xbd,85,0x1e,0,0,0,0)},{opcode:4,payload:Uint8Array.of(0x46,85,0,0,0,0,0,0,40)});if(op===0xbd&&p[5]===0)q.push({opcode:4,payload:Uint8Array.of(0xbd,85,0x1e,1,0,1,7)});},async receive(){if(!q.length)throw new TimeoutError();return q.shift();},async close(){}};
  const s=new Session(t);
  await s.execute(build("karaoke-set",[1,0,1,7]));const data=await s.execute(build("karaoke-get"));
  assert.deepEqual(sent,[0xbd,0x46,0xbd]);assert.equal(decode("karaoke-get",data).mode,7);
});
test("timeout poisons session rather than repeating a write",async()=>{
  let writes=0;
  const t={discard(){},async write(){writes++;},async receive(){throw new TimeoutError();},async close(){}};
  const s=new Session(t);await s.execute(build("brightness",[40]));
  await assert.rejects(s.execute(build("volume-get")),TimeoutError);
  await assert.rejects(s.execute(build("brightness",[41])),ProtocolError);
  assert.equal(writes,2);
});

test("karaoke flag order matches the reference independently for all switch combinations",()=>{
  for(let streaming=0;streaming<=1;streaming++)for(let original=0;original<=1;original++)for(let lower_background=0;lower_background<=1;lower_background++){
    const expected={streaming,original,lower_background,mode:6};
    const wire=[original,lower_background,streaming,6];
    for(const model of ["DitooMic","DitooMic5"]){
      assert.deepEqual(build("karaoke-set",[streaming,original,lower_background,6],model).payload,[0x1e,1,...wire,...Array(8).fill(0)]);
    }
    assert.deepEqual(decode("karaoke-get",Uint8Array.from(wire)),expected);
  }
});
test("duplicating a middle frame copies selected artwork and duration, not the next frame",()=>{
  const s=new Studio();
  s.current.rgb[0]=13;s.current.duration=123;
  s.add();s.current.rgb[0]=79;s.current.duration=456;s.index=0;
  s.add();assert.equal(s.index,1);assert.equal(s.frames.length,3);
  assert.deepEqual(s.frames.map(f=>[f.rgb[0],f.duration]),[[13,123],[13,123],[79,456]]);
  s.current.rgb[0]=200;assert.equal(s.frames[0].rgb[0],13);
  s.step(true);assert.equal(s.index,0);assert.equal(s.frames.length,2);
});

test("native gallery asset is retained without an image extension",()=>{
 const [art]=normalizeGallery({ReturnCode:0,FileList:[{GalleryId:2,FileId:"group1/M00/native",FileSize:1}]});
 assert.equal(art.image,null);assert.equal(art.asset,"https://f.divoom-gz.com/group1/M00/native");
});
