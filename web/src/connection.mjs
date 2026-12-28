import {Session} from "./protocol.mjs";
import {build} from "./commands.mjs";
export const SPP_UUID="00001101-0000-1000-8000-00805f9b34fb";
export function validateProbe(data){
  if(!(data instanceof Uint8Array)||data.length<7||data[6]>100)throw Error("The selected port did not return a valid Ditoo display status.");
  return {mode:data[0],brightness:data[6]};
}
export async function verifyDevice(transport,model,timeout=5000){
  const session=new Session(transport,timeout);
  try {
    const display=validateProbe(await session.execute(build("display-status",[],model)));
    return {session,display};
  }catch(e){await session.close();throw e;}
}
export function connectionMessage(error){
  if(error?.name==="NotFoundError")return "No speaker selected. Pair the speaker in your system Bluetooth settings and try again.";
  if(error?.name==="SecurityError")return "The browser blocked serial access. Open this page in desktop Chrome or Edge over HTTPS.";
  if(error?.name==="NetworkError"||error?.name==="InvalidStateError")return "Could not open the speaker. Close the Divoom app or other controllers and try again.";
  return "The selected device did not respond as expected. Select the speaker's Audio / serial connection, not the Light connection, and make sure it is switched on.";
}
export function workspaceAllowed({session,verified,connecting}){
  return Boolean(session&&verified&&!connecting&&!session.failed&&!session.transport?.error);
}
