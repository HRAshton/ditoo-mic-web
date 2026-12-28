import {test,expect} from "@playwright/test";

async function mockSerial(page,mode="good"){
  await page.addInitScript(({mode})=>{
    const serial=new EventTarget();
    let controller,port,closed=0,writes=[];
    Object.defineProperty(window,"serialTest",{value:{get closed(){return closed;},writes,drop(){controller.close();serial.dispatchEvent(new Event("disconnect"));}}});
    function packet(op,payload){
      const n=payload.length+3,b=[n&255,n>>8,op,...payload],sum=b.reduce((a,x)=>(a+x)&65535,0);
      return Uint8Array.of(1,...b,sum&255,sum>>8,2);
    }
    port={
      async open(){
        this.readable=new ReadableStream({start(c){controller=c;}});
        this.writable=new WritableStream({write(data){
          const op=data[3],payload=Array.from(data.slice(4,-3));writes.push({op,payload});
          if(op===0x46)controller.enqueue(packet(4,[0x46,85,...(mode==="wrong"?[0,0,0,0,0,0,255]:[0,0,0,1,2,3,40,0,1,0,0,1,255,255,255,0,1,0,1,0])]));
          if(op===9)controller.enqueue(packet(4,[9,85,35]));
          if(op===0xbd&&payload[0]===0x1e&&payload[1]===0)controller.enqueue(packet(4,[0xbd,85,0x1e,0,1,0,6]));
        }});
      },
      async close(){closed++;}
    };
    serial.getPorts=async()=>[];
    serial.requestPort=async()=>{if(mode==="cancel")throw new DOMException("No port","NotFoundError");return port;};
    Object.defineProperty(navigator,"serial",{value:serial,configurable:true});
  },{mode});
}
async function connect(page){
  await page.goto("/");
  await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  await expect(page.locator("#workspace")).toBeVisible();
}
test("first visit and deep link are gated, then validated device unlocks workspace",async({page},info)=>{
  await mockSerial(page);
  await page.goto("/#karaoke");
  await expect(page.getByRole("heading",{name:"Connect your Ditoo"})).toBeVisible();
  await expect(page.locator("#workspace")).toBeHidden();
  await page.screenshot({path:info.outputPath("connection.png")});
  await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Karaoke",exact:true})).toBeVisible();
  await expect(page.locator("#setup")).toBeHidden();
  await page.getByRole("button",{name:"Load karaoke settings"}).click();
  await expect(page.getByLabel("Voice effect")).toHaveValue("6");
  await expect(page.getByLabel("Voice effect").locator("option:checked")).toHaveText("Original");
  await expect(page.getByRole("button",{name:"Preview packet"})).toHaveCount(0);
  await page.screenshot({path:info.outputPath("karaoke.png")});
  await page.getByRole("button",{name:"Disconnect",exact:true}).click();
  await expect(page.locator("#workspace")).toBeHidden();
  await expect(page.getByRole("heading",{name:"Connect your Ditoo"})).toBeVisible();
});
test("chooser cancellation and wrong device leave workspace locked",async({page})=>{
  await mockSerial(page,"cancel");await page.goto("/");
  await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  await expect(page.getByRole("alert")).toContainText("No speaker selected");
  await expect(page.locator("#workspace")).toBeHidden();
});
test("wrong device is closed rather than unlocking the workspace",async({page})=>{
  await mockSerial(page,"wrong");await page.goto("/");
  await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  await expect(page.getByRole("alert")).toContainText("did not respond");
  await expect(page.locator("#workspace")).toBeHidden();
  expect(await page.evaluate(()=>window.serialTest.closed)).toBe(1);
});
test("navigation is compact and raw controls appear only in developer tools",async({page},info)=>{
  await mockSerial(page);await connect(page);
  await expect(page.locator("#nav a")).toHaveCount(6);
  await expect(page.getByRole("heading",{name:"Your device"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Preview packet"})).toHaveCount(0);
  await page.screenshot({path:info.outputPath("device.png")});
  await page.locator("#nav").getByRole("link",{name:"Create"}).click();
  await expect(page.getByRole("heading",{name:"Pixel editor"})).toBeVisible();
  await page.screenshot({path:info.outputPath("editor.png")});
  await page.locator("#nav").getByRole("link",{name:"Settings"}).click();
  await page.getByRole("link",{name:"Open developer tools"}).click();
  await page.getByRole("searchbox",{name:"Filter commands"}).fill("firmware-get");
  await page.locator("summary").filter({hasText:"firmware-get"}).click();
  await expect(page.getByRole("button",{name:"Preview packet"})).toBeVisible();
  await page.getByRole("button",{name:"Preview packet"}).click();
  await expect(page.locator("pre")).toContainText("97");
});
test("mobile layout and lost connection",async({page},info)=>{
  await page.setViewportSize({width:390,height:844});
  await mockSerial(page);await connect(page);
  await page.screenshot({path:info.outputPath("mobile.png")});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>window.serialTest.drop());
  await expect(page.getByRole("heading",{name:"Connect your Ditoo"})).toBeVisible();
  await expect(page.locator("#workspace")).toBeHidden();
});

test("gallery starts with local artwork and loads recommendations before search",async({page},info)=>{
  await mockSerial(page);
  const requests=[];
  await page.route("https://app.divoom-gz.com/**",async route=>{
    const body=route.request().postDataJSON();requests.push(body);
    await route.fulfill({json:{ReturnCode:0,FileList:[{GalleryId:1,FileName:body.Command==="SearchGalleryV3"?"Found cat":"Recommended art",userName:"Artist",FileSize:1}]}});
  });
  await connect(page);await page.locator("#nav").getByRole("link",{name:"Create"}).click();
  await page.getByRole("link",{name:"Gallery",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Starter artwork"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Recommended art"})).toBeVisible();
  expect(requests[0].Command).toBe("GetCategoryFileListV2");
  await page.getByRole("searchbox",{name:"Artwork search"}).fill("cat");
  // input has type=search.
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Found cat"})).toBeVisible();
  expect(requests.at(-1).Keywords).toBe("cat");
  await page.screenshot({path:info.outputPath("gallery.png")});
  await page.getByLabel("Show on speaker when selected").uncheck();
  await page.getByRole("button",{name:"Select Heart",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Pixel editor"})).toBeVisible();
});
test("starter artwork remains available if gallery rejects request",async({page})=>{
  await mockSerial(page);await page.route("https://app.divoom-gz.com/**",r=>r.fulfill({json:{ReturnCode:10,ReturnMessage:"Command is not match"}}));
  await page.goto("/#gallery");await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  await expect(page.getByText("Community gallery is unavailable.",{exact:false})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Heart",exact:true})).toBeVisible();
});

test("game and clock presets use meaningful labels and correct device values",async({page})=>{
  await mockSerial(page);await connect(page);
  await page.locator("#nav").getByRole("link",{name:"Tools"}).click();
  await page.getByRole("link",{name:"Games",exact:true}).click();
  const game=page.getByRole("combobox",{name:"Game",exact:true});
  await expect(game.locator("option")).toHaveCount(15);
  await game.selectOption({label:"Gomoku"});
  await page.getByRole("button",{name:"Start game",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.serialTest.writes.find(x=>x.op===0xa0)?.payload)).toEqual([1,10]);
  await page.locator("#nav").getByRole("link",{name:"Device",exact:true}).click();
  await page.getByRole("link",{name:"Clock",exact:true}).click();
  await page.getByRole("button",{name:"Load clock settings"}).click();
  await expect(page.getByLabel("Clock design").locator("option")).toHaveCount(14);
  await expect(page.getByLabel("Clock design").locator("option:checked")).toHaveText("Classic dots");
  await page.getByLabel("Clock design").selectOption({label:"Analog hands"});
  await page.getByRole("button",{name:"Apply clock",exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.serialTest.writes.find(x=>x.op===0x45&&x.payload.length===10)?.payload[2])).toBe(12);
});

test("new release is detected in an open tab and reloaded on user request",async({page})=>{
  await mockSerial(page);
  const old="a".repeat(40),next="b".repeat(40);
  let latest=old,loaded=false;
  await page.route("**/version.json?*",r=>r.fulfill({json:{revision:latest}}));
  await page.route("http://127.0.0.1:8000/?**",async route=>{
    const response=await route.fetch();const revision=new URL(route.request().url()).searchParams.get("v")===next?next:old;
    await route.fulfill({response,body:(await response.text()).replace('name="ditoo-build" content="development"','name="ditoo-build" content="'+revision+'"')});
  });
  await page.goto("/?v="+old+"#studio");
  await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Pixel editor"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Update available"})).toBeHidden();
  await page.getByRole("button",{name:"Pixel 1, 1",exact:true}).click();
  latest=next;
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  const update=page.getByRole("button",{name:"Update available"});
  await expect(update).toBeVisible();
  // Do not navigate on detection while the user is working.
  expect(page.url()).toContain("v="+old);
  await update.click();
  await expect(page).toHaveURL(new RegExp("v="+next+"#studio$"));
  await expect(page.getByRole("heading",{name:"Connect your Ditoo"})).toBeVisible();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("ditoo-draft")).frames[0].rgb.slice(0,3))).toEqual([223,82,61]);
});

