/** Public Divoom 16x16 artwork container decoder (formats 8, 9).
 * Format reference: https://github.com/fabkury/servoom/blob/main/FILE_FORMATS.md
 * The fixed codec parameters are public format constants, not account credentials.
 */
const encoder=new TextEncoder();
const keyBytes=encoder.encode("78hrey23y28ogs89"),iv=encoder.encode("1234567890123456");
const frameSize=16*16*3;
export async function decodeNative(bytes,subtle=globalThis.crypto?.subtle){
  if(!(bytes instanceof Uint8Array)||!subtle)throw Error("Native artwork requires a secure browser context");
  const format=bytes[0],offset=format===8?1:format===9?4:0;
  if(!offset)throw Error("Unsupported artwork format");
  const length=bytes.length-offset;
  if(length<frameSize||length%frameSize||length/frameSize>255||format===8&&length!==frameSize)throw Error("Invalid artwork length");
  const duration=format===8?100:Math.max(1,(bytes[2]<<8)|bytes[3]);
  const encrypted=bytes.subarray(offset);
  const key=await subtle.importKey("raw",keyBytes,"AES-CBC",false,["encrypt","decrypt"]);
  // WebCrypto always removes PKCS#7 padding; these RGB containers are unpadded.
  // Append one valid ciphertext padding block, chained to the final source block.
  const padding=await subtle.encrypt({name:"AES-CBC",iv:encrypted.slice(-16)},key,new Uint8Array());
  const joined=new Uint8Array(length+16);joined.set(encrypted);joined.set(new Uint8Array(padding),length);
  const raw=new Uint8Array(await subtle.decrypt({name:"AES-CBC",iv},key,joined));
  if(raw.length!==length)throw Error("Invalid decoded artwork");
  return Array.from({length:length/frameSize},(_,i)=>({rgb:raw.slice(i*frameSize,(i+1)*frameSize),duration}));
}
