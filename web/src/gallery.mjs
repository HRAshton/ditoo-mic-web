const api="https://appin.divoom-gz.com/";
const files="https://fin.divoom-gz.com/";
export const galleryURL="https://divoom.com/pages/divoom-gallery";
export const PAGE_SIZE=20;
export function httpsURL(value){
  if(typeof value!=="string"||!value.trim())return null;
  try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
function assetURL(value){
  const absolute=httpsURL(value);if(absolute)return absolute;
  if(typeof value!=="string"||!/^group\d+\/[A-Za-z0-9_./-]+$/.test(value)||value.split("/").includes(".."))return null;
  return new URL(value,files).href;
}
export class GalleryError extends Error {
  constructor(code,message){super(message);this.name="GalleryError";this.code=code;}
}
export function normalizeGallery(result){
  if(!result||Number(result.ReturnCode)!==0)throw new GalleryError(result?.ReturnCode??"invalid",String(result?.ReturnMessage||"Gallery request failed"));
  if(!Array.isArray(result.FileList))throw new GalleryError("invalid","Gallery returned no artwork list");
  return result.FileList.slice(0,PAGE_SIZE).filter(v=>v&&typeof v==="object"&&!Number(v.PrivateFlag)&&!Number(v.HideFlag)&&!Number(v.IsDel)).map(v=>{
    const id=Number(v.GalleryId??v.ID??v.Id);
    const source=Number.isSafeInteger(id)&&id>0?galleryURL+"?gallery_view=artwork&id="+id:galleryURL;
    const asset=assetURL(v.FileId);
    const images=[v.GifUrl,v.PicUrl,v.ImgUrl,v.FileUrl,asset].map(assetURL);
    const image=images.find(u=>u&&/\.(gif|png|webp|jpe?g|apng)(?:[?#]|$)/i.test(u))??null;
    const size=({1:16,2:32,4:64,8:25,16:128,32:256})[Number(v.FileSize)]??0;
    return {id:Number.isSafeInteger(id)&&id>0?id:null,title:String(v.FileName??v.Title??v.Name??"Untitled"),
      artist:String(v.userName??v.UserName??v.NickName??""),source,image,
      width:Number(v.Width??size),height:Number(v.Height??size)};
  });
}
/** Anonymous, read-only requests; no account tokens or device identity are used. */
async function request(command,extra,page,fetcher,signal){
  if(!Number.isInteger(page)||page<1||page>500)throw Error("Invalid page");
  const start=(page-1)*PAGE_SIZE+1;
  const body={Command:command,UserId:0,Token:0,DeviceId:0,StartNum:start,EndNum:start+PAGE_SIZE-1,
    Classify:0,FileSize:1,FileType:5,FileSort:1,RefreshIndex:0,Version:19,...extra};
  const timeout=AbortSignal.timeout(12000);
  const res=await fetcher(new URL(command,api).href,{method:"POST",credentials:"omit",
    headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
    signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(!res.ok)throw new GalleryError(res.status,"Gallery HTTP "+res.status);
  return normalizeGallery(await res.json());
}
export async function searchGallery(query,page=1,fetcher=fetch,signal){
  query=query.trim();if(!query||query.length>100)throw Error("Enter a search of 1–100 characters");
  // The app submits the original keyword and an English translation. We have
  // no translation service; pass the original in both fields.
  return request("SearchGalleryV3",{Keywords:query,KeywordsEn:query},page,fetcher,signal);
}
export function browseGallery(category="recommended",page=1,fetcher=fetch,signal){
  const classify={recommended:18,new:0,cartoons:3,emoji:4,nature:6,patterns:8};
  if(!Object.hasOwn(classify,category))throw Error("Unknown gallery category");
  return request("GetCategoryFileListV2",{Classify:classify[category]},page,fetcher,signal);
}
