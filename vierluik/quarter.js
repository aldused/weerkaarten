// Precipitation per quarter of an hour, for ICON-D2-RUC and ICON-D2. The other
// models keep their hourly amount for the hour that contains the quarter.
import {HOUR,comparisonTimes,hasForecastTime} from './forecast-core.js?v=20261229-d2kwartier';
import {exactRainGrid} from './rain-catalog.js?v=20261229-d2kwartier';
export const QUARTER=HOUR/4;
const sources={icond2ruc:'ICON-D2-RUC',icond2:'ICON-D2'};
export const hasQuarters=key=>Object.hasOwn(sources,key);
export const quarterExplanation='ICON-RUC en ICON-D2 tonen hier de gemiddelde neerslagintensiteit per kwartier, in mm/u: de hoeveelheid in dat kwartier maal vier. Regen, sneeuw en hagel tellen allemaal mee. Voor de andere modellen zijn hier geen kwartieren; daar staat de neerslag van het hele uur waarin het kwartier valt. ECMWF kan een gemiddelde over 3 uur tonen; dat staat dan bij de kaart. ICON-RUC loopt 14 uur vooruit en krijgt elk uur een nieuwe run; ICON-D2 loopt 48 uur vooruit en krijgt elke 3 uur een nieuwe run. Een korte bui ziet er per kwartier dus feller uit dan per uur. De tijd is steeds het einde van het tijdvak.';
const BASE='https://harmonie-data.weerlab.nl/';

export function quarterFeed(key,meta,etag,url,now=Date.now()){
 const run=Date.parse(meta?.run_utc),info=meta?.parameters?.neerslag,grid=exactRainGrid(meta?.grid);
 const times=Array.isArray(meta?.tijden_utc)?meta.tijden_utc.map(t=>Date.parse(t)):[];
 if(!hasQuarters(key)||meta?.model!==sources[key]||meta.interval_minutes!==15||!Number.isFinite(run)||!grid||!etag||
   !times.length||times.length>400||times.some((t,i)=>t!==run+(i+1)*QUARTER))throw Error('Ongeldige kwartierbron');
 const id=new Date(run).toISOString().replace(/[-:T]/g,'').slice(0,10);
 if(info?.file!==key+'_kwartier_'+id+'.bin'||info.components!==1||!(info.scale>0)||!(info.power>0))throw Error('Ongeldig kwartierbestand');
 if(times.at(-1)<now)throw Error('Kwartierrun is verouderd');
 let hash=0;for(const c of id+etag)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 const version=hash.toString(16).padStart(16,'0');
 const parameter={file:new URL(info.file,url).href,components:1,scale:info.scale,power:info.power,etag};
 return {schema:1,key,quarter:true,updated:'kwartier-'+version,grid,runs:[{id,time:new Date(run).toISOString(),enc:{},regional:true,
  steps:times.map((t,i)=>({lead:(i+1)/4,valid:new Date(t).toISOString(),nativeIndex:i,keys:['rate','rain'],
   asset:key+'-'+id+'-'+version+i.toString(16).padStart(4,'0')+'.json'})),
  native:{key,version,singleField:'neerslag',wholeFile:true,meta:{grid:meta.grid,parameters:{neerslag:parameter},times:meta.tijden_utc,source:meta.source}}}]};
}
export async function quarterCatalog(key,signal){
 const url=BASE,r=await fetch(url+key+'_kwartier_meta.json',{cache:'no-store',signal});
 if(!r.ok)throw Error('Kwartierindex niet beschikbaar');
 const meta=await r.json(),file=await fetch(url+encodeURIComponent(meta.parameters?.neerslag?.file),{method:'HEAD',cache:'no-store',signal});
 if(!file.ok)throw Error('Kwartierbestand niet beschikbaar');
 return quarterFeed(key,meta,file.headers.get('ETag')?.replace(/^W\//,''),url);
}
// Which source time belongs to a moment on the shared timeline.
export const sourceTime=(feed,stamp)=>feed.quarter?stamp:Math.ceil(stamp/HOUR)*HOUR;
// Every quarter ahead, for as long as there are two models to compare or, with one
// model on screen, for as long as that model runs.
export function quarterTimes(catalogs,keys,now=Date.now()){
 const feeds=[...new Set(keys)].map(k=>catalogs[k]),quarters=feeds.filter(f=>f?.quarter);
 if(!quarters.length||feeds.some(f=>!f))return comparisonTimes(catalogs,keys,now);
 const start=Math.floor(now/QUARTER)*QUARTER,wanted=Math.min(2,feeds.length);
 return [...new Set(quarters.flatMap(f=>f.runs[0].steps.map(s=>Date.parse(s.valid))))]
  .filter(t=>t>=start&&feeds.filter(f=>hasForecastTime(f,sourceTime(f,t))).length>=wanted).sort((a,b)=>a-b);
}
export function leadText(ms){
 const minutes=Math.round(ms/60000),rest=minutes%60;
 return '+'+(minutes-rest)/60+'u'+(rest?String(rest).padStart(2,'0'):'');
}
