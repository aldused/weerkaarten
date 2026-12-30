import test from 'node:test';
import assert from 'node:assert/strict';
import {windCatalog,exactWindGrid,regularWindFeed} from '../vierluik/wind-catalog.js';
import {validateFeed,comparisonTimes} from '../vierluik/forecast-core.js';
import {nativeHeader,resampleNative} from '../vierluik/native-format.js';
import {loadNativeFrame} from '../vierluik/native-loader.js';
import {meanWindColors,meanWindTicks,gustColors,gustTicks,beaufortColors,windBandIndex} from '../vierluik/wind-colors.js';
const g=(n_lat,n_lon)=>({n_lat,n_lon,lat_min:49,lat_max:56,lon_min:.5,lon_max:11.3});
const low=g(195,186),high=g(390,372),run='2026-12-26T00:00:00Z',id='2026122600';
function inputs(key='harmonie'){
 const parameters={wind:{file:key+'_data_wind.bin',components:2},windstoten:{file:key+'_data_windstoten.bin',components:2},wind_hr:{file:key+'_native_wind.bin',components:2,grid:high},windstoten_hr:{file:key+'_native_windstoten.bin',components:2,grid:high}};
 const meta={run_utc:run,grid:low,tijden:['2026-12-26T02:00','2026-12-26T03:00'],parameters,bijgewerkt:'26 december 03:47'};
 const standard={schema:1,key,updated:'regular',grid:{lon0:1.7,lat0:54.3,dx:.025,dy:-.025,w:269,h:221},runs:[{id,time:run,enc:{},steps:[1,2].map(lead=>({lead,valid:'2026-12-26T0'+lead+':00:00.000Z',gustPeriod:1,keys:['ws','gust','u','v'],asset:key+'-'+id+'-'+'a'.repeat(20)+'.json'}))}]};
 return {meta,standard};
}
function mock(meta,{absentHR=false,changed=false,noEtag=false}={}){
 let reads=0;
 return async (url,opt)=>opt.method==='HEAD'?new Response(null,{status:absentHR&&url.includes('_native_')?404:200,headers:noEtag?{}:{ETag:'W/"fixture"'}}):Response.json(changed&&reads++?{...meta,bijgewerkt:'changed'}:meta);
}
test('H43 and H46 mean wind use native 390×372, preserve exact times and source version',async()=>{
 for(const key of ['harmonie','harmonie46']){
 const {meta,standard}=inputs(key);const f=await windCatalog(key,'wind',standard,undefined,{fetcher:mock(meta),preferHR:true});
 assert.equal(f.grid.w,372);assert.equal(f.grid.h,390);assert.deepEqual(f.runs[0].native.fields,['wind']);
 assert.equal(f.runs[0].native.meta.parameters.wind.file,key+'_native_wind.bin');assert.equal(f.runs[0].native.meta.parameters.wind.etag,'"fixture"');
 assert.deepEqual(f.runs[0].steps.map(s=>s.valid),standard.runs[0].steps.map(s=>s.valid));assert.ok(validateFeed(f,key));
 }
});
test('gust uses HR magnitude plus ordinary wind for arrows, carries original gust period',async()=>{
 const {meta,standard}=inputs();const f=await windCatalog('harmonie','gust',standard,undefined,{fetcher:mock(meta),preferHR:true});
 assert.equal(f.grid.w,372);assert.equal(f.runs[0].native.meta.parameters.windstoten.file,'harmonie_native_windstoten.bin');assert.equal(f.runs[0].native.meta.parameters.wind.file,'harmonie_data_wind.bin');assert.equal(f.runs[0].native.windArrowsStandard,true);assert.equal(f.runs[0].steps[0].gustPeriod,1);
});
test('404 HR or data saver uses exact standard native grid, not fake detail',async()=>{
 const {meta,standard}=inputs();
 for(const preferHR of [true,false]){
 const f=await windCatalog('harmonie','gust',standard,undefined,{fetcher:mock(meta,{absentHR:true}),preferHR});
 assert.equal(f.grid.w,186);assert.equal(f.grid.h,195);assert.equal(f.grid.windHighResolution,false);
 }
});
test('ICON-D2 uses its true source 176 × 271 raster; RUC uses 352 × 541',async()=>{
 for(const [key,grid] of [['icond2',g(176,271)],['icond2ruc',g(352,541)]]){
 const {meta,standard}=inputs(key);meta.grid=grid;meta.model='ICON-D2-RUC';
 const f=await windCatalog(key,'gust',standard,undefined,{fetcher:mock(meta),preferHR:true});
 assert.deepEqual([f.grid.h,f.grid.w],[grid.n_lat,grid.n_lon]);assert.equal(f.runs[0].native.windArrowsStandard,false);
 }
});
test('mismatched run, changing metadata, missing hours and ETag are rejected',async()=>{
 const {meta,standard}=inputs();
 await assert.rejects(windCatalog('harmonie','wind',standard,undefined,{fetcher:mock({...meta,run_utc:'2026-12-25T23:00:00Z'}),preferHR:true}),/actuele modelrun/);
 await assert.rejects(windCatalog('harmonie','wind',standard,undefined,{fetcher:mock(meta,{changed:true}),preferHR:true}),/wijzigt/);
 await assert.rejects(windCatalog('harmonie','wind',standard,undefined,{fetcher:mock({...meta,tijden:meta.tijden.slice(0,1)}),preferHR:true}),/geldige uren/);
 await assert.rejects(windCatalog('harmonie','wind',standard,undefined,{fetcher:mock(meta,{noEtag:true}),preferHR:true}),/niet beschikbaar/);
});
test('ECMWF standard retains its native time intervals; fallback marked honestly',()=>{
 const {standard}=inputs('ecmwf'); const before=JSON.stringify(standard.runs);
 assert.equal(regularWindFeed(standard).grid.windFallback,true);assert.equal(JSON.stringify(regularWindFeed(standard).runs),before);
 assert.equal(regularWindFeed(inputs().standard).grid.windFallback,true);
});
test('native speed and gust magnitude convert m/s to km/h exactly; direction remains ordinary wind',async()=>{
 const tiny=g(2,2),meta={grid:tiny,times:['2026-12-26T01:00Z'],parameters:{wind:{file:'wind.bin',components:2,grid:tiny,etag:'"test"'},windstoten:{file:'gust.bin',components:2,grid:tiny,etag:'"test"'}}};
 const make=(u,v)=>{const a=new ArrayBuffer(16+32),hdr=new DataView(a);[2,2,1,2].forEach((x,i)=>hdr.setUint16(i*2,x,true));const arr=new Float32Array(a,16);arr.set([u,u,u,u,v,v,v,v]);return a;};
 const saved=globalThis.fetch; globalThis.fetch=async (url)=>new Response(url.includes('/gust.bin')?make(12,5):make(3,4),{headers:{ETag:'"test"'}});
 try{const fields=await loadNativeFrame({nativeIndex:0,gustPeriod:1},{native:{version:'native-test',wholeFile:true,fields:['wind','windstoten'],meta}},exactWindGrid(tiny),new AbortController().signal,'high');
 assert.equal(fields.ws[0],18);assert.ok(Math.abs(fields.gust[0]-46.8)<.001);assert.equal(fields.u[0],3);assert.equal(fields.v[0],4);assert.equal(fields.gustPeriod,1);
 }finally{globalThis.fetch=saved;}
});
test('wind scales follow the measured colours per km/h, gusts jump at 75 and 100',()=>{
 assert.equal(meanWindColors.length,150);assert.equal(gustColors.length,180);assert.equal(beaufortColors.length,13);
 const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),gap=(a,b)=>Math.max(...rgb(a).map((v,i)=>Math.abs(v-rgb(b)[i])));
 const gustAt=v=>gustColors[windBandIndex(v,1,180)];
 assert.ok(gap(gustAt(74.99),gustAt(75))>30);assert.ok(gap(gustAt(99.99),gustAt(100))>100);assert.ok(gap(gustAt(73.99),gustAt(74))<8);
 assert.equal(gustAt(250),gustColors[179]);assert.equal(windBandIndex(-1,1,150),0);
 for(const [v,c] of [[35,'#60b874'],[56,'#f0dc5c'],[88,'#b21e35'],[115,'#8b2fc0']])assert.ok(gap(meanWindColors[v],c)<=6,v+' '+meanWindColors[v]);
 assert.equal(beaufortColors[8],'#f0873a');assert.equal(exactWindGrid(g(390,372)).w,372);
});

