/** Binary framing and a single-owner asynchronous request session. */
export const bytes = (...values) => Uint8Array.from(values);
export const le16 = n => [n & 255, (n >>> 8) & 255];
export const le32 = n => [...le16(n), ...le16(n >>> 16)];
export const read16 = (b, i = 0) => b[i] | (b[i+1] << 8);
export const hex = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join(" ");
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export function concat(...arrays) {
  const out = new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));
  let i=0; for(const a of arrays){out.set(a,i);i+=a.length;} return out;
}
export class ProtocolError extends Error {}
export function frame(opcode, payload = []) {
  if (!Number.isInteger(opcode) || opcode<0 || opcode>255 || payload.length>65532 ||
      Array.from(payload).some(x=>!Number.isInteger(x)||x<0||x>255)) throw new RangeError("Invalid frame");
  const body=bytes(...le16(payload.length+3),opcode,...payload);
  const sum=body.reduce((n,x)=>(n+x)&65535,0);
  return concat(bytes(1),body,bytes(...le16(sum),2));
}
export class FrameReader {
  buffer=new Uint8Array();
  feed(chunk) {
    this.buffer=concat(this.buffer,chunk);
    const frames=[];
    while(this.buffer.length>=3) {
      const b=this.buffer,n=read16(b,1);
      if(b[0]!==1||n<3) throw new ProtocolError("Invalid frame header");
      if(b.length<n+4) break;
      const checksum=b.subarray(1,n+1).reduce((s,x)=>(s+x)&65535,0);
      if(b[n+3]!==2||read16(b,n+1)!==checksum) throw new ProtocolError("Invalid frame checksum or terminator");
      frames.push({opcode:b[3],payload:b.slice(4,n+1)});
      this.buffer=b.slice(n+4);
    }
    return frames;
  }
}
export class TimeoutError extends Error {}
/** Transport owns the stream reader. Session queues complete operations, not individual writes. */
export class Session {
  #tail=Promise.resolve(); #failed=false; #dirty=new Set(); #closed=false;
  constructor(transport, timeout=5000){this.transport=transport;this.timeout=timeout;}
  get failed(){return this.#failed;}
  run(operation) {
    const task=this.#tail.then(async()=>{
      if(this.#closed||this.#failed)throw new ProtocolError("Reconnect before continuing");
      try{return await operation(this);}catch(e){this.#failed=true;throw e;}
    });
    this.#tail=task.catch(()=>{});return task;
  }
  async close(){this.#closed=true;await this.transport.close();}
  async write(op,payload=[]) {await this.transport.write(frame(op,payload));this.#dirty.add(op);}
  async exchange(op,payload=[],minimum=1) {
    this.transport.discard();
    await this.transport.write(frame(op,payload));
    const until=performance.now()+this.timeout;
    while(true){
      const r=await this.transport.receive(until);
      if(r.opcode!==4||r.payload[0]!==op)continue;
      if(r.payload.length<2)throw new ProtocolError("Truncated ACK");
      let data=r.payload.slice(2);
      if(op===0xbd){if(data[0]!==payload[0])continue;data=data.slice(1);}
      if(r.payload[1]!==0x55)throw new ProtocolError("Device rejected command");
      if(data.length<minimum)throw new ProtocolError("Empty or short response");
      return data;
    }
  }
  async synchronize(){
    if(!this.#dirty.size)return;
    for(const [op,min] of [[0x46,7],[0x09,1],[0x0b,1]]) {
      if(!this.#dirty.has(op)){
        await this.exchange(op,[],min);this.#dirty.clear();return;
      }
    }
    throw new ProtocolError("No distinct read barrier; reconnect");
  }
  execute(command) {
    return this.run(async s=>{
      if(command.query){await s.synchronize();return s.exchange(command.opcode,command.payload,command.minimum??1);}
      await s.write(command.opcode,command.payload);return null;
    });
  }
}
