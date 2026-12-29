// Use true high-resolution regional rain fields. Keep authoritative dates,
// precipitation periods, model identity and missing-value handling intact.
import {cloudTime} from './cloud-catalog.js?v=20261229-radarschaal';
import {RainOutage,hasRainOutage,rainGaps} from './rain-gaps.js?v=20261229-radarschaal';
import {exactWindGrid} from './wind-catalog.js?v=20261229-radarschaal';
const models={harmonie:'harmonie',harmonie46:'harmonie46',icond2:'icond2',icond2ruc:'icond2ruc'};
export const hasRainRaster=key=>key==='ecmwf'||Object.hasOwn(models,key);
export function exactRainGrid(g){
 const grid=exactWindGrid(g);if(!grid)return null;
 const {nativeWind,...rest}=grid;return {...rest,nativeRain:true};
}
export function regularRainFeed(feed){
 return {...feed,grid:{...feed.grid,nativeRain:feed.key==='ecmwf',rainFallback:feed.key!=='ecmwf'}};
}
export async function rainCatalog(key,mode,standard,signal,options={}){
 const stem=key==='ecmwf'?'ecmwf_native':models[key],name=mode==='rainSum'?'cumul':'neerslag';
 if(!stem||!['rain','rainSum','radar'].includes(mode))return regularRainFeed(standard);
 const fetcher=options.fetcher||fetch,base=options.base||'https://harmonie-data.weerlab.nl/';
 const read=async()=>{const r=await fetcher(base+stem+'_canvas_meta.json',{cache:'no-store',signal,headers:{Accept:'application/json'}});if(!r.ok)throw Error('Neerslagindex niet beschikbaar');return r.json();};
 const meta=await read(),sr=standard.runs[0],parent=Date.parse(meta.run_utc),info=meta.parameters?.[name];
 if(!Number.isFinite(parent)||parent!==Date.parse(sr.time)||!Array.isArray(meta.tijden)||meta.tijden.length<1||meta.tijden.length>400||
   (key==='icond2ruc'&&meta.model!=='ICON-D2-RUC'))throw Error('Neerslagbron hoort niet bij actuele modelrun');
 if(hasRainOutage(meta))throw new RainOutage();
 const valid=meta.tijden.map(cloudTime),mapping=new Map(valid.map((t,i)=>[t,i]));
 // IFS native hourly export starts at +1. Original +0 is an implicit zero for totals.
 // Keep all original native forecast hours; the existing renderer handles between-hours.
 const eligible=key==='ecmwf'?sr.steps.filter(s=>s.lead>0):sr.steps;
 if(mapping.size!==valid.length||valid.some((t,i)=>i&&t<=valid[i-1])||!eligible.length||eligible.some(s=>!mapping.has(Date.parse(s.valid))))throw Error('Neerslagbron mist geldige uren');
 const expected=(key==='ecmwf'?'ecmwf-native/'+sr.id+'/':'')+stem+'_data_'+name+'.bin';
 if(!info||info.file!==expected||info.components!==1)throw Error('Neerslagveld niet beschikbaar');
 const target=exactRainGrid(info.grid||meta.grid);
 if(!target)throw Error('Ongeldig neerslagrooster');
 if((info.scale!==undefined&&(!Number.isFinite(info.scale)||info.scale<=0))||(info.power!==undefined&&(!Number.isFinite(info.power)||info.power<=0)))throw Error('Ongeldige broncodering');
 const r=await fetcher(base+info.file,{method:'HEAD',cache:'no-store',signal});
 const etag=r.headers.get('ETag')?.replace(/^W\//,'');if(!r.ok||!etag)throw Error('Neerslagbron mist versie');
 if(JSON.stringify(await read())!==JSON.stringify(meta))throw Error('Neerslagbron wijzigt tijdens het ophalen');
 const parameter={file:info.file,components:1,grid:info.grid||meta.grid,scale:info.scale,power:info.power,etag,gaps:rainGaps(meta,name)};
 const signature=JSON.stringify({id:sr.id,mode,updated:meta.bijgewerkt,times:meta.tijden,parameter});
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature)))].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,16);
 const steps=eligible.map(s=>{
  const index=mapping.get(Date.parse(s.valid));
  const nativeIndex=key==='ecmwf'&&Array.isArray(meta.native_steps_hours)?meta.native_steps_hours.indexOf(s.lead):-1;
  const sourceHours=nativeIndex>=0&&Array.isArray(info.source_interval_hours)&&info.source_interval_hours.length===meta.native_steps_hours.length?info.source_interval_hours[nativeIndex]:undefined;
  return {lead:s.lead,valid:s.valid,nativeIndex:index,rainSourceHours:Number.isFinite(sourceHours)&&sourceHours>0?sourceHours:undefined,keys:mode==='rainSum'?['ptot']:['rate','rain'],asset:key+'-'+sr.id+'-'+hash+index.toString(16).padStart(4,'0')+'.json'};
 });
 return {...standard,updated:'rain-'+hash,grid:target,runs:[{id:sr.id,time:sr.time,enc:{},regional:true,steps,
  native:{key,version:hash,singleField:name,wholeFile:key!=='ecmwf',meta:{grid:meta.grid,parameters:{[name]:parameter},times:meta.tijden,source:meta.source,attribution:meta.attribution}}}]};
}
