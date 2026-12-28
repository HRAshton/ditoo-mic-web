import test from "node:test";
import assert from "node:assert/strict";
import {checkRelease,releaseURL} from "../web/src/update.mjs";
const old="a".repeat(40),next="b".repeat(40),url="https://example.org/ditoo-mic-web/feat-web-app/?x=1#studio";
test("release checks bypass cached manifest and stay on the same branch",async()=>{
  let called=0;
  const actual=await checkRelease(old,url,async(request,options)=>{
    called++;
    assert.equal(request,"https://example.org/ditoo-mic-web/feat-web-app/version.json?_=123");
    assert.equal(options.cache,"no-store");
    return {ok:true,json:async()=>({revision:next})};
  },123);
  assert.equal(actual,next);assert.equal(called,1);
  assert.equal(releaseURL(url,next),"https://example.org/ditoo-mic-web/feat-web-app/?x=1&v="+next+"#studio");
});
test("invalid, unchanged, or unavailable releases do not trigger updates",async()=>{
  assert.equal(await checkRelease("development",url,()=>{throw Error("unexpected request")}),null);
  for(const revision of [old,"../bad",null])assert.equal(await checkRelease(old,url,async()=>({ok:true,json:async()=>({revision})})),null);
  assert.equal(await checkRelease(old,url,async()=>({ok:false})),null);
  assert.throws(()=>releaseURL(url,"../bad"));
});
