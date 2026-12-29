// Independent source grids: retain categorical precipitation data, and never
// substitute zero for missing data or extrapolate beyond a source raster.
import {fillRain,precipitationColors} from './precipitation-type.js?v=20261229-basis';
export const significantLevels=[.05,.1,.2,.3,.5,.75,1,1.5,2,3,5,8,12,20,40];
export const significantTicks=significantLevels.map((v,i)=>i===14?'≥40':[0,2,4,6,8,10,12].includes(i)?String(v).replace('.',','):'');
export const significantCloudColors=['#fafaf8','#eceeee','#d9dcdf','#c5cacf','#b0b7be'];
const rgb=s=>s.match(/[a-f0-9]{2}/g).map(v=>parseInt(v,16));
const cloud=significantCloudColors.map(rgb);
export const cloudLut=Array.from({length:101},(_,i)=>{
 const j=Math.min(3,Math.floor(i/25)),f=(i-j*25)/25;
 return cloud[j].map((v,k)=>Math.round(v+(cloud[j+1][k]-v)*f));
});
export const significantShades=precipitationColors.map((c,type)=>c&&significantLevels.map((_,i)=>{
 // Remain in the model-type hue, with greater contrast at light drizzle and
 // progressively darker saturated tones for stronger precipitation.
 if(type===8)c=precipitationColors[1];
 const q=i/(significantLevels.length-1),light=.64*(1-q)**1.4,dark=.72+.28*(1-q);
 return c.map(v=>Math.round((v*dark)*(1-light)+255*light));
}));
export const significantBand=v=>Math.max(0,significantLevels.findLastIndex(t=>v>=t));
// Accumulated rain belongs to the interval ending at the right-hand source
// step; keep the precipitation code and hourly average of that same interval.
export const significantPeriodStep=(step,model)=>model==='ecmwf'&&step.interpolation?step.interpolation.right:step;
const sameGrid=(a,b)=>a&&b&&['w','h','lon0','lat0','dx','dy'].every(k=>Math.abs(a[k]-b[k])<1e-8);
const coord=(g,lon,lat)=>[(lon-g.lon0)/g.dx,(lat-g.lat0)/g.dy];
function value(a,g,lon,lat,nearest=false){
 if(!a||!g)return NaN;
 let [x,y]=coord(g,lon,lat);
 if(x< -1e-7||y< -1e-7||x>g.w-1+1e-7||y>g.h-1+1e-7)return NaN;
 x=Math.max(0,Math.min(g.w-1,x));y=Math.max(0,Math.min(g.h-1,y));
 const n=a[Math.round(y)*g.w+Math.round(x)];
 if(nearest)return n;
 const l=Math.floor(x),r=Math.min(l+1,g.w-1),t=Math.floor(y),b=Math.min(t+1,g.h-1);
 const v=[a[t*g.w+l],a[t*g.w+r],a[b*g.w+l],a[b*g.w+r]];
 if(!v.every(Number.isFinite))return n;
 return (v[0]*(1-x+l)+v[1]*(x-l))*(1-y+t)+(v[2]*(1-x+l)+v[3]*(x-l))*(y-t);
}
function remap(a,g,target,nearest=false){
 if(!a)return null;if(sameGrid(g,target))return a;
 const out=new Float32Array(target.w*target.h);
 for(let y=0;y<target.h;y++)for(let x=0;x<target.w;x++)out[y*target.w+x]=value(a,g,target.lon0+x*target.dx,target.lat0+y*target.dy,nearest);
 return out;
}
export function combineSignificant(base,grid,rain,cloud){
 const target=rain?.grid||cloud?.grid||grid,n=target.w*target.h,out={...base,significantGrid:target};
 for(const k of ['t2m','td2m','u','v','ws','gust','vis','msl','tcc'])if(base[k])out[k]=remap(base[k],grid,target);
 const standardRate=remap(base.rate,grid,target,true),standardKind=remap(base.precipKind,grid,target,true),modelKind=remap(base.phase,grid,target,true);
 const rr=rain&&remap(rain.fields.rate,rain.grid,target,true);
 let cc=cloud&&remap(cloud.fields.tcc,cloud.grid,target);
 // The regional layered-cloud estimate is only an alternative when the actual
 // total cloud field is missing. In the actual total's domain do not replace it.
 const total=cloud?.total===true;
 if(cc){
  const old=out.tcc,estimated=new Uint8Array(n);
  out.tcc=Float32Array.from(cc,(c,i)=>{
    if(total&&Number.isFinite(c))return c;
    if(Number.isFinite(old?.[i]))return old[i];
    if(Number.isFinite(c))estimated[i]=1;
    return c;
  });
  out.cloudEstimateMask=estimated;out.cloudEstimate=estimated.some(Boolean);out.cloudNativeTotal=total;
 }
 out.rate=new Float32Array(n);out.precipKind=new Uint8Array(n);out.strength=new Uint8Array(n);
 out.precipKindSource=new Uint8Array(n);
 const originalRain=['rain','snow','fzra','ipel'].filter(k=>base[k]).map(k=>remap(base[k],grid,target,true));
 for(let i=0;i<n;i++){
  const r=rr?rr[i]:originalRain.some(a=>Number.isFinite(a[i]))?standardRate?.[i]:NaN;
  out.rate[i]=Number.isFinite(r)&&r>=0?r:NaN;
  if(out.rate[i]<.05||!Number.isFinite(out.rate[i]))continue;
  const usable=p=>Number.isInteger(p)&&p>=1&&p<=9&&p!==8&&p!==7;
  // The amount covers a whole period: keep the model type where the moment itself is dry.
  const phase=usable(modelKind?.[i])?modelKind[i]:standardRate?.[i]>=.045?standardKind?.[i]:0;
  const known=usable(phase);
  out.precipKind[i]=known?phase:fillRain(8,out.t2m?.[i],out.td2m?.[i]);
  out.precipKindSource[i]=known?1:out.precipKind[i]===8?0:2;
  out.strength[i]=significantBand(out.rate[i]);
 }
 out.rain=out.rate;out.ptypeMap=out.precipKind;
 out.significantRain=!!rain;if(rain?.fields.rainGaps)out.rainGaps=true;out.rainSourceHours=rain?.fields.rainSourceHours||base.rainSourceHours;
 return out;
}
