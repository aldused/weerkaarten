// Precipitation per quarter of an hour. Only ICON-D2-RUC publishes it. The other
// models keep their hourly amount for the hour that contains the quarter.
import {HOUR,comparisonTimes} from './forecast-core.js?v=20261229-kwartier';
import {exactRainGrid} from './rain-catalog.js?v=20261229-kwartier';
export const QUARTER=HOUR/4;
export const quarterModel='icond2ruc';
export const quarterExplanation='ICON-RUC toont hier de gemiddelde neerslagintensiteit per kwartier, in mm/u: de hoeveelheid in dat kwartier maal vier. Regen, sneeuw en hagel tellen allemaal mee. De andere modellen leveren geen kwartieren; daar staat de neerslag van het hele uur waarin het kwartier valt. ECMWF kan een gemiddelde over 3 uur tonen; dat staat dan bij de kaart. Een korte bui ziet er per kwartier dus feller uit dan per uur. De tijd is steeds het einde van het tijdvak.';
const BASE='https://harmonie-data.weerlab.nl/';

export function quarterFeed(meta,etag,url,now=Date.now()){
 const run=Date.parse(meta?.run_utc),info=meta?.parameters?.neerslag,grid=exactRainGrid(meta?.grid);
 const times=Array.isArray(meta?.tijden_utc)?meta.tijden_utc.map(t=>Date.parse(t)):[];
 if(meta?.model!=='ICON-D2-RUC'||meta.interval_minutes!==15||!Number.isFinite(run)||!grid||!etag||
   !times.length||times.length>400||times.some((t,i)=>t!==run+(i+1)*QUARTER))throw Error('Ongeldige kwartierbron');
 const id=new Date(run).toISOString().replace(/[-:T]/g,'').slice(0,10);
 if(info?.file!=='icond2ruc_kwartier_'+id+'.bin'||info.components!==1||!(info.scale>0)||!(info.power>0))throw Error('Ongeldig kwartierbestand');
 if(times.at(-1)<now)throw Error('Kwartierrun is verouderd');
 let hash=0;for(const c of id+etag)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 const version=hash.toString(16).padStart(16,'0');
 const parameter={file:new URL(info.file,url).href,components:1,scale:info.scale,power:info.power,etag};
 return {schema:1,key:quarterModel,quarter:true,updated:'kwartier-'+version,grid,runs:[{id,time:new Date(run).toISOString(),enc:{},regional:true,
  steps:times.map((t,i)=>({lead:(i+1)/4,valid:new Date(t).toISOString(),nativeIndex:i,keys:['rate','rain'],
   asset:quarterModel+'-'+id+'-'+version+i.toString(16).padStart(4,'0')+'.json'})),
  native:{key:quarterModel,version,singleField:'neerslag',wholeFile:true,meta:{grid:meta.grid,parameters:{neerslag:parameter},times:meta.tijden_utc,source:meta.source}}}]};
}
export async function quarterCatalog(signal){
 const url=BASE,r=await fetch(url+'icond2ruc_kwartier_meta.json',{cache:'no-store',signal});
 if(!r.ok)throw Error('Kwartierindex niet beschikbaar');
 const meta=await r.json(),file=await fetch(url+encodeURIComponent(meta.parameters?.neerslag?.file),{method:'HEAD',cache:'no-store',signal});
 if(!file.ok)throw Error('Kwartierbestand niet beschikbaar');
 return quarterFeed(meta,file.headers.get('ETag')?.replace(/^W\//,''),url);
}
// Which source time belongs to a moment on the shared timeline.
export const sourceTime=(feed,stamp)=>feed.quarter?stamp:Math.ceil(stamp/HOUR)*HOUR;
export function quarterTimes(catalogs,keys,mode='common',now=Date.now()){
 const quarter=keys.includes(quarterModel)&&catalogs[quarterModel];
 if(!quarter||!quarter.quarter)return comparisonTimes(catalogs,keys,mode,now);
 const own=quarter.runs[0].steps.map(s=>Date.parse(s.valid)).filter(t=>t>=Math.floor(now/QUARTER)*QUARTER);
 if(mode==='all')return own;
 // comparisonTimes works on whole hours, so ask it about the other models only.
 const others=keys.filter(k=>k!==quarterModel);
 if(!others.length)return own;
 const shared=new Set(comparisonTimes(catalogs,others,'common',now));
 return own.filter(t=>shared.has(sourceTime({},t)));
}
export function leadText(ms){
 const minutes=Math.round(ms/60000),rest=minutes%60;
 return '+'+(minutes-rest)/60+'u'+(rest?String(rest).padStart(2,'0'):'');
}
