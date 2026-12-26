import test from 'node:test';
import assert from 'node:assert/strict';
import {rainCatalog,regularRainFeed,exactRainGrid} from '../vierluik/rain-catalog.js';
import {validateFeed} from '../vierluik/forecast-core.js';
import {nativeHeader,resampleNative} from '../vierluik/native-format.js';
import {rainRateLevels,rainRateColors,rainRateTicks} from '../vierluik/rain-render.js';
import {rainSumLevels,rainSumColors,rainSumTicks,rainWindow,differenceRain} from '../vierluik/rain-sum.js';
import {radarCatalog} from '../vierluik/cloud-catalog.js';
const grid=(n_lat,n_lon)=>({n_lat,n_lon,lat_min:49,lat_max:56,lon_min:.5,lon_max:11.3});
const low=grid(195,186),high=grid(390,372),run='2026-12-26T01:00:00Z',id='2026122601';
function fixture(key='harmonie',fine=high){
 const parameters={neerslag:{file:key+'_data_neerslag.bin',components:1,scale:50,power:3,grid:fine},cumul:{file:key+'_data_cumul.bin',components:1,scale:32,power:3,grid:fine}};
 const times=Array.from({length:25},(_,i)=>new Date(Date.parse(run)+(i+1)*3600000).toISOString());
 const meta={run_utc:run,grid:low,tijden:times,parameters,bijgewerkt:'26 december 04:39',model:key==='icond2ruc'?'ICON-D2-RUC':key};
 const standard={schema:1,key,updated:'regular',grid:{lon0:1.7,lat0:54.3,dx:.025,dy:-.025,w:269,h:221},runs:[{id,time:run,enc:{},steps:times.map((valid,i)=>({lead:i+1,valid,keys:['rate','ptot'],asset:key+'-'+id+'-'+'a'.repeat(20)+'.json'}))}]};
 return {meta,standard};
}
function mock(meta,{absent=false,changed=false,noEtag=false}={}){
 let reads=0;
 return async (url,opt)=>opt.method==='HEAD'?new Response(null,{status:absent?404:200,headers:noEtag?{}:{ETag:'W/"fixture"'}}):Response.json(changed&&reads++?{...meta,bijgewerkt:'changed'}:meta);
}
test('Both Harmonies use the complete 390×372 precipitation grid; D2 351×541',async()=>{
 for(const [key,g] of [['harmonie',high],['harmonie46',high],['icond2',grid(351,541)]]){
 const {meta,standard}=fixture(key,g);const f=await rainCatalog(key,'rain',standard,undefined,{fetcher:mock(meta)});
 assert.deepEqual([f.grid.h,f.grid.w],[g.n_lat,g.n_lon]);assert.equal(f.grid.nativeRain,true);
 assert.equal(f.runs[0].native.singleField,'neerslag');assert.equal(f.runs[0].native.meta.parameters.neerslag.scale,50);
 assert.equal(f.runs[0].native.meta.parameters.neerslag.power,3);
 assert.deepEqual(f.runs[0].steps.map(s=>s.valid),standard.runs[0].steps.map(s=>s.valid));
 assert.ok(validateFeed(f,key));
 }
});
test('Cumulative field preserves original scale, both exact endpoints and missing gaps',async()=>{
 const {meta,standard}=fixture();const f=await rainCatalog('harmonie','rainSum',standard,undefined,{fetcher:mock(meta)});
 const r=f.runs[0];r.byTime=new Map(r.steps.map((s,i)=>[Date.parse(s.valid),i]));
 assert.equal(r.native.singleField,'cumul');assert.equal(r.native.meta.parameters.cumul.scale,32);
 const end=Date.parse(r.steps.at(-1).valid);for(const h of [6,12,24]){const plan=rainWindow(r,end,h);assert.equal(plan.endStep.lead-plan.startStep.lead,h);}
 assert.equal(rainWindow(r,Date.parse(run)+4*3600000,6),null);
 assert.deepEqual([...differenceRain(new Float32Array([3,5,NaN,2]),new Float32Array([1,1,1,3]),false)],[2,4,NaN,NaN]);
});
test('RUC uses actual 352×541 rate; missing cumul is explicitly unavailable',async()=>{
 const {meta,standard}=fixture('icond2ruc',grid(352,541));delete meta.parameters.cumul;
 const f=await rainCatalog('icond2ruc','radar',standard,undefined,{fetcher:mock(meta)});
 assert.equal(f.grid.w,541);assert.equal(f.runs[0].native.singleField,'neerslag');
 await assert.rejects(rainCatalog('icond2ruc','rainSum',standard,undefined,{fetcher:mock(meta)}),/niet beschikbaar/);
});
test('Different run, stale meta, malformed encoding, missing time and ETag rejected',async()=>{
 const {meta,standard}=fixture();
 await assert.rejects(rainCatalog('harmonie','rain',standard,undefined,{fetcher:mock({...meta,run_utc:'2026-12-26T00:00:00Z'})}),/actuele modelrun/);
 await assert.rejects(rainCatalog('harmonie','rain',standard,undefined,{fetcher:mock(meta,{changed:true})}),/wijzigt/);
 await assert.rejects(rainCatalog('harmonie','rain',standard,undefined,{fetcher:mock({...meta,tijden:meta.tijden.slice(0,20)})}),/geldige uren/);
 await assert.rejects(rainCatalog('harmonie','rain',standard,undefined,{fetcher:mock(meta,{noEtag:true})}),/mist versie/);
 await assert.rejects(rainCatalog('harmonie','rain',standard,undefined,{fetcher:mock({...meta,parameters:{...meta.parameters,neerslag:{...meta.parameters.neerslag,scale:0}}})}),/broncode/);
});
test('Actual uint8 encoding yields correct mm/u; dry, light rain and higher intensity distinct',()=>{
 const g=grid(2,2),buf=new ArrayBuffer(16),v=new DataView(buf);[2,2,1,1].forEach((x,i)=>v.setUint16(i*2,x,true));v.setUint8(8,1);
 const info={components:1,grid:g,scale:50,power:3};const header=nativeHeader(buf,info,{grid:g,times:[run]});
 const a=resampleNative(new Uint8Array([0,50,100,150]).buffer,header,info,exactRainGrid(g))[0];
 assert.deepEqual([...a],[8,27,0,1]);
 assert.equal(rainRateLevels[0],.05);assert.equal(rainRateLevels.length,rainRateColors.length);
 assert.equal(rainRateTicks.length,rainRateColors.length);assert.equal(rainSumTicks.length,rainSumColors.length);assert.equal(rainSumLevels.length,rainSumColors.length);
 assert.ok(rainRateLevels.includes(.3)&&rainRateLevels.includes(.75));assert.ok(rainSumLevels.includes(.25)&&rainSumLevels.includes(3));
});
test('Actual IFS standard periods stay untouched; regular regional fallback identified',()=>{
 const {standard}=fixture('ecmwf');const before=JSON.stringify(standard.runs);
 assert.equal(regularRainFeed(standard).grid.nativeRain,true);assert.equal(JSON.stringify(regularRainFeed(standard).runs),before);
 assert.equal(regularRainFeed(fixture().standard).grid.rainFallback,true);
});
test('Simulated radar and rain proxy carry their exact true source resolution and kind',async()=>{
 const orig=globalThis.fetch;
 try{
 for(const [key,g,file,label,method,kind] of [
 ['harmonie',high,'harmonie_data_radar.bin','Radarproxy','instantaneous_rain_marshall_palmer_v1','instant'],
 ['harmonie46',high,'harmonie46_data_regenrate.bin','Radarproxy','instantaneous_rain_marshall_palmer_v1','instant'],
 ['icond2',grid(351,541),'icond2_data_radar.bin','dbz_cmax',undefined,'column']]){
  const {meta}=fixture(key,g);meta.parameters.radar={file,components:1,grid:g,scale:3,power:1,label,source_method:method};
  globalThis.fetch=mock(meta);const f=await radarCatalog(key);
  assert.deepEqual([f.grid.h,f.grid.w],[g.n_lat,g.n_lon]);assert.equal(f.grid.nativeRain,true);assert.equal(f.runs[0].native.meta.parameters.radar.radarKind,kind);
 }
 }finally{globalThis.fetch=orig;}
});

test('IFS exact full 0.1-degree grid preserves original forecast steps and immutable run paths',async()=>{
 const {meta,standard}=fixture('ecmwf',grid(71,109));
 const r=standard.runs[0];r.steps=[{lead:0,valid:run,keys:['rate','ptot'],asset:'ecmwf-'+id+'-'+'a'.repeat(20)+'.json'},...r.steps.filter(s=>s.lead%3===0)];
 meta.parameters.neerslag.file='ecmwf-native/'+id+'/ecmwf_native_data_neerslag.bin';
 meta.parameters.cumul.file='ecmwf-native/'+id+'/ecmwf_native_data_cumul.bin';
 const f=await rainCatalog('ecmwf','rainSum',standard,undefined,{fetcher:mock(meta)});
 assert.deepEqual([f.grid.h,f.grid.w],[71,109]);assert.equal(f.runs[0].native.wholeFile,false);
 assert.deepEqual(f.runs[0].steps.map(s=>s.lead),r.steps.slice(1).map(s=>s.lead));
 assert.equal(f.runs[0].steps[0].nativeIndex,2);
});
