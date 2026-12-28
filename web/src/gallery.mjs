const endpoint="https://app.divoom-gz.com/Device_Info/Channel/SearchGalleryV3";
export const galleryURL="https://divoom.com/pages/divoom-gallery";
export function httpsURL(value){try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export function normalizeGallery(result) {
  if(!result||result.ReturnCode!==0||!Array.isArray(result.FileList))throw Error("Gallery returned an unsupported response");
  return result.FileList.slice(0,20).map(v=>{
    const id=Number(v.GalleryId??v.ID??v.Id);
    const source=Number.isSafeInteger(id)&&id>0?galleryURL+"?gallery_view=artwork&id="+id:galleryURL;
    return {title:String(v.FileName??v.Title??v.Name??"Untitled"),artist:String(v.UserName??v.NickName??""),source,
      image:httpsURL(v.GifUrl??v.PicUrl??v.ImgUrl??v.FileUrl??v.FileId),width:Number(v.Width??0),height:Number(v.Height??0)};
  });
}
/** Optional, unofficial public read-only endpoint. No authentication secrets or proxy. */
export async function searchGallery(query,page=1,fetcher=fetch){
  query=query.trim();if(!query||query.length>100||!Number.isInteger(page)||page<1||page>500)throw Error("Enter a search of 1–100 characters");
  const start=(page-1)*20+1;
  const res=await fetcher(endpoint,{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({StartNum:start,EndNum:start+19,SearchKey:query,FileSize:127,FileType:5,FileSort:0,RefreshIndex:0,Version:19}),
    signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error("Gallery HTTP "+res.status);return normalizeGallery(await res.json());
}
