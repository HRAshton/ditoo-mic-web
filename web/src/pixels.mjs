import {bytes,concat,le16,le32,read16,sleep,TimeoutError,ProtocolError} from "./protocol.mjs";
export function pixelFrame(rgb,duration=100,still=false){
  if(rgb.length!==768||!Number.isInteger(duration)||duration<1||duration>65535)throw Error("Expected 256 RGB pixels and valid duration");
  const palette=[],lookup=new Map(),indices=[];
  for(let i=0;i<768;i+=3){const color=Array.from(rgb.slice(i,i+3));const k=color.join(",");if(!lookup.has(k)){lookup.set(k,palette.length);palette.push(color);}indices.push(lookup.get(k));}
  const depth=Math.max(1,Math.ceil(Math.log2(palette.length)));
  const packed=new Uint8Array(32*depth);
  indices.forEach((index,n)=>{const bit=n*depth,j=bit>>3,shift=bit&7;packed[j]|=(index<<shift)&255;if(shift+depth>8)packed[j+1]|=index>>(8-shift);});
  const body=concat(bytes(...le16(still?0:duration),0,palette.length%256),bytes(...palette.flat()),packed);
  return concat(bytes(0xaa,...le16(body.length+3)),body);
}
export function encodeAnimation(frames,max=512000){
  if(!frames.length)throw Error("No frames");
  const data=frames.map(f=>pixelFrame(f.rgb,f.duration));if(data.reduce((n,b)=>n+b.length,0)>max)throw Error("Animation exceeds byte limit");
  return concat(...data);
}
export function displayPackets(frames){
  if(!frames.length||frames.length>255)throw Error("Maximum 255 frames for temporary display");
  if(frames.length===1)return [{opcode:0x44,payload:concat(bytes(0,10,10,4),pixelFrame(frames[0].rgb,frames[0].duration,true))}];
  const data=encodeAnimation(frames,51200);
  return Array.from({length:Math.ceil(data.length/200)},(_,i)=>({opcode:0x49,payload:concat(bytes(...le16(data.length),i),data.slice(i*200,(i+1)*200))}));
}
export function slotPackets(data,slot){
  if(!Number.isInteger(slot)||slot<0||slot>254||!data.length||data.length>512000)throw Error("Invalid slot or encoded size");
  const length=le32(data.length);
  return [bytes(0,...length,slot),...Array.from({length:Math.ceil(data.length/256)},(_,i)=>concat(bytes(1,...length,...le16(i)),data.slice(i*256,(i+1)*256))),bytes(2)];
}
export function show(session,frames){
  const packets=displayPackets(frames);
  return session.run(async s=>{await s.write(0x45,[5]);await sleep(1500);for(const p of packets){await s.write(p.opcode,p.payload);await sleep(30);}return "Sent; inspect the device display";});
}
export function saveSlot(session,frames,slot,confirmed){
  if(confirmed!==true)throw Error("Explicit overwrite confirmation required");
  const packets=slotPackets(encodeAnimation(frames),slot);
  return session.run(async s=>{
    await s.synchronize();s.transport.discard();await s.write(0x8c,packets[0]);
    const until=performance.now()+s.timeout;
    while(true){const r=await s.transport.receive(until),p=r.payload;if(r.opcode!==4||![0xb1,0x8c].includes(p[0]))continue;if(p[1]!==0x55)throw new ProtocolError("Slot initialization rejected");if(p[0]===0xb1||p[2]===0)break;}
    for(const p of packets.slice(1)){await s.write(0x8c,p);await sleep(20);}
    const end=performance.now()+3*s.timeout,retries=new Map();let total=0;
    while(performance.now()<end){
      let r;try{r=await s.transport.receive(Math.min(end,performance.now()+s.timeout));}
      catch(e){if(e instanceof TimeoutError)return {status:"transfer-sent",saved_verified:false,chunks:packets.length-2,retransmissions:total};throw e;}
      const p=r.payload;if(r.opcode!==4||p[0]!==0x8c)continue;
      if(p[1]!==0x55)throw new ProtocolError("Slot transfer rejected");
      if(p[2]!==1)continue;if(p.length<5)throw new ProtocolError("Truncated resend");
      const i=read16(p,3);retries.set(i,(retries.get(i)??0)+1);
      if(i>=packets.length-2||retries.get(i)>3||++total>64)throw new ProtocolError("Invalid resend or retry budget exceeded");
      await s.write(0x8c,packets[i+1]);
    }
    throw new TimeoutError("Slot completion unknown");
  });
}
