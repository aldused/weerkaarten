// Shared thresholds and colours: the map and both legends describe the same bins.
export const visibilityLevels=[0,100,200,300,500,800,1000,1500,2000,3000,5000,10000,20000];
export const visibilityColors=['#40165c','#672788','#88439c','#a954a4','#c27380','#db9564','#eec57e','#f3dea0','#dfdfa7','#bbcfa8','#8cc3bb','#b7dce5','#e7f1f7'];
export const visibilityRanges=['<100 m','100–200 m','200–300 m','300–500 m','500–800 m','800 m–1 km','1–1,5 km','1,5–2 km','2–3 km','3–5 km','5–10 km','10–20 km','≥20 km'];
export const visibilityTicks=['<100 m','','200 m','','500 m','','1 km','','2 km','','5 km','','≥20 km'];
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
