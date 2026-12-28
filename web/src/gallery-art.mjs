import {decodeNative} from "./gallery-native.mjs";
import {importImage} from "./studio.mjs";
import {inspectGalleryImage} from "./gallery-image.mjs";
const maxBytes=2_000_000;
function mimeOf(bytes){
  if(bytes[0]===0x47&&bytes[1]===0x49&&bytes[2]===0x46)return "image/gif";
  if(bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47)return "image/png";
  if(bytes[0]===0xff&&bytes[1]===0xd8)return "image/jpeg";
  if(bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46&&String.fromCharCode(...bytes.slice(8,12))==="WEBP")return "image/webp";
  return null;
}
async function boundedBytes(response){
  const size=Number(response.headers.get("content-length"));
  if(size>maxBytes){await response.body?.cancel();throw Error("Artwork too large");}
  if(!response.body)throw Error("No artwork data");
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>maxBytes){await reader.cancel();throw Error("Artwork too large");}chunks.push(value);}
  }finally{reader.releaseLock();}
  const result=new Uint8Array(total);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}return result;
}
async function fetchSource(url,signal,fetcher){
  signal?.throwIfAborted();
  const timeout=AbortSignal.timeout(15000);
  const response=await fetcher(url,{credentials:"omit",signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(!response.ok){await response.body?.cancel();throw Error("Artwork download failed");}
  const bytes=await boundedBytes(response),mime=mimeOf(bytes);
  signal?.throwIfAborted();
  if(mime){
    const info=inspectGalleryImage(bytes,mime);
    return importImage(new Blob([bytes],{type:mime}),{signal,expected:info});
  }
  const frames=await decodeNative(bytes);signal?.throwIfAborted();return frames;
}

export async function fetchArtwork(item,signal,fetcher=fetch){
  const urls=[...new Set([item.asset,item.image].filter(Boolean))];
  if(!urls.length)throw Error("No downloadable artwork");
  let last;
  for(const url of urls){
    signal?.throwIfAborted();
    try{return await fetchSource(url,signal,fetcher);}
    catch(e){signal?.throwIfAborted();last=e;}
  }
  throw last;
}
