import {logScale} from './rain-scale.js?v=20261230-tvgetallen';
// Visibility colours, measured from the legend on woutervanbernebeek.nl
// (29 December 2026): dark purple in dense fog, green around 5 km, white when clear.
export const visibilityScale=logScale([50,100,200,500,1000,2000,5000,10000,20000],[
 [50,'#2b0b5b'],[100,'#5d1ea6'],[150,'#8b2fc0'],[200,'#b13594'],[300,'#b21d33'],[500,'#dc402d'],[800,'#ee7635'],
 [940,'#f4a844'],[1000,'#f5b949'],[1500,'#f2dc5c'],[2000,'#c4d65a'],[3000,'#7ec055'],[5000,'#5eb872'],
 [7000,'#85cc98'],[8800,'#a6d9cd'],[10000,'#b3dee0'],[16000,'#e7f0f9'],[20000,'#f2f7fc'],[30000,'#f2f4f5']],
 ['50 m','100 m','200 m','500 m','1 km','2 km','5 km','10 km','≥20 km']);
// A visibility of exactly 0 m in every cell is an empty source file, not dense fog.
export function noFalseFog(values){
 let known=false;
 for(const v of values)if(Number.isFinite(v)){if(v!==0)return values;known=true;}
 return known?new Float32Array(values.length).fill(NaN):values;
}
// Short number for the map grid: 450, 8,1k, 24k (metres).
export function shortMeters(meters){
 if(!Number.isFinite(meters)||meters<0)return '';
 const rounded=Math.round(meters/10)*10;
 if(rounded<1000)return String(rounded);
 const km=rounded/1000;
 return (km<9.95?km.toFixed(1).replace('.',','):String(Math.round(km)))+'k';
}
// Distances and heights span three orders of magnitude. Blending their
// logarithm keeps small fog patches visible next to 50 km cells.
const logs=new WeakMap();
export function logField(field){
 if(!field)return field;
 if(!logs.has(field))logs.set(field,Float32Array.from(field,v=>v>=0?Math.log(Math.max(10,v)):NaN));
 return logs.get(field);
}
// Find actual grid minima so narrow fog patches receive labels before clear areas.
export function visibilityMinima(values,grid,project,{width,height,font}){
  if(!values)return [];
  const buckets=new Map(),cellWidth=font*4.4,cellHeight=font*2.7;
  for(let j=0;j<grid.h;j++)for(let i=0;i<grid.w;i++){
    const value=values[j*grid.w+i];
    if(!Number.isFinite(value)||value<0||value>=1000)continue;
    const lon=grid.lon0+i*grid.dx,lat=grid.lat0+j*grid.dy,[x,y]=project(lon,lat);
    if(x<font*3||x>width-font*3||y<48||y>height-24)continue;
    const col=Math.floor(x/cellWidth),row=Math.floor(y/cellHeight),key=col+':'+row;
    const distance=(x-(col+.5)*cellWidth)**2+(y-(row+.5)*cellHeight)**2;
    const prior=buckets.get(key);
    if(!prior||value<prior.value||(value===prior.value&&distance<prior.distance))buckets.set(key,{lon,lat,value,distance});
  }
  return [...buckets.values()].sort((a,b)=>a.value-b.value||a.distance-b.distance);
}
// Dark fog colours carry white numbers, like the source map: 760 m is white, 910 m is dark.
export const lightNumber=meters=>Number.isFinite(meters)&&meters<850;
