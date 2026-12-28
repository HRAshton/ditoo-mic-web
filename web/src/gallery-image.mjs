// Inspect compressed image containers before invoking a browser image decoder.
// Fail closed on unsupported/malformed structures. Limits apply to automatic
// remote artwork previews, not user-selected local files.
export const IMAGE_LIMITS=Object.freeze({dimension:512,pixels:8_000_000,frames:255});
const fail=()=>{throw Error("Malformed or unsupported artwork image");};
const tag=(b,i,n=4)=>String.fromCharCode(...b.subarray(i,i+n));
const le16=(b,i)=>b[i]|b[i+1]<<8;
const be16=(b,i)=>b[i]<<8|b[i+1];
const le24=(b,i)=>b[i]|b[i+1]<<8|b[i+2]<<16;
const le32=(b,i)=>new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(i,true);
const be32=(b,i)=>new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(i,false);
function dimensions(w,h,frames=1){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>IMAGE_LIMITS.dimension||h>IMAGE_LIMITS.dimension||
     !Number.isInteger(frames)||frames<1||frames>IMAGE_LIMITS.frames||w*h*frames>IMAGE_LIMITS.pixels)
    throw Error("Artwork exceeds automatic preview dimensions or decoded pixel budget");
  return {width:w,height:h,frames};
}
function gif(b){
  if(b.length<14||!["GIF87a","GIF89a"].includes(tag(b,0,6)))fail();
  const w=le16(b,6),h=le16(b,8);dimensions(w,h);
  let i=13,frames=0;if(b[10]&128)i+=3*(2**((b[10]&7)+1));
  function blocks(){while(i<b.length){const n=b[i++];if(!n)return;if(i+n>b.length)fail();i+=n;}fail();}
  while(i<b.length){
    const kind=b[i++];
    if(kind===0x3b){if(i!==b.length)fail();return dimensions(w,h,frames);}
    if(kind===0x21){if(i>=b.length)fail();i++;blocks();continue;}
    if(kind!==0x2c||i+9>b.length)fail();
    const x=le16(b,i),y=le16(b,i+2),fw=le16(b,i+4),fh=le16(b,i+6),flags=b[i+8];i+=9;
    dimensions(fw,fh);if(x+fw>w||y+fh>h)fail();dimensions(w,h,++frames);
    if(flags&128)i+=3*(2**((flags&7)+1));
    if(i>=b.length||b[i]<2||b[i]>8)fail();i++;blocks();
  }
  fail();
}
function png(b){
  if(b.length<45||tag(b,0,8)!=="\x89PNG\r\n\x1a\n")fail();
  let i=8,w=0,h=0,declared=0,frames=0,seenIDAT=false;
  while(i+12<=b.length){
    const n=be32(b,i),t=tag(b,i+4),p=i+8,end=p+n;if(end+4>b.length)fail();
    if(!w&&t!=="IHDR")fail();
    if(t==="IHDR"){
      if(i!==8||n!==13)fail();w=be32(b,p);h=be32(b,p+4);dimensions(w,h);
    }else if(t==="acTL"){
      if(n!==8||declared||seenIDAT)fail();declared=be32(b,p);dimensions(w,h,declared);
    }else if(t==="fcTL"){
      if(!declared||n!==26)fail();const fw=be32(b,p+4),fh=be32(b,p+8),x=be32(b,p+12),y=be32(b,p+16);
      dimensions(fw,fh);if(x+fw>w||y+fh>h||++frames>declared)fail();
    }else if(t==="fdAT"){
      if(!declared||!frames||n<4)fail();
    }else if(t==="IDAT"){seenIDAT=true;}
    else if(["iCCP","zTXt","iTXt"].includes(t)){
      // Compressed ancillary metadata can expand independently of image size.
      throw Error("Compressed PNG metadata is not supported in automatic previews");
    }else if(t==="IEND"){
      if(n||end+4!==b.length||!seenIDAT||declared!==frames)fail();
      return dimensions(w,h,declared||1);
    }
    i=end+4;
  }
  fail();
}
function jpeg(b){
  if(b.length<4||b[0]!==255||b[1]!==216)fail();
  let i=2,w=0,h=0,scan=false;
  while(i<b.length){
    if(scan){
      if(b[i++]!==255)continue;
      while(i<b.length&&b[i]===255)i++;
      if(i>=b.length)fail();
      if(b[i]===0||b[i]>=0xd0&&b[i]<=0xd7){i++;continue;}
      scan=false;i--;
    }
    if(b[i++]!==255)fail();while(i<b.length&&b[i]===255)i++;
    if(i>=b.length)fail();const t=b[i++];
    if(t===0xd9){if(!w||i!==b.length)fail();return dimensions(w,h);}
    if(t===0xd8||t===0||t===1||t>=0xd0&&t<=0xd7||i+2>b.length)fail();
    const n=be16(b,i);if(n<2||i+n>b.length)fail();
    if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(t)){
      if(w||n<8||![0xc0,0xc1,0xc2].includes(t))fail();
      h=be16(b,i+3);w=be16(b,i+5);dimensions(w,h);
    }
    if(t===0xda){if(!w)fail();scan=true;}i+=n;
  }
  fail();
}
function webp(b){
  if(b.length<20||tag(b,0)!=="RIFF"||tag(b,8)!=="WEBP"||le32(b,4)+8!==b.length)fail();
  let w=0,h=0,frames=0,extended=false,animated=false,seenAnim=false,still=false;
  function chunks(start,end,visit){
    let i=start;
    while(i+8<=end){const t=tag(b,i),n=le32(b,i+4),p=i+8,e=p+n,next=e+(n&1);
      if(next>end)fail();visit(t,p,n);i=next;}
    if(i!==end)fail();
  }
  function bitstream(t,p,n){
    if(t==="VP8 "){
      if(n<10||(b[p]&1)||b[p+3]!==0x9d||b[p+4]!==1||b[p+5]!==0x2a)fail();
      return dimensions(le16(b,p+6)&0x3fff,le16(b,p+8)&0x3fff);
    }
    if(t==="VP8L"){
      if(n<5||b[p]!==0x2f)fail();const x=le32(b,p+1);
      if(x>>>29)fail();return dimensions((x&0x3fff)+1,((x>>>14)&0x3fff)+1);
    }
    fail();
  }
  chunks(12,b.length,(t,p,n)=>{
    if(t==="VP8X"){
      if(extended||w||p!==20||n!==10)fail();extended=true;animated=Boolean(b[p]&2);
      w=le24(b,p+4)+1;h=le24(b,p+7)+1;dimensions(w,h);
    }else if(t==="ANIM"){
      if(!animated||seenAnim||n!==6)fail();seenAnim=true;
    }else if(t==="ANMF"){
      if(!animated||!seenAnim||n<16)fail();
      const x=2*le24(b,p),y=2*le24(b,p+3),fw=le24(b,p+6)+1,fh=le24(b,p+9)+1;
      dimensions(fw,fh);if(x+fw>w||y+fh>h)fail();dimensions(w,h,++frames);
      let found=false;
      chunks(p+16,p+n,(kind,start,size)=>{
        if(kind==="ALPH"){if(found)fail();return;}
        if(found)fail();const d=bitstream(kind,start,size);
        if(d.width!==fw||d.height!==fh)fail();found=true;
      });
      if(!found)fail();
    }else if(t==="VP8 "||t==="VP8L"){
      if(still||animated)fail();const d=bitstream(t,p,n);still=true;
      if(extended&&(d.width!==w||d.height!==h))fail();
      w=d.width;h=d.height;
    }
  });
  if(animated?!frames||still:!still||frames)fail();return dimensions(w,h,frames||1);
}
export function inspectGalleryImage(bytes,mime){
  if(!(bytes instanceof Uint8Array))fail();
  switch(mime){
    case "image/gif":return gif(bytes);
    case "image/png":return png(bytes);
    case "image/jpeg":return jpeg(bytes);
    case "image/webp":return webp(bytes);
    default:fail();
  }
}
