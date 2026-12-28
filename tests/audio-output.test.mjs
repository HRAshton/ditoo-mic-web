import test from "node:test";
import assert from "node:assert/strict";
import {outputOptions,visibleOutputs,outputError} from "../web/src/audio-output.mjs";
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

test("Ditoo filter is case insensitive and falls back without matching outputs",()=>{
 const options=outputOptions([
  {kind:"audiooutput",deviceId:"pc",label:"Speakers"},
  {kind:"audiooutput",deviceId:"a",label:"Headphones (DITOO Mic)"},
  {kind:"audiooutput",deviceId:"b",label:"ditooMic-Audio"},
  {kind:"audiooutput",deviceId:"hdmi",label:"Monitor"}
 ]);
 assert.deepEqual(visibleOutputs(options).map(o=>o.id),["","a","b"]);
 assert.deepEqual(visibleOutputs(options,"pc").map(o=>o.id),["","pc","a","b"]);
 const others=options.filter(o=>!["a","b"].includes(o.id));
 assert.deepEqual(visibleOutputs(others),others);
});
