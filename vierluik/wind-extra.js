// Highest gust since the start of the run, wind at 100 m and wind at 300 hPa. All from
// scripts/windkaarten.py, on the grid of the model itself. Every hour is a separate gzip
// block; the index lists where each block starts, so a map only fetches the chosen hour.
import {HOUR} from './forecast-core.js?v=20261230-windkracht';
import {exactWindGrid} from './wind-catalog.js?v=20261230-windkracht';
const sources={harmonie:['HARMONIE 43',1],harmonie46:['HARMONIE 46',1],icond2:['ICON-D2',1],ecmwf:['ECMWF IFS',3]};
const fields={gustMax:['stootmax'],wind100:['wind100','druk'],wind300:['wind300','hoogte300']};
export const isWindExtra=layer=>Object.hasOwn(fields,layer);
export const hasWindExtra=key=>Object.hasOwn(sources,key);
export const windExtraMissing='Deze windkaart is er voor HARMONIE 43 en 46, ICON-D2 en ECMWF.';
export const windExtraFailed='Deze windkaart is voor deze modelrun tijdelijk niet beschikbaar.';
export const windExtraExplanation={
 gustMax:'Hoogste windstoot op 10 m vanaf de start van de modelrun tot en met het gekozen tijdstip, in km/u. De modellen starten niet allemaal op hetzelfde uur. De kleuren zijn geen officiële waarschuwing.',
 wind100:'Wind op 100 m boven de grond in km/u, met de luchtdruk op zeeniveau per hPa. De getallen in de kleurenbalk geven aan waar elke windkracht begint. HARMONIE en ECMWF leveren deze hoogte zelf; bij ICON-D2 is de waarde berekend uit de twee modellagen eronder en erboven.',
 wind300:'Wind op 300 hPa, ongeveer 9 km hoog, in knopen. De lijnen tonen de hoogte van dat drukvlak in decameters, om de 8 dam. De straalstroom ligt waar de wind het sterkst is.'
};
export function windExtraFeed(key,layer,meta,url,now=Date.now()){
 const [name,hours]=sources[key],run=Date.parse(meta?.run_utc),grid=exactWindGrid(meta?.grid);
 const times=Array.isArray(meta?.tijden_utc)?meta.tijden_utc.map(t=>Date.parse(t)):[];
 if(meta?.model!==name||!Number.isFinite(run)||!grid||!times.length||times.length>400||
   times.some((t,i)=>t!==run+(i+1)*hours*HOUR))throw Error('Ongeldige windbron');
 if(times.at(-1)<now)throw Error('Windrun is verouderd');
 const id=new Date(run).toISOString().replace(/[-:T]/g,'').slice(0,10),parameters={};
 for(const field of fields[layer]){
  const p=meta.parameters?.[field],o=p?.offsets,word=p?.step>0;
  if(p?.file!=='wind_'+key+'_'+id+'_'+field+'.bin'||p.components!==(field.startsWith('wind')?2:1)||!(word?Number.isFinite(p.offset):p.scale>0)||
    !Array.isArray(o)||o.length!==times.length+1||o[0]!==0||o.some((x,i)=>!Number.isSafeInteger(x)||i&&x<=o[i-1]))throw Error('Ongeldig windbestand');
  parameters[field]={file:new URL(p.file,url).href,components:p.components,offsets:o,dtype:word?3:1,power:1,scale:p.scale,step:p.step,offset:p.offset};
 }
 let hash=0;for(const c of layer+id+meta.bijgewerkt)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 const version=hash.toString(16).padStart(16,'0');
 return {schema:1,key,moment:true,updated:'wind-'+version,grid,runs:[{id,time:new Date(run).toISOString(),enc:{},regional:true,
  steps:times.map((t,i)=>({lead:(i+1)*hours,valid:new Date(t).toISOString(),nativeIndex:i,keys:[layer],
   asset:key+'-'+id+'-'+version+i.toString(16).padStart(4,'0')+'.json'})),
  native:{key,version,fields:fields[layer],meta:{grid:meta.grid,parameters,times:meta.tijden_utc,source:meta.source}}}]};
}
export async function windExtraCatalog(key,layer,signal){
 const url='https://harmonie-data.weerlab.nl/';
 const r=await fetch(url+'wind_'+key+'_meta.json',{cache:'no-store',signal});
 if(!r.ok)throw Error('Windindex niet beschikbaar');
 return windExtraFeed(key,layer,await r.json(),url);
}
// Speed and heading (the way the air moves) come in one byte each.
export function windVector([speed,heading],info){
 const n=speed.length,u=new Float32Array(n),v=new Float32Array(n);
 for(let i=0;i<n;i++){const a=heading[i]*info.scale*Math.PI/128;u[i]=speed[i]*Math.sin(a);v[i]=speed[i]*Math.cos(a);}
 return [u,v];
}
