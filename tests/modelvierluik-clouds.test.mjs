import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudTime,cloudCatalog,preferHighResolutionCloud} from '../vierluik/cloud-catalog.js';
import {cloudColor,cloudRgbColor,cloudMixLegend,cloudLowFirstColor,cloudLowFirstLegend} from '../vierluik/clouds.js';
test('Lokale wolkentijden worden CET/CEST en expliciete bronoffsets correct in UTC vertaald',()=>{
 assert.equal(new Date(cloudTime('2026-11-21T16:00')).toISOString(),'2026-11-21T15:00:00.000Z');
 assert.equal(new Date(cloudTime('2026-07-21T16:00')).toISOString(),'2026-07-21T14:00:00.000Z');
 assert.equal(cloudTime('2026-11-21T16:00+01:00'),cloudTime('2026-11-21T15:00Z'));
 assert.throws(()=>cloudTime('2026-03-29T02:30'));
});
test('Drie afzonderlijke bronlagen behouden blauw, geel en rood; ontbrekende data worden niet onbewolkt',()=>{
 const high=cloudColor(100,0,0),middle=cloudColor(0,100,0),low=cloudColor(0,0,100);
 assert.ok(high[2]>high[0]&&high[2]>high[1]);assert.ok(middle[0]>middle[2]&&middle[1]>middle[2]);assert.ok(low[0]>low[1]&&low[0]>low[2]);
 assert.equal(cloudColor(NaN,0,0),null);
});
test('Wolkenindex weigert een bron die tijdens het ophalen naar een andere run wisselt',async()=>{
 const original=globalThis.fetch;let count=0;
 const meta={run_utc:'2026-11-21T14:00Z',grid:{n_lat:2,n_lon:2},tijden:['2026-11-21T16:00'],parameters:{bewolking:{file:'harmonie_data_bewolking.bin',components:3}}};
 globalThis.fetch=async(url,options)=>options?.method==='HEAD'?new Response(null,{headers:{ETag:'"version"'}}):Response.json({...meta,bijgewerkt:++count});
 try{await assert.rejects(()=>cloudCatalog('harmonie'),/wijzigt/);}finally{globalThis.fetch=original;}
});
test('Een door de hosting verzwakte ETag blijft bruikbaar voor dezelfde gecontroleerde bronversie',async()=>{
 const original=globalThis.fetch;
 const meta={run_utc:'2026-11-21T14:00Z',grid:{n_lat:2,n_lon:2},tijden:['2026-11-21T16:00'],parameters:{bewolking:{file:'harmonie_data_bewolking.bin',components:3}}};
 globalThis.fetch=async(url,options)=>options?.method==='HEAD'?new Response(null,{headers:{ETag:'W/"same-source"'}}):Response.json(meta);
 try{const feed=await cloudCatalog('harmonie');assert.equal(feed.runs[0].native.meta.parameters.bewolking.etag,'"same-source"');assert.equal(feed.runs[0].steps[0].valid,'2026-11-21T15:00:00.000Z');}finally{globalThis.fetch=original;}
});
test('Een nieuwe ECMWF-export met 240 uurlijkse stappen blijft bruikbaar voor wolkenlagen',async()=>{
 const original=globalThis.fetch,stamp=Date.parse('2026-11-22T00:00Z');
 const meta={run_utc:'2026-11-22T00:00Z',grid:{n_lat:71,n_lon:109},tijden:Array.from({length:240},(_,i)=>new Date(stamp+(i+1)*3600000).toISOString()),parameters:{bewolking:{file:'ecmwf-native/2026112200/ecmwf_native_data_bewolking.bin',components:3},wolkenbasis:{file:'ecmwf-native/2026112200/ecmwf_om_data_wolkenbasis_2026112200_fad9c8a19374.bin',components:1,source_run_utc:'2026-11-22T00:00Z',valid_until:'2026-11-27T00:00Z'}}};
 globalThis.fetch=async()=>Response.json(meta);
 try{
  assert.equal((await cloudCatalog('ecmwf')).runs[0].steps.length,240);
  const base=(await cloudCatalog('ecmwf','wolkenbasis')).runs[0];assert.equal(base.steps.length,120);assert.equal(base.native.meta.times.length,240);
  meta.tijden=Array.from({length:401},(_,i)=>new Date(stamp+(i+1)*3600000).toISOString());
  await assert.rejects(()=>cloudCatalog('ecmwf'),/Ongeldige wolkenbron/);
 }finally{globalThis.fetch=original;}
});