test('ECMWF full geographic grid for wind and gust preserves run and original gust periods', async()=>{
 const {meta,standard}=inputs('ecmwf'); meta.grid=g(71,109); meta.parameters={wind:{file:'ecmwf-native/'+id+'/ecmwf_native_data_wind.bin',components:2},windstoten:{file:'ecmwf-native/'+id+'/ecmwf_native_data_windstoten.bin',components:2}};
 for(const mode of ['wind','gust']){const f=await windCatalog('ecmwf',mode,standard,undefined,{fetcher:mock(meta)}); assert.deepEqual([f.grid.lat0,f.grid.lon0,f.grid.h,f.grid.w],[56,.5,71,109]); assert.equal(f.runs[0].native.wholeFile,false);assert.equal(f.runs[0].steps[0].gustPeriod,1);assert.ok(validateFeed(f,'ecmwf'));}
});
test('numbers turn white exactly where the gust scale jumps to red',async()=>{
 const {gustColors,redGust}=await import('../vierluik/wind-colors.js'),rgb=c=>c.match(/[0-9a-f]{2}/g).map(v=>parseInt(v,16));
 const [below,above]=[rgb(gustColors[redGust-1]),rgb(gustColors[redGust])];
 assert.equal(redGust,75);assert.ok(below[1]>140&&above[1]<115,below+' / '+above);
});
