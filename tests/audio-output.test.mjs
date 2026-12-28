import test from "node:test";
import assert from "node:assert/strict";
import {outputOptions,outputError} from "../web/src/audio-output.mjs";
test("audio outputs exclude input devices and duplicate default aliases",()=>{
 assert.deepEqual(outputOptions([
  {kind:"audioinput",deviceId:"mic",label:"Mic"},
  {kind:"audiooutput",deviceId:"default",label:"Default"},
  {kind:"audiooutput",deviceId:"ditoo",label:"DitooMic-Audio"},
  {kind:"audiooutput",deviceId:"ditoo",label:"Duplicate"}
 ]),[{id:"",label:"System default"},{id:"ditoo",label:"DitooMic-Audio"}]);
 assert.match(outputError({name:"NotFoundError"}),/unavailable/);
 assert.match(outputError({name:"NotAllowedError"}),/permission/);
});