test('Een volledig lage wolkenlaag wist hoge of middelbare bewolking niet meer uit',()=>{
 const low=cloudColor(0,0,100),highLow=cloudColor(100,0,100),midLow=cloudColor(0,100,100);
 assert.ok(highLow[2]-low[2]>50);assert.ok(midLow[1]-low[1]>50);
 assert.notDeepEqual(cloudColor(0,0,95),low);assert.deepEqual(cloudColor(0,0,0),[242,247,250]);
 assert.equal(cloudColor(100,NaN,100),null);
});
test('Volledige H43 en H46 bronroosters worden gebruikt; terugval blijft hetzelfde model en dezelfde run',async()=>{
 const original=globalThis.fetch;
 const g={n_lat:195,n_lon:186,lat_min:49,lat_max:55.984,lon_min:.522,lon_max:11.252};
 const hr={n_lat:390,n_lon:372,lat_min:49,lat_max:56.002,lon_min:.522,lon_max:11.281};
 for(const [key,base,detail] of [['harmonie','harmonie_data_bewolking.bin','wolken_native_bewolking.bin'],['harmonie46','harmonie46_data_bewolking.bin','harmonie46_native_bewolking.bin']]){
  const meta={run_utc:'2026-12-25T08:00Z',grid:g,tijden:['2026-12-25T10:00'],parameters:{bewolking:{file:base,components:3},bewolking_hr:{file:detail,components:3,grid:hr}}};
  let available=true;
  globalThis.fetch=async(url,o)=>o?.method==='HEAD'?(url.endsWith(detail)&&!available?new Response(null,{status:404}):new Response(null,{headers:{ETag:'"same-version"'}})):Response.json(meta);
  try{
   const result=await cloudCatalog(key);
   assert.equal(result.grid.w,372);assert.equal(result.grid.h,390);assert.equal(result.grid.lat0,56.002);
   assert.equal(result.runs[0].native.meta.parameters.bewolking.file,detail);
   assert.equal(result.runs[0].native.meta.parameters.bewolking.highResolution,true);
   available=false;
   const fallback=await cloudCatalog(key);
   assert.equal(fallback.grid.w,186);assert.equal(fallback.grid.h,195);
   assert.equal(fallback.runs[0].time,result.runs[0].time);assert.equal(fallback.runs[0].native.meta.parameters.bewolking.file,base);
   assert.notEqual(fallback.updated,result.updated);
  }finally{globalThis.fetch=original;}
 }
 assert.equal(preferHighResolutionCloud({connection:{saveData:true}}),false);
 assert.equal(preferHighResolutionCloud({deviceMemory:4}),false);
});

test('Mengkleuren hebben vier herkenbare, unieke legenda-ankers',()=>{
 const anchors=[[100,100,0],[100,0,100],[0,100,100],[100,100,100]];
 assert.equal(new Set(anchors.map(a=>String(cloudColor(...a)))).size,4);
 assert.deepEqual(cloudMixLegend.map(([_,rgb])=>rgb),anchors.map(a=>'rgb('+cloudColor(...a).join(',')+')'));
 const [green,purple,orange,slate]=anchors.map(a=>cloudColor(...a));
 assert.ok(green[1]>green[0]&&green[1]>green[2]);assert.ok(purple[2]>purple[0]&&purple[0]>purple[1]);
 assert.ok(orange[0]>orange[1]&&orange[1]>orange[2]);assert.ok(slate[0]<120&&slate[1]<120&&slate[2]<150);
});
test('RGB houdt elke bronlaag in zijn eigen kanaal en verhoogt contrast bij lage bedekking',()=>{
 assert.deepEqual(cloudRgbColor(0,0,0),[0,0,0]);assert.deepEqual(cloudRgbColor(100,100,100),[255,255,255]);
 assert.deepEqual(cloudRgbColor(100,0,0),[0,0,255]);assert.deepEqual(cloudRgbColor(0,100,0),[0,255,0]);assert.deepEqual(cloudRgbColor(0,0,100),[255,0,0]);
 const rgb=cloudRgbColor(10,25,50);assert.ok(rgb[0]>rgb[1]&&rgb[1]>rgb[2]&&rgb[2]>Math.round(255*Math.pow(.1,.85)));
 assert.equal(cloudRgbColor(0,NaN,0),null);
});

test('L/M/H kijkt van onderaf met lage wolken voorop, zonder bronpercentages te wijzigen',()=>{
 const low=[164,21,26,255],mid=[177,132,0,255],high=[112,189,245,255];
 assert.deepEqual(cloudLowFirstColor(100,100,100),low);
 assert.deepEqual(cloudLowFirstColor(100,100,0),mid);
 assert.deepEqual(cloudLowFirstColor(100,0,0),high);
 assert.equal(cloudLowFirstColor(0,0,0)[3],0);
 // Opacity follows the cover; a half-covering low layer lets the high layer through.
 assert.deepEqual(cloudLowFirstColor(0,0,50),[222,73,66,128]);
 assert.deepEqual(cloudLowFirstColor(100,0,50),high.map((v,i)=>Math.round((v+[222,73,66,255][i])/2)));
 assert.equal(cloudLowFirstColor(50,50,0)[3],191);
 assert.equal(cloudLowFirstColor(100,NaN,100),null);
 assert.equal(cloudLowFirstColor(100,0,101),null);
 assert.deepEqual(cloudLowFirstLegend.map(([label,ramp])=>[label,ramp.length]),[['Laag',20],['Midden',20],['Hoog',20]]);
});
