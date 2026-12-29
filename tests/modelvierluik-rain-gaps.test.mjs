import test from 'node:test';
import assert from 'node:assert/strict';
import {rainGaps,missingCells,hasRainOutage,rainOutageMessage} from '../vierluik/rain-gaps.js';
import {nativeHeader,resampleNative} from '../vierluik/native-format.js';
import {rainCatalog} from '../vierluik/rain-catalog.js';
import {readCatalog} from '../vierluik/data-source.js';
import {significantCatalog} from '../vierluik/significant-catalog.js';
import {hourStates} from '../vierluik/run-status.js';
import {addRain,differenceRain} from '../vierluik/rain-sum.js';
const g={n_lat:2,n_lon:2,lat_min:50,lat_max:51,lon_min:4,lon_max:5},run='2026-12-28T11:00:00Z',id='2026122811';
const times=Array.from({length:6},(_,i)=>new Date(Date.parse(run)+(i+1)*3600000).toISOString());
const make=check=>({run_utc:run,grid:g,tijden:times,bijgewerkt:'x',parameters:check?.status==='weg'?{}:{
 neerslag:{file:'harmonie46_data_neerslag.bin',components:1,scale:50,power:3,grid:g},
 cumul:{file:'harmonie46_data_cumul.bin',components:1,scale:32,power:3,grid:g}},...(check?{neerslag_controle:check}:{})});
const partly={status:'deels',ontbrekend:{3:[0],5:[3]}},gone={status:'weg'};
const standard=(extra={})=>({schema:1,key:'harmonie46',updated:'s',grid:{lon0:4,lat0:51,dx:1,dy:-1,w:2,h:2},runs:[{id,time:run,enc:{},regional:true,
 steps:times.map((valid,i)=>({lead:i+1,valid,keys:['t2m'],asset:'harmonie46-'+id+'-'+'a'.repeat(20)+'.json',...extra}))}]});
const fetcher=meta=>async(url,o={})=>String(url).includes('runs.json')?Response.json(standard({rainMissing:true})):o.method==='HEAD'?new Response(null,{headers:{ETag:'"e"'}}):Response.json(meta);
test('Uurveld mist alleen de genoemde uren; som mist ook alle latere uren',()=>{
 const hour=rainGaps(make(partly),'neerslag'),total=rainGaps(make(partly),'cumul');
 assert.deepEqual([1,2,3,4,5,6].map(l=>[...(missingCells(hour,l)||[])]),[[],[],[0],[],[3],[]]);
 assert.deepEqual([1,2,3,4,5,6].map(l=>[...(missingCells(total,l)||[])]),[[],[],[0],[0],[0,3],[0,3]]);
 for(const status of [undefined,{status:'goed'},gone])assert.equal(rainGaps(make(status),'neerslag'),undefined);
 assert.equal(rainGaps(make(partly),'temp'),undefined);
});
test('Kapotte lijst wordt geweigerd in plaats van stil droog getekend',()=>{
 for(const ontbrekend of [undefined,{},{0:[1]},{3:[4]},{3:[-1]},{3:['0']},{x:[0]}])assert.throws(()=>rainGaps(make({status:'deels',ontbrekend}),'neerslag'),/Ongeldige lijst/);
});
test('Lege cel wordt NaN op de juiste plek; droge cel blijft 0',async()=>{
 const f=await rainCatalog('harmonie46','rain',standard(),undefined,{fetcher:fetcher(make(partly))});
 const native=f.runs[0].native,info=native.meta.parameters.neerslag,b=new ArrayBuffer(16),v=new DataView(b);
 [2,2,6,1].forEach((n,i)=>v.setUint16(i*2,n,true));v.setUint8(8,1);
 const h=nativeHeader(b,info,native.meta),raw=new Uint8Array([0,0,50,0]).buffer;
 // Bronrij 0 is het zuiden: cel 0 staat linksonder op de kaart.
 assert.deepEqual([...resampleNative(raw,h,info,f.grid,false,3)[0]],[1,0,NaN,0]);
 assert.deepEqual([...resampleNative(raw,h,info,f.grid,false,4)[0]],[1,0,0,0]);
 const without=await rainCatalog('harmonie46','rain',standard(),undefined,{fetcher:fetcher(make())});
 assert.notEqual(without.updated,f.updated);
});
test('Sommen houden een lege cel leeg',()=>{
 const a=Float32Array.of(1,NaN),b=Float32Array.of(2,2);
 assert.deepEqual([...addRain([a,b])],[3,NaN]);assert.deepEqual([...differenceRain(Float32Array.of(5,NaN),b,false)],[3,NaN]);
});
test('Run zonder neerslag: duidelijke melding in alle neerslaglagen, andere lagen blijven',async()=>{
 const old=globalThis.fetch;globalThis.fetch=fetcher(make(gone));
 try{
  assert.ok(hasRainOutage(make(gone)));
  for(const mode of ['rain','rainSum','radar']){const f=await readCatalog('harmonie46',mode);assert.equal(f.rainUnavailable,rainOutageMessage,mode);assert.deepEqual(hourStates(f,[Date.parse(times[0])]),['gap']);}
  assert.equal((await readCatalog('harmonie46','rainNow')).momentUnavailable,rainOutageMessage);
  assert.equal((await readCatalog('harmonie46')).rainUnavailable,undefined);
  const s=await significantCatalog('harmonie46',standard(),undefined,{cloud:async()=>{throw Error('x');}});
  assert.equal(s.significant.rainUnavailable,rainOutageMessage);
 }finally{globalThis.fetch=old;}
});