test("slot overwrite requires an explicit valid number and identifies the exact slot",async({page})=>{
  await mockSerial(page);await connect(page);
  await page.locator("#nav").getByRole("link",{name:"Create"}).click();
  const slot=page.getByLabel("Stored channel");let dialogs=[];
  page.on("dialog",async d=>{dialogs.push(d.message());await d.dismiss();});
  await slot.fill("");
  await page.getByRole("button",{name:"Save to slot",exact:true}).click();
  await expect(page.locator("#notice")).toContainText("Choose a slot number");
  expect(dialogs).toEqual([]);
  await slot.fill("42");
  await page.getByRole("button",{name:"Save to slot",exact:true}).click();
  await expect.poll(()=>dialogs).toEqual(["Overwrite all artwork in device slot 42?"]);
  expect(await page.evaluate(()=>window.serialTest.writes.filter(x=>x.op===0x8c))).toEqual([]);
});
test("karaoke switches reflect wire order and verify all readback flags",async({page})=>{
  await mockSerial(page);await page.goto("/#karaoke");
  await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  await page.getByRole("button",{name:"Load karaoke settings"}).click();
  await expect(page.getByLabel("Original sound")).not.toBeChecked();
  await expect(page.getByLabel("Reduce background music")).toBeChecked();
  await expect(page.getByLabel("Streaming mode")).not.toBeChecked();
  await page.getByLabel("Original sound").check();
  await page.getByLabel("Reduce background music").uncheck();
  await page.getByRole("button",{name:"Apply voice settings"}).click();
  await expect.poll(()=>page.evaluate(()=>window.serialTest.writes.find(x=>x.op===0xbd&&x.payload[0]===0x1e&&x.payload[1]===1)?.payload.slice(0,6))).toEqual([0x1e,1,1,0,0,6]);
  await expect(page.locator("#notice")).toContainText("Speaker reported different voice settings");
  await expect(page.getByLabel("Original sound")).not.toBeChecked();
  await expect(page.getByLabel("Reduce background music")).toBeChecked();
});

