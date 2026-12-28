import test from "node:test";
import assert from "node:assert/strict";
import {validateProbe,verifyDevice,workspaceAllowed,connectionMessage} from "../web/src/connection.mjs";
import {clockArgs,lightArgs,alarmArgs,powerArgs,dayMask,timeParts,VOICES} from "../web/src/controls.mjs";
import {build} from "../web/src/commands.mjs";
test("workspace requires a verified healthy session",()=>{
 const session={failed:false,transport:{}};
 assert.equal(workspaceAllowed({session,verified:false}),false);
 assert.equal(workspaceAllowed({session,verified:true,connecting:true}),false);
 assert.equal(workspaceAllowed({session,verified:true}),true);
 session.failed=true;assert.equal(workspaceAllowed({session,verified:true}),false);
 session.failed=false;session.transport.error=Error("closed");assert.equal(workspaceAllowed({session,verified:true}),false);
 assert.equal(workspaceAllowed({session:null,verified:true}),false);
});
test("probe rejects malformed reply and closes wrong port",async()=>{
 assert.throws(()=>validateProbe(Uint8Array.of(0,1)));
 assert.throws(()=>validateProbe(Uint8Array.of(0,0,0,0,0,0,255)));
 let closed=0;const fake={discard(){},async write(){},async receive(){return {opcode:4,payload:Uint8Array.of(0x46,85,0,0,0,0,0,0,255)};},async close(){closed++;}};
 await assert.rejects(verifyDevice(fake,"DitooMic"));assert.equal(closed,1);
 fake.receive=async()=>({opcode:4,payload:Uint8Array.of(0x46,85,5,0,0,0,0,0,40)});
 const v=await verifyDevice(fake,"DitooMic");assert.deepEqual(v.display,{mode:5,brightness:40});
 assert.match(connectionMessage({name:"NotFoundError"}),/No speaker selected/);
});
test("full record editing preserves unexposed fields",()=>{
 const c={face:2,red:1,green:2,blue:3,variant:9,flag:1,humidity:0,weather:1,number:1};
 assert.deepEqual(clockArgs(c,{red:99}),[2,99,2,3,9,1,0,1,1]);
 assert.deepEqual(build("clock-set",clockArgs(c,{red:99})).payload,[0,9,2,1,0,1,1,99,2,3]);
 const l={red:1,green:2,blue:3,brightness:50,effect:3,enabled:1};
 assert.deepEqual(lightArgs(l,{brightness:30}),[1,2,3,30,3,1]);
 const a={index:3,enabled:1,hour:7,minute:0,week_mask:62,mode:8,trigger_mode:2,frequency_tenths:981,volume:20};
 assert.deepEqual(alarmArgs(a,{hour:8}),[3,1,8,0,62,8,2,981,20]);
 assert.deepEqual(powerArgs({index:1,enabled:1,mode:3,hour:8,minute:5,week_mask:127,red:2,green:3,blue:4},{minute:10}),[1,1,3,8,10,127,2,3,4]);
 assert.throws(()=>clockArgs(null));assert.equal(dayMask([false,true,true,true,true,true,false]),62);assert.deepEqual(timeParts("07:30"),[7,30]);assert.equal(VOICES[7],"Robot");
});
