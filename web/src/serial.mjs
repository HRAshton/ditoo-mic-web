import {FrameReader,TimeoutError} from "./protocol.mjs";
import {SPP_UUID} from "./connection.mjs";
/** The read pump is the only consumer of the native stream. Deadlines do not leave orphan read() calls. */
export class WebSerialTransport {
  constructor(port){this.port=port;this.queue=[];this.parser=new FrameReader();this.waiter=null;this.error=null;this.closing=false;}
  static supported(){return globalThis.isSecureContext&&"serial" in navigator;}
  static async connect(reuse=false,manualPort=false){
    if(!this.supported())throw Error("Use desktop Chrome/Edge on HTTPS or localhost");
    const ports=reuse?await navigator.serial.getPorts():[];
    const port=ports.length===1?ports[0]:await navigator.serial.requestPort(manualPort?{}:{filters:[{bluetoothServiceClassId:SPP_UUID}]});
    const t=new WebSerialTransport(port);
    try{await port.open({baudRate:115200});t.reader=port.readable.getReader();t.writer=port.writable.getWriter();t.pump=t.readLoop();return t;}
    catch(e){await t.close();throw e;}
  }
  wake(){this.waiter?.();}
  async readLoop(){
    try{while(!this.closing){const {value,done}=await this.reader.read();if(done)break;
      for(const packet of this.parser.feed(value)){if(this.queue.length>=512)throw Error("Receive queue overflow");this.queue.push(packet);}
      this.wake();
    }}catch(e){this.error=e;}
    finally{this.error??=Error("Serial connection closed");this.wake();this.reader.releaseLock();if(!this.closing)this.onLost?.();}
  }
  discard(){this.queue.length=0;}
  async write(data){
    if(this.error||this.closing)throw this.error??Error("Disconnected");
    await this.writer.write(data);
  }
  async receive(deadline){
    while(true){
      if(this.error)throw this.error;
      const remaining=deadline-performance.now();
      if(remaining<=0)throw new TimeoutError("No matching device reply");
      if(this.queue.length)return this.queue.shift();
      await new Promise(resolve=>{
        const timer=setTimeout(done,remaining);
        const self=this;function done(){clearTimeout(timer);self.waiter=null;resolve();}
        this.waiter=done;
      });
    }
  }
  async close(){
    if(this.closing)return;this.closing=true;this.error=Error("Disconnected");this.wake();
    try{await this.reader?.cancel();}catch{}
    try{await this.pump;}catch{}
    try{await this.writer?.abort();}catch{}
    try{this.writer?.releaseLock();}catch{}
    try{await this.port.close();}catch{}
  }
}