test("native gallery preview imports and temporarily displays artwork on click",async({page})=>{
  const {createCipheriv}=await import("node:crypto");
  const raw=Buffer.alloc(768);raw[0]=210;raw[1]=34;raw[2]=56;
  const cipher=createCipheriv("aes-128-cbc","78hrey23y28ogs89","1234567890123456");cipher.setAutoPadding(false);
  const payload=Buffer.concat([Buffer.from([8]),cipher.update(raw),cipher.final()]);
  await mockSerial(page);
  await page.route("https://app.divoom-gz.com/**",r=>r.fulfill({json:{ReturnCode:0,FileList:[{GalleryId:12,FileName:"Native art",FileId:"group1/M00/native",FileSize:1}]}}));
  let downloads=0;
  await page.route("https://f.divoom-gz.com/group1/M00/native",r=>{downloads++;return r.fulfill({body:payload,contentType:"application/octet-stream",headers:{"access-control-allow-origin":"*"}});});
  await page.goto("/#gallery");await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  const choose=page.getByRole("button",{name:"Select Native art",exact:true});
  await expect(choose).toBeEnabled();
  expect(await choose.locator("canvas").evaluate(c=>Array.from(c.getContext("2d").getImageData(0,0,1,1).data))).toEqual([210,34,56,255]);
  await choose.click();await expect(page.getByRole("heading",{name:"Pixel editor"})).toBeVisible({timeout:10000});
  expect(downloads).toBe(1);
  expect(await page.evaluate(()=>window.serialTest.writes.some(x=>x.op===0x44))).toBe(true);
  expect(await page.evaluate(()=>window.serialTest.writes.some(x=>x.op===0x8c))).toBe(false);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("ditoo-draft")).frames[0].rgb.slice(0,3))).toEqual([210,34,56]);
});

