// Pressure and height lines. One pass over a lightly smoothed field; the smoothing only
// takes out ripples of a few kilometres that a line per hectopascal would otherwise show.
function smooth(a,w,h){
 const pass=(src,step,count,stride,lines)=>{
  const out=new Float32Array(src);
  for(let l=0;l<lines;l++)for(let i=1;i<count-1;i++){
   const k=l*stride+i*step,v=(src[k-step]+2*src[k]+src[k+step])/4;
   if(Number.isFinite(v))out[k]=v;
  }
  return out;
 };
 return pass(pass(a,1,w,w,h),w,h,1,w);
}
export function isolines(field,w,h,step){
 const skip=Math.max(1,Math.round(w/190));
 let a=field;for(let n=0;n<2*skip;n++)a=smooth(a,w,h);
 const lines=new Map();
 for(let y=0;y+skip<h;y+=skip)for(let x=0;x+skip<w;x+=skip){
  const v=[a[y*w+x],a[y*w+x+skip],a[(y+skip)*w+x+skip],a[(y+skip)*w+x]];
  const low=Math.min(...v),high=Math.max(...v);
  if(!Number.isFinite(low+high))continue;
  for(let n=Math.ceil(low/step);n<=Math.floor(high/step);n++){
   const level=n*step,hits=[];
   for(let k=0;k<4;k++){
    const p=v[k],q=v[(k+1)%4];
    if((p<level)===(q<level))continue;
    const f=(level-p)/(q-p)*skip;
    hits.push(k===0?[x+f,y]:k===1?[x+skip,y+f]:k===2?[x+skip-f,y+skip]:[x,y+skip-f]);
   }
   if(hits.length===4&&((v[0]+v[1]+v[2]+v[3])/4<level)===(v[0]<level))hits.push(hits.shift());
   if(hits.length<2)continue;
   if(!lines.has(level))lines.set(level,[]);
   for(let k=0;k+1<hits.length;k+=2)lines.get(level).push([...hits[k],...hits[k+1]]);
  }
 }
 return lines;
}
// One number per line, spread over the map and never close to another one.
export function lineLabels(lines,inside,distance=46){
 const placed=[];
 for(const [level,points] of [...lines].sort((a,b)=>a[0]-b[0])){
  let best=null,score=-Infinity;
  for(const [x,y] of points){
   if(!inside(x,y))continue;
   let near=160;for(const p of placed)near=Math.min(near,Math.hypot(p.x-x,p.y-y));
   if(near>=distance&&near>score){score=near;best={x,y,level};}
  }
  if(best)placed.push(best);
 }
 return placed;
}
