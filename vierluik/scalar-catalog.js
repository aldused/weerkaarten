
import {cloudTime,preferHighResolutionCloud} from './cloud-catalog.js?v=20261230-windkracht';
const sources={harmonie:'harmonie',harmonie46:'harmonie46',icond2:'icond2',icond2ruc:'icond2ruc',ecmwf:'ecmwf_native'};
export const scalarFields={t2m:['temp'],td2m:['dauwpunt'],rh:['temp','dauwpunt'],cape:['cape'],windchill:['temp','wind'],vis:['zicht'],t850:['temperature_850hPa'],sdep:['snow_depth'],sun:['zon'],sunTotal:['zon']};
export const isScalarMode=mode=>Object.hasOwn(scalarFields,mode);
export function scalarGrid(g){
 if(!g||![g.lat_min,g.lat_max,g.lon_min,g.lon_max].every(Number.isFinite)||g.lat_min>=g.lat_max||g.lon_min>=g.lon_max||
 !Number.isInteger(g.n_lat)||!Number.isInteger(g.n_lon)||g.n_lat<2||g.n_lon<2||g.n_lat*g.n_lon>400000)return null;
 return {lon0:g.lon_min,lat0:g.lat_max,dx:(g.lon_max-g.lon_min)/(g.n_lon-1),dy:-(g.lat_max-g.lat_min)/(g.n_lat-1),w:g.n_lon,h:g.n_lat,nativeScalar:true};
}
export function regularScalarFeed(feed){return {...feed,grid:{...feed.grid,scalarFallback:true}};}
const fieldsFor={t2m:['t2m'],td2m:['td2m'],rh:['t2m','td2m','rh'],cape:['cape'],windchill:['t2m','ws','windchill'],vis:['vis'],t850:['t850'],sdep:['sdep'],sun:['sun'],sunTotal:['sun']};
export async function scalarCatalog(key,mode,standard,signal,options={}){
 const stem=sources[key],required=scalarFields[mode],hrModel=key==='harmonie'||key==='harmonie46';
 if(!stem||!required)return regularScalarFeed(standard);
 const fetcher=options.fetcher||fetch,base=options.base||'https://harmonie-data.weerlab.nl/',prefer=options.preferHR??preferHighResolutionCloud();
 const read=async()=>{const r=await fetcher(base+stem+'_canvas_meta.json',{cache:'no-store',signal,headers:{Accept:'application/json'}});if(!r.ok)throw Error('Detailindex niet beschikbaar');return r.json();};
 const meta=await read(),sr=standard.runs[0],id=sr.id;
 if(Date.parse(meta.run_utc)!==Date.parse(sr.time)||!Array.isArray(meta.tijden)||!meta.tijden.length||meta.tijden.length>400||
 (key==='icond2ruc'&&meta.model!=='ICON-D2-RUC'))throw Error('Detailveld hoort niet bij actuele modelrun');
 const valid=meta.tijden.map(cloudTime),mapping=new Map(valid.map((t,i)=>[t,i])),
 // The detailed ECMWF source ends at +240 h. Layers with a standard map need every
 // hour and use that map instead; CAPE has none, so it simply ends earlier.
 eligible=key==='ecmwf'?sr.steps.filter(s=>s.lead>0&&(mode!=='cape'||Date.parse(s.valid)<=valid.at(-1))):sr.steps;
 if(mapping.size!==valid.length||valid.some((t,i)=>i&&t<=valid[i-1])||!eligible.length||eligible.some(s=>!mapping.has(Date.parse(s.valid))))throw Error('Detailveld mist geldige uren');
 async function parameter(name,high=false){
  const obj=meta.parameters?.[name+(high?'_hr':'')],g=obj?.grid||meta.grid;
  const expected=(key==='ecmwf'?'ecmwf-native/'+id+'/':'')+stem+(high?'_native_':'_data_')+name+'.bin';
  if(!obj||obj.file!==expected||obj.components!==(name==='wind'?2:1)||!scalarGrid(g))return null;
  try{const r=await fetcher(base+obj.file,{method:'HEAD',cache:'no-store',signal}),etag=r.headers.get('ETag')?.replace(/^W\//,'');
   if(!r.ok||!etag)return null;
   return {file:obj.file,components:obj.components,grid:g,etag,scale:obj.scale,power:obj.power,highResolution:high};
  }catch(error){if(signal?.aborted)throw error;return null;}
 }
 // A derived wind chill uses the same resolution for both operands; a
 // higher-resolution temperature alone cannot increase its wind resolution.
 let params=hrModel&&prefer?await Promise.all(required.map(n=>parameter(n,true))):[];
 if(params.length!==required.length||params.some(p=>!p)||params.some(p=>JSON.stringify(p.grid)!==JSON.stringify(params[0].grid)))
  params=await Promise.all(required.map(n=>parameter(n,false)));
 if(params.some(p=>!p)||params.some(p=>JSON.stringify(p.grid)!==JSON.stringify(params[0].grid)))throw Error('Detailrooster ontbreekt');
 const parameters=Object.fromEntries(required.map((n,i)=>[n,params[i]])),target=scalarGrid(params[0].grid);
 if(JSON.stringify(await read())!==JSON.stringify(meta))throw Error('Bronrun wijzigt tijdens het ophalen');
 const sig=JSON.stringify({id,mode,updated:meta.bijgewerkt,times:meta.tijden,parameters});
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sig)))].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,16);
 const solar=required[0]==='zon';
 const steps=eligible.map(s=>{const index=mapping.get(Date.parse(s.valid));return {lead:s.lead,valid:s.valid,nativeIndex:index,keys:fieldsFor[mode],
 ...(solar?{sunHours:1,sunEstimated:false}:{}),asset:key+'-'+id+'-'+hash+index.toString(16).padStart(4,'0')+'.json'};});
 return {...standard,updated:'scalar-'+hash,grid:target,runs:[{id,time:sr.time,enc:{},regional:true,steps,native:{key,version:hash,fields:required,wholeFile:key!=='ecmwf',meta:{grid:meta.grid,parameters,times:meta.tijden,source:meta.source,attribution:meta.attribution}}}]};
}