test("gallery falls back to a bounded PNG and rejects oversized automatic previews",async({page})=>{
  await mockSerial(page);
  await page.route("https://app.divoom-gz.com/**",r=>r.fulfill({json:{ReturnCode:0,FileList:[
    {GalleryId:31,FileName:"Fallback art",FileId:"group1/M00/bad",GifUrl:"https://f.divoom-gz.com/group1/M00/fallback.png",FileSize:1},
    {GalleryId:32,FileName:"Oversized art",FileId:"group1/M00/large.png",FileSize:1}
  ]}}));
  const headers={"access-control-allow-origin":"*"};
  await page.route("https://f.divoom-gz.com/group1/M00/bad",r=>r.fulfill({status:404,headers}));
  await page.route("https://f.divoom-gz.com/group1/M00/fallback.png",async r=>{
    const png=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=c.height=16;const ctx=c.getContext("2d");ctx.fillStyle="#ff0000";ctx.fillRect(0,0,16,16);return c.toDataURL("image/png").split(",")[1];});
    return r.fulfill({body:Buffer.from(png,"base64"),contentType:"image/png",headers});
  });
  await page.route("https://f.divoom-gz.com/group1/M00/large.png",r=>r.fulfill({body:Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,16,0,0,0,16,0,8,2,0,0,0,0,0,0,0,0,0,0,0,73,69,78,68,0,0,0,0]),contentType:"image/png",headers}));
  await page.goto("/#gallery");await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  const good=page.getByRole("button",{name:"Select Fallback art",exact:true}),bad=page.getByRole("button",{name:"Select Oversized art",exact:true});
  await expect(good).toBeEnabled();await expect(bad).toContainText("Preview unavailable");await expect(bad).toBeDisabled();
  expect(await good.locator("canvas").evaluate(c=>Array.from(c.getContext("2d").getImageData(0,0,1,1).data))).toEqual([255,0,0,255]);
});

