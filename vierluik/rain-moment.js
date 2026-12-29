// Instantaneous rain intensity: the rate at one moment, never an hourly sum.
// HARMONIE stores dBZ derived from the rain rate with Z = 200 R^1.6; inverting
// that relation gives the model's own rate back. ICON-D2 and ECMWF have their own
// file with the rate itself (scripts/momentregen.py). Snow is left out everywhere.
import {HOUR} from './forecast-core.js?v=20261229-d2kwartier';
import {exactRainGrid} from './rain-catalog.js?v=20261229-d2kwartier';
const sources={icond2:['ICON-D2',1],ecmwf:['ECMWF IFS',3]};
export const hasMomentFile=key=>Object.hasOwn(sources,key);
export const momentModels=new Set(['harmonie','harmonie46',...Object.keys(sources)]);
export const momentExplanation='Regenintensiteit op het gekozen moment, in mm/u. Dit is geen uursom: een trekkende bui staat op één plek in plaats van als streep. Alleen regen; sneeuw en korrelhagel tellen niet mee. Minder dan 0,1 mm/u krijgt geen kleur. HARMONIE 43, HARMONIE 46 en ICON-D2 geven elk uur een moment, ECMWF elke 3 uur. Bij ECMWF staat daarom het dichtstbijzijnde moment; het tijdstip staat bij de kaart. Buien die ECMWF niet zelf kan uitrekenen, zijn als gemiddelde over een rastervak meegeteld.';
export const momentMissing='Momentane regen is er voor HARMONIE 43 en 46, ICON-D2 en ECMWF.';
export const momentFailed='Momentane regen is voor deze modelrun tijdelijk niet beschikbaar.';

export function momentFeed(key,meta,etag,url,now=Date.now()){
 const [name,hours]=sources[key],run=Date.parse(meta?.run_utc),info=meta?.parameters?.regen,grid=exactRainGrid(meta?.grid);
 const times=Array.isArray(meta?.tijden_utc)?meta.tijden_utc.map(t=>Date.parse(t)):[];
 if(meta?.model!==name||!Number.isFinite(run)||!grid||!etag||!times.length||times.length>400||
   times.some((t,i)=>t!==run+(i+1)*hours*HOUR))throw Error('Ongeldige momentbron');
 const id=new Date(run).toISOString().replace(/[-:T]/g,'').slice(0,10);
 if(info?.file!=='moment_'+key+'_'+id+'.bin'||info.components!==1||!(info.scale>0)||!(info.power>0))throw Error('Ongeldig momentbestand');
 if(times.at(-1)<now)throw Error('Momentrun is verouderd');
 let hash=0;for(const c of id+etag)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 const version=hash.toString(16).padStart(16,'0');
 const parameter={file:new URL(info.file,url).href,components:1,scale:info.scale,power:info.power,etag};
 return {schema:1,key,moment:true,updated:'moment-'+version,grid,runs:[{id,time:new Date(run).toISOString(),enc:{},regional:true,
  steps:times.map((t,i)=>({lead:(i+1)*hours,valid:new Date(t).toISOString(),nativeIndex:i,keys:['rainNow'],
   asset:key+'-'+id+'-'+version+i.toString(16).padStart(4,'0')+'.json'})),
  native:{key,version,singleField:'regen',wholeFile:true,meta:{grid:meta.grid,parameters:{regen:parameter},times:meta.tijden_utc,source:meta.source}}}]};
}
export async function momentCatalog(key,signal){
 const url='https://harmonie-data.weerlab.nl/';
 const r=await fetch(url+'moment_'+key+'_meta.json',{cache:'no-store',signal});
 if(!r.ok)throw Error('Momentindex niet beschikbaar');
 const meta=await r.json(),file=await fetch(url+encodeURIComponent(meta.parameters?.regen?.file),{method:'HEAD',cache:'no-store',signal});
 if(!file.ok)throw Error('Momentbestand niet beschikbaar');
 return momentFeed(key,meta,file.headers.get('ETag')?.replace(/^W\//,''),url);
}
// A moment is never interpolated: take the nearest one the source has.
export function momentTime(feed,stamp){
 if(!feed.moment)return stamp;
 const near=feed.runs[0].steps.map(s=>Date.parse(s.valid)).reduce((a,b)=>Math.abs(b-stamp)<Math.abs(a-stamp)?b:a);
 return Math.abs(near-stamp)<=1.5*HOUR?near:stamp;
}

export function rateFromReflectivity(dbz){
 return Float32Array.from(dbz,v=>!Number.isFinite(v)?NaN:v<=0?0:(10**(v/10)/200)**(1/1.6));
}
const rates=new WeakMap();
export function momentFields(fields){
 if(fields?.rainNow)return fields;
 if(!fields?.radar||fields.radarKind!=='instant')return {momentUnavailable:momentFailed};
 if(!rates.has(fields.radar))rates.set(fields.radar,rateFromReflectivity(fields.radar));
 return {...fields,rainNow:rates.get(fields.radar)};
}
