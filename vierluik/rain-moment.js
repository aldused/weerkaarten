// Precipitation at one moment (rain, snow and graupel together, never an hourly sum) and
// snowfall over 1 h, 3 h and since the start of the run. All from scripts/momentregen.py,
// with the values of the model itself. If the HARMONIE file is missing, the older radar
// file still gives the rain rate: it stores dBZ with Z = 200 R^1.6, which is inverted here.
import {HOUR} from './forecast-core.js?v=20261230-tvgetallen';
import {exactRainGrid} from './rain-catalog.js?v=20261230-tvgetallen';
const sources={harmonie:['HARMONIE 43',1],harmonie46:['HARMONIE 46',1],icond2:['ICON-D2',1],ecmwf:['ECMWF IFS',3]};
export const snowfallFields={snow1:'sneeuw1',snow3:'sneeuw3',snowSum:'sneeuwsom'};
// ICON-D2 has its own model radar. It comes from the same index as the rain rate, so both
// maps always show the same run.
const fieldFor=(key,layer)=>snowfallFields[layer]||(layer==='radar'&&key==='icond2'?'radar':'regen');
export const isSnowfall=layer=>Object.hasOwn(snowfallFields,layer);
export const isMoment=layer=>layer==='rainNow'||isSnowfall(layer);
export const hasMomentFile=key=>Object.hasOwn(sources,key);
export const momentModels=new Set(Object.keys(sources));
export const momentExplanation='Neerslagintensiteit op het gekozen moment, in mm/u: regen, sneeuw en korrelhagel samen. Dit is geen uursom: een trekkende bui staat op één plek in plaats van als streep. Minder dan 0,1 mm/u krijgt geen kleur; getallen staan er vanaf 1 mm/u. HARMONIE 43, HARMONIE 46 en ICON-D2 geven elk uur een moment, ECMWF elke 3 uur. Bij ECMWF staat daarom het dichtstbijzijnde moment; het tijdstip staat bij de kaart. Buien die ECMWF niet zelf kan uitrekenen, zijn als gemiddelde over een rastervak meegeteld.';
export const snowfallExplanation='Gevallen sneeuw volgens het model, in cm. Elke millimeter gesmolten sneeuw telt als 1 cm. Dat is een vuistregel: natte sneeuw levert minder op, droge sneeuw meer. Bij HARMONIE 43 en 46 telt korrelhagel mee, omdat dat model een groot deel van de winterse neerslag als korrel rekent. Bij ICON-D2 telt korrelhagel niet mee; ECMWF geeft hem niet apart. Sneeuwval is niet hetzelfde als sneeuwhoogte: smelten en inzakken zijn niet verrekend. ECMWF levert elke 3 uur een waarde en heeft daarom geen sneeuwval over 1 uur.';
export const momentMissing='Momentane neerslag is er voor HARMONIE 43 en 46, ICON-D2 en ECMWF.';
export const momentFailed='Momentane neerslag is voor deze modelrun tijdelijk niet beschikbaar.';
export const snowfallMissing=(key,layer)=>key==='ecmwf'&&layer==='snow1'?'ECMWF heeft geen sneeuwval over 1 uur, alleen over 3 uur.':'Sneeuwval is er voor HARMONIE 43 en 46, ICON-D2 en ECMWF.';
export const snowfallFailed='Sneeuwval is voor deze modelrun tijdelijk niet beschikbaar.';

export function momentFeed(key,meta,etag,url,now=Date.now(),layer='rainNow'){
 const field=fieldFor(key,layer);
 const [name,hours]=sources[key],run=Date.parse(meta?.run_utc),info=meta?.parameters?.[field],grid=exactRainGrid(meta?.grid);
 const times=Array.isArray(meta?.tijden_utc)?meta.tijden_utc.map(t=>Date.parse(t)):[];
 if(meta?.model!==name||!Number.isFinite(run)||!grid||!etag||!times.length||times.length>400||
   times.some((t,i)=>t!==run+(i+1)*hours*HOUR))throw Error('Ongeldige momentbron');
 if(field==='radar'&&!/\bdbz_cmax\b/i.test(info?.label))throw Error('Onbekende radarbron');
 const id=new Date(run).toISOString().replace(/[-:T]/g,'').slice(0,10);
 const first=info?.vanaf_uur??hours;
 if(info?.file!=='moment_'+key+'_'+id+(field==='regen'?'':'_'+field)+'.bin'||!Number.isInteger(first)||first<1||first>times.length*hours||info.components!==1||!(info.scale>0)||!(info.power>0))throw Error('Ongeldig momentbestand');
 if(times.at(-1)<now)throw Error('Momentrun is verouderd');
 let hash=0;for(const c of field+id+etag)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 const version=hash.toString(16).padStart(16,'0');
 const parameter={file:new URL(info.file,url).href,components:1,scale:info.scale,power:info.power,etag,...(field==='radar'&&{radarKind:'column'})};
 return {schema:1,key,moment:true,updated:'moment-'+version,grid,runs:[{id,time:new Date(run).toISOString(),enc:{},regional:true,
  steps:times.map((t,i)=>({lead:(i+1)*hours,valid:new Date(t).toISOString(),nativeIndex:i,keys:[layer==='radar'&&field==='regen'?'rainNow':layer],
   asset:key+'-'+id+'-'+version+i.toString(16).padStart(4,'0')+'.json'})).filter(s=>s.lead>=first),
  native:{key,version,singleField:field,wholeFile:true,meta:{grid:meta.grid,parameters:{[field]:parameter},times:meta.tijden_utc,source:meta.source}}}]};
}
export async function momentCatalog(key,signal,layer='rainNow'){
 const url='https://harmonie-data.weerlab.nl/';
 const r=await fetch(url+'moment_'+key+'_meta.json',{cache:'no-store',signal});
 if(!r.ok)throw Error('Momentindex niet beschikbaar');
 const meta=await r.json(),info=meta.parameters?.[fieldFor(key,layer)];
 if(!info)throw Error('Momentveld ontbreekt');
 const file=await fetch(url+encodeURIComponent(info.file),{method:'HEAD',cache:'no-store',signal});
 if(!file.ok)throw Error('Momentbestand niet beschikbaar');
 return momentFeed(key,meta,file.headers.get('ETag')?.replace(/^W\//,''),url,Date.now(),layer);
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