test("video tab keeps local full-file preview and plays only the selected clip",async({page})=>{
  await mockSerial(page);
  // Create a tiny local WebM fixture in Chromium, independent of YouTube.
  await page.goto("/");
  const data=await page.evaluate(async()=>{
    const c=document.createElement("canvas");c.width=c.height=32;
    const ctx=c.getContext("2d"),stream=c.captureStream(10),rec=new MediaRecorder(stream,{mimeType:"video/webm"}),chunks=[];
    rec.ondataavailable=e=>chunks.push(e.data);
    const done=new Promise(r=>rec.onstop=r);rec.start();
    const t=setInterval(()=>{ctx.fillStyle="#f00";ctx.fillRect(0,0,32,32);},100);
    await new Promise(r=>setTimeout(r,1200));rec.stop();await done;clearInterval(t);stream.getTracks().forEach(x=>x.stop());
    return Array.from(new Uint8Array(await new Blob(chunks,{type:"video/webm"}).arrayBuffer()));
  });
  await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  await page.locator("#nav").getByRole("link",{name:"Media"}).click();
  await page.getByRole("link",{name:"Video",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Video clips"})).toBeVisible();
  await expect(page.getByLabel("Matrix framing").locator("option")).toHaveCount(5);
  await page.getByLabel("Matrix framing").selectOption("fill");
  await expect(page.getByRole("button",{name:"Fetch full video"})).toBeDisabled();
  await page.getByLabel("I have permission to download and process this video").check();
  await expect(page.getByRole("button",{name:"Fetch full video"})).toBeEnabled();
  // Mock a finite duration for MediaRecorder WebM (which can omit duration metadata).
  await page.locator("video").evaluate(v=>{Object.defineProperty(v,"duration",{get:()=>1.2});});
  await page.getByLabel("Or open a local video").setInputFiles({name:"sample.webm",mimeType:"video/webm",buffer:Buffer.from(data)});
  await expect(page.getByRole("button",{name:"Preview clip",exact:true})).toBeEnabled();
  await page.getByLabel("End (seconds)").fill("0.5");
  await page.locator("video").evaluate(async v=>{await new Promise(resolve=>{v.addEventListener("seeked",resolve,{once:true});v.currentTime=0.9;});});
  await page.getByRole("button",{name:"Play clip on Ditoo"}).click();
  await expect.poll(()=>page.evaluate(()=>window.serialTest.writes.some(x=>x.op===0x44)),{timeout:10000}).toBe(true);
  await expect(page.getByRole("button",{name:"Stop",exact:true})).toBeDisabled({timeout:10000});
  expect(await page.evaluate(()=>window.serialTest.writes.some(x=>x.op===0x8c))).toBe(false);
  await expect(page.locator("video")).toHaveJSProperty("paused",true);
});

test("experimental downloader distribution is served from the same origin",async({page})=>{
  await page.goto("/");
  const result=await page.evaluate(async()=>{
    const module=await import("/src/vendor/yt-dlp-wasm/src/browser.mjs");
    const base=new URL("/src/vendor/yt-dlp-wasm/",location.href);
    const manifest=await (await fetch(new URL("runtime.json",base))).json();
    const [worker,runtime]=await Promise.all([
      fetch(new URL("src/worker.mjs",base),{method:"HEAD"}),
      fetch(new URL(manifest.snapshotURL??manifest.wheelURL,base),{method:"HEAD"})
    ]);
    return {entry:typeof module.createYtDlp,worker:worker.ok,runtime:runtime.ok};
  });
  expect(result).toEqual({entry:"function",worker:true,runtime:true});
});

test("Music and Video share an independently selected audio sink; missing sink blocks playback",async({page})=>{
  await mockSerial(page);
  await page.addInitScript(()=>{
    const md=new EventTarget();let available=true;
    md.enumerateDevices=async()=>available?[{kind:"audiooutput",deviceId:"ditoo-test",label:"DitooMic-Audio"}]:[];
    md.selectAudioOutput=async()=>({kind:"audiooutput",deviceId:"ditoo-test",label:"DitooMic-Audio"});
    Object.defineProperty(navigator,"mediaDevices",{value:md,configurable:true});
    Object.defineProperty(HTMLMediaElement.prototype,"setSinkId",{configurable:true,value:async function(id){
      if(id&&!available)throw new DOMException("Missing","NotFoundError");
      this.dataset.testSink=id;
    }});
    window.removeTestSink=()=>{available=false;md.dispatchEvent(new Event("devicechange"));};
  });
  await page.goto("/#video");await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
  const output=page.getByLabel("Audio output",{exact:true});
  await expect(output).toBeEnabled();
  await output.selectOption("ditoo-test");
  await expect(page.locator("video")).toHaveAttribute("data-test-sink","ditoo-test");
  await page.getByRole("link",{name:"Music",exact:true}).click();
  await expect(page.locator("audio")).toHaveAttribute("data-test-sink","ditoo-test");
  await expect(output).toHaveValue("ditoo-test");
  await page.evaluate(()=>window.removeTestSink());
  await expect(page.getByText("Selected audio output is unavailable.",{exact:false})).toBeVisible();
  await expect(page.locator("audio")).toHaveJSProperty("muted",true);
  await expect(page.locator("audio")).toHaveAttribute("data-test-sink","ditoo-test");
  await output.selectOption("");
  await expect(page.locator("audio")).toHaveAttribute("data-test-sink","");
  await expect(page.locator("audio")).toHaveJSProperty("muted",false);
});

test("matrix preview and transmitted RGB share crop geometry",async({page})=>{
 await page.goto("/");
 const pixels=await page.evaluate(async()=>{
   const {sampleVideo}=await import("/src/video-display.mjs");
   const source=document.createElement("canvas");source.width=32;source.height=16;
   Object.defineProperties(source,{videoWidth:{value:32},videoHeight:{value:16}});
   const ctx=source.getContext("2d");ctx.fillStyle="#f00";ctx.fillRect(0,0,16,16);ctx.fillStyle="#00f";ctx.fillRect(16,0,16,16);
   const canvas=document.createElement("canvas"),result={};
   for(const [name,framing] of Object.entries({fit:{mode:"fit"},left:{mode:"fill",x:0},right:{mode:"fill",x:1},stretch:{mode:"stretch"}})){
     const rgb=sampleVideo(source,canvas,framing),at=(x,y)=>Array.from(rgb.slice((y*16+x)*3,(y*16+x)*3+3));
     result[name]=[at(0,0),at(8,0),at(15,15)];
     const rendered=Array.from(canvas.getContext("2d").getImageData(0,0,1,1).data).slice(0,3);
     if(rendered.join()!==at(0,0).join())throw Error("Preview mismatch");
   }
   return result;
 });
 expect(pixels.fit).toEqual([[0,0,0],[0,0,0],[0,0,0]]);
 expect(pixels.left).toEqual([[255,0,0],[255,0,0],[255,0,0]]);
 expect(pixels.right).toEqual([[0,0,255],[0,0,255],[0,0,255]]);
 expect(pixels.stretch[0]).toEqual([255,0,0]);expect(pixels.stretch[2]).toEqual([0,0,255]);
});

test("audio output list prefers Ditoo and falls back when none are visible",async({page})=>{
 await mockSerial(page);
 await page.addInitScript(()=>{
  const md=new EventTarget();
  const pc={kind:"audiooutput",deviceId:"pc",label:"PC speakers"};
  const dit={kind:"audiooutput",deviceId:"ditoo",label:"DITOO Mic"};
  let list=[pc,dit];
  md.enumerateDevices=async()=>list;
  Object.defineProperty(navigator,"mediaDevices",{value:md,configurable:true});
  Object.defineProperty(HTMLMediaElement.prototype,"setSinkId",{configurable:true,value:async function(){}});
  window.hideDitoo=()=>{list=[pc];md.dispatchEvent(new Event("devicechange"));};
 });
 await page.goto("/#video");
 await page.getByRole("button",{name:"Choose speaker",exact:true}).click();
 const output=page.getByLabel("Audio output",{exact:true});
 await expect(output.locator("option")).toHaveText(["System default","DITOO Mic"]);
 await page.evaluate(()=>window.hideDitoo());
 await expect(output.locator("option")).toHaveText(["System default","PC speakers"]);
});
