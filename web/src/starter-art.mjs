/** Original local artwork: available independently of the external gallery. */
const colors={".":[0,0,0],r:[235,72,67],p:[255,161,170],w:[255,231,177],y:[250,204,75],g:[76,178,106],b:[73,148,222],n:[22,36,73],s:[180,198,240],o:[255,137,60]};
function artwork(title,draw){const rgb=new Uint8Array(768);for(let y=0;y<16;y++)for(let x=0;x<16;x++)rgb.set(colors[draw(x,y)]??colors["."],(y*16+x)*3);return {title,frames:[{rgb,duration:100}]};}
const heart=[".rr..rr.","rrrrrrrr","rrrrrrrr","rrrrrrrr",".rrrrrr.","..rrrr..","...rr...","........"];
export const starterArt=[
  artwork("Heart",(x,y)=>{const c=heart[Math.floor(y/2)][Math.floor(x/2)];return c==="r"&&x===3&&y<5?"p":c;}),
  artwork("Sunset",(x,y)=>{if(y>=11)return (x+y)%5===0?"o":"n";if((x-7.5)**2+(y-8)**2<23)return y>8?"o":"y";return y<4?"n":"r";}),
  artwork("Night sky",(x,y)=>{if((x-10)**2+(y-5)**2<14&&(x-12)**2+(y-3)**2>10)return "w";return [[2,2],[5,7],[12,12],[2,13],[7,1],[15,8]].some(([a,b])=>a===x&&b===y)?"s":"n";}),
  artwork("Little flower",(x,y)=>{const r=(x-7)**2+(y-6)**2;if(r<5)return "y";if(r<21&&((x+y)%2||r<12))return "p";if((x===7&&y>6&&y<15)||(y===12&&x>=4&&x<=10))return "g";return ".";})
];
export function copyStarter(item){return item.frames.map(f=>({rgb:f.rgb.slice(),duration:f.duration}));}
