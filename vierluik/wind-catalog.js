// Specialised wind products use the actual supplied raster and the same valid
// hours as the already published regional run. Never promote a stale HR run.
import {cloudTime,preferHighResolutionCloud} from './cloud-catalog.js?v=20261230-windkracht';
const models={
 ecmwf:{meta:"ecmwf_native_canvas_meta.json",stem:"ecmwf_native"},
 harmonie:{meta:'harmonie_canvas_meta.json',stem:'harmonie',hr:true},
 harmonie46:{meta:'harmonie46_canvas_meta.json',stem:'harmonie46',hr:true},
 icond2:{meta:'icond2_canvas_meta.json',stem:'icond2'},
 icond2ruc:{meta:'icond2ruc_canvas_meta.json',stem:'icond2ruc'}
};
export const hasWindRaster=key=>Object.hasOwn(models,key);
export function exactWindGrid(g){
 if(!g||![g.lat_min,g.lat_max,g.lon_min,g.lon_max].every(Number.isFinite)||g.lat_min>=g.lat_max||g.lon_min>=g.lon_max||
   !Number.isInteger(g.n_lat)||!Number.isInteger(g.n_lon)||g.n_lat<2||g.n_lon<2||g.n_lat*g.n_lon>400000)return null;
 return {lon0:g.lon_min,lat0:g.lat_max,dx:(g.lon_max-g.lon_min)/(g.n_lon-1),dy:-(g.lat_max-g.lat_min)/(g.n_lat-1),w:g.n_lon,h:g.n_lat,nativeWind:true};
}
export function regularWindFeed(feed){
 // ECMWF is delivered on the genuine 0.1-degree grid; its existing time steps,
 // maxima and interpolation semantics are retained intact.
 return {...feed,grid:{...feed.grid,nativeWind:false,windFallback:true}};
}
export async function windCatalog(key,mode,standard,signal,options={}){
 const config=models[key],gust=mode==='gust';
 if(!config||!['wind','gust'].includes(mode))return regularWindFeed(standard);
 const fetcher=options.fetcher||fetch,prefer=options.preferHR??preferHighResolutionCloud();
 const base=options.base||'https://harmonie-data.weerlab.nl/';
 const read=async()=>{const r=await fetcher(base+config.meta,{cache:'no-store',signal,headers:{Accept:'application/json'}});if(!r.ok)throw Error('Windindex niet beschikbaar');return r.json();};
 const meta=await read(),parent=Date.parse(meta.run_utc),sr=standard.runs[0];
 const eligible=key==='ecmwf'?sr.steps.filter(s=>s.lead>0):sr.steps;
 if(!Number.isFinite(parent)||parent!==Date.parse(sr.time)||!Array.isArray(meta.tijden)||meta.tijden.length<1||meta.tijden.length>400||
   (key==='icond2ruc'&&meta.model!=='ICON-D2-RUC'))throw Error('Windbron hoort niet bij actuele modelrun');
 const valid=meta.tijden.map(cloudTime),mapping=new Map(valid.map((t,i)=>[t,i]));
 if(mapping.size!==valid.length||valid.some((t,i)=>i&&t<=valid[i-1])||!eligible.length||eligible.some(s=>!mapping.has(Date.parse(s.valid))))throw Error('Windbron mist geldige uren');
 async function parameter(name,high=false,components=2){
  const suffix=high?'_hr':'',obj=meta.parameters?.[name+suffix];
  const expected=(key==='ecmwf'?'ecmwf-native/'+sr.id+'/':'')+config.stem+(high?'_native_':'_data_')+name+'.bin';
  if(!obj||obj.file!==expected||obj.components!==components||!exactWindGrid(obj.grid||meta.grid))return null;
  try{
   const r=await fetcher(base+obj.file,{method:'HEAD',cache:'no-store',signal});
   const etag=r.headers.get('ETag')?.replace(/^W\//,'');
   if(!r.ok||!etag)return null;
   return {file:obj.file,components,grid:obj.grid||meta.grid,etag,highResolution:high};
  }catch(error){if(signal?.aborted)throw error;return null;}
 }
 const kind=gust?'windstoten':'wind';
 let main=config.hr&&prefer?await parameter(kind,true):null;
 if(!main)main=await parameter(kind,false);
 if(!main)throw Error('Windraster niet beschikbaar');
 // Windstoten are a scalar magnitude, not a directional vector. Supply ordinary
 // wind for the arrows/hover; retain the bounded standard raster for arrows on
 // HR gust maps so a single viewer never needs two 67 MiB rasters in memory.
 const wind=gust?await parameter('wind',false):main;
 if(!wind)throw Error('Windrichting niet beschikbaar');
 const parameters=gust?{wind,windstoten:main}:{wind:main};
 // The isobars may be missing or arrive late: that never holds up the wind itself.
 const pressure=await parameter('druk',false,1),fields=Object.keys(parameters);
 if(pressure)parameters.druk={...pressure,optional:true};
 if(JSON.stringify(await read())!==JSON.stringify(meta))throw Error('Windbron wijzigt tijdens het ophalen');
 const target=exactWindGrid(main.grid),id=sr.id;
 target.windHighResolution=main.highResolution;
 const signature=JSON.stringify({id,mode,updated:meta.bijgewerkt,times:meta.tijden,parameters});
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature)))].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,16);
 const steps=eligible.map(s=>{
  const index=mapping.get(Date.parse(s.valid));
  return {lead:s.lead,valid:s.valid,gustPeriod:s.gustPeriod,nativeIndex:index,keys:gust?['ws','u','v','gust']:['ws','u','v'],asset:key+'-'+id+'-'+hash+index.toString(16).padStart(4,'0')+'.json'};
 });
 return {...standard,updated:'wind-'+hash,grid:target,runs:[{id,time:sr.time,enc:{},regional:true,steps,
  native:{key,version:hash,fields,isobars:!!pressure,wholeFile:key!=='ecmwf',windArrowsStandard:gust&&main.highResolution,meta:{grid:meta.grid,parameters,times:meta.tijden,source:meta.source,attribution:meta.attribution}}}]};
}
