import test from 'node:test';
import assert from 'node:assert/strict';
import {avoidPacks,hasStandard,packsReady} from '../vierluik/pack-check.js';
import {readCatalog} from '../vierluik/data-source.js';
import {noFalseFog} from '../vierluik/visibility-labels.js';
const feed=(file,etag,extra={})=>({runs:[{native:{wholeFile:true,meta:{parameters:{temp:{file,etag,...extra}}}}}]});
const index=(file,sourceEtag)=>async()=>Response.json({file,sourceEtag});
test('A pack counts only for exactly this source version',async()=>{
 const file='harmonie46_native_temp.bin';
 assert.equal(await packsReady(feed(file,'"new"'),undefined,async()=>new Response('',{status:404})),false);
 assert.equal(await packsReady(feed(file,'"new"'),undefined,index(file,'"old"')),false);
 assert.equal(await packsReady(feed(file,'"new"'),undefined,async()=>{throw Error('offline');}),false);
 assert.equal(await packsReady(feed(file,'"new"'),undefined,index(file,'W/"new"')),true);
 assert.equal(await packsReady(feed(file,'"new"'),undefined,async()=>{throw Error('not asked again');}),true);
});
test('Packs that could not be drawn are avoided for two minutes',async()=>{
 const file='harmonie_native_temp.bin',f=feed(file,'"a"');
 assert.equal(await packsReady(f,undefined,index(file,'"a"')),true);
 avoidPacks(f);assert.equal(await packsReady(f,undefined,index(file,'"a"')),false);
 avoidPacks(f,Date.now()-120001);assert.equal(await packsReady(f,undefined,index(file,'"a"')),true);
});
test('Sources without packs, and hours with known gaps, keep their own file',async()=>{
 const never=async()=>{throw Error('no request expected');};
 assert.equal(await packsReady({runs:[{}]},undefined,never),true);
 assert.equal(await packsReady(feed('moment_icond2_2026122909.bin','"e"'),undefined,never),true);
 assert.equal(await packsReady(feed('harmonie46_data_neerslag.bin','"e"',{gaps:{hours:[]}}),undefined,never),true);
});
test('A cancelled selection is not mistaken for a missing pack',async()=>{
 const c=new AbortController();c.abort();
 await assert.rejects(packsReady(feed('harmonie_data_temp.bin','"x"'),c.signal,async()=>{throw c.signal.reason;}));
});
test('The standard map is used only when it has the layer for every hour',()=>{
 const standard=(...keys)=>({runs:[{steps:keys.map(k=>({keys:k}))}]});
 assert.equal(hasStandard(standard(['t2m'],['t2m']),'t2m'),true);
 assert.equal(hasStandard(standard(['t2m'],[]),'t2m'),false);
 assert.equal(hasStandard(standard(['t2m']),'vis'),false);
 assert.equal(hasStandard(standard(['t2m']),'radar'),false);
});
test('Without packs temperature falls back to the standard map; with packs it stays fine',async()=>{
 const run='2026-12-28T11:00:00Z',id='2026122811',grid={n_lat:2,n_lon:2,lat_min:50,lat_max:51,lon_min:4,lon_max:5};
 const times=[1,2,3].map(h=>new Date(Date.parse(run)+h*3600000).toISOString());
 const standard={schema:1,key:'harmonie46',updated:'s',grid:{lon0:4,lat0:51,dx:1,dy:-1,w:2,h:2},runs:[{id,time:run,enc:{},steps:times.map((valid,i)=>({lead:i+1,valid,keys:['t2m']}))}]};
 const meta={run_utc:run,grid,tijden:times,bijgewerkt:'x',parameters:{temp:{file:'harmonie46_data_temp.bin',components:1,grid}}};
 let packs=false;const old=globalThis.fetch;
 globalThis.fetch=async(url,o={})=>/vierluik-uren/.test(url)?packs?Response.json({file:'harmonie46_data_temp.bin',sourceEtag:'"v"'}):new Response('',{status:404}):
  /runs\.json/.test(url)?Response.json(standard):o.method==='HEAD'?new Response(null,{headers:{ETag:'"v"'}}):Response.json(meta);
 try{
  const light=await readCatalog('harmonie46','t2m');assert.equal(light.runs[0].native,undefined);assert.equal(light.grid.scalarFallback,true);
  packs=true;const fine=await readCatalog('harmonie46','t2m');assert.ok(fine.runs[0].native);assert.notEqual(fine.updated,light.updated);
 }finally{globalThis.fetch=old;}
});
test('Visibility of 0 m everywhere is an empty file; real fog stays',()=>{
 assert.ok(noFalseFog(Float32Array.of(0,0,NaN)).every(Number.isNaN));
 const fog=Float32Array.of(0,40,0);assert.equal(noFalseFog(fog),fog);
 const empty=Float32Array.of(NaN,NaN);assert.equal(noFalseFog(empty),empty);
});
