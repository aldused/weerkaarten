import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {momentFields,rateFromReflectivity,momentMissing,momentFailed,momentFeed,momentTime} from '../vierluik/rain-moment.js';
import {HOUR,validateFeed} from '../vierluik/forecast-core.js';
import {readCatalog} from '../vierluik/data-source.js';

test('Rate survives the dBZ detour within the 1/3 dB source step',()=>{
 const source=[.05,.1,.3,1,2,5,10,20,50];
 const stored=source.map(r=>Math.round(10*Math.log10(200*r**1.6)*3)/3);
 rateFromReflectivity(stored).forEach((v,i)=>assert.ok(Math.abs(v/source[i]-1)<.03,`${source[i]} -> ${v}`));
});
test('Dry stays dry and missing stays missing',()=>{
 const out=rateFromReflectivity([0,NaN,23.0103]);
 assert.equal(out[0],0);assert.ok(Number.isNaN(out[1]));assert.ok(Math.abs(out[2]-1)<1e-3);
});
test('Only a genuine instantaneous source yields the trial layer',()=>{
 const radar=Float32Array.of(0,30);
 assert.equal(momentFields({radar,radarKind:'instant'}).rainNow.length,2);
 for(const f of [null,{},{radar,radarKind:'column'},{radar,radarKind:'estimated'},{rain:radar}]){
  const r=momentFields(f);assert.equal(r.rainNow,undefined);assert.equal(r.momentUnavailable,momentFailed);
 }
});
test('Other models and a failed source get a labelled empty panel, never an hourly sum',async()=>{
 const original=globalThis.fetch,asked=[];
 globalThis.fetch=async url=>{asked.push(String(url));
  return String(url).includes('runs.json')?{ok:true,json:async()=>({schema:1,runs:[{steps:[]}]})}:{ok:false,json:async()=>({})};};
 try{
  const ecmwf=await readCatalog('ecmwf','rainNow');assert.equal(ecmwf.momentUnavailable,momentFailed)
  ;assert.equal((await readCatalog('icond2ruc','rainNow')).momentUnavailable,momentMissing);
  const h46=await readCatalog('harmonie46','rainNow');assert.equal(h46.momentUnavailable,momentFailed);
  assert.ok(asked.every(u=>!/neerslag|cumul/.test(u)));
 }finally{globalThis.fetch=original;}
});
test('Layer is registered in every place that needs it',()=>{
 const read=f=>readFileSync(new URL('../vierluik/'+f,import.meta.url),'utf8');
 assert.match(read('index.html'),/data-quick="rainNow"/);assert.match(read('index.html'),/value="rainNow"/);
 assert.match(read('tab-identity.js'),/rainNow:/);assert.match(read('app.js'),/case 'rainNow'/);assert.match(read('map.html'),/layer==='rainNow'/);
});
const start=Date.parse('2026-12-28T18:00Z');
const meta=(key='ecmwf',model='ECMWF IFS',hours=3)=>({model,run_utc:'2026-12-28T18:00Z',tijden_utc:Array.from({length:16},(_,i)=>new Date(start+(i+1)*hours*HOUR).toISOString()),
 grid:{n_lat:71,n_lon:109,lat_min:49,lat_max:56,lon_min:.5,lon_max:11.3},parameters:{regen:{file:'moment_'+key+'_2026122818.bin',components:1,scale:16,power:2}}});
const build=(key,m,now=start)=>momentFeed(key,m,'"a"','https://harmonie-data.weerlab.nl/',now);
test('ICON-D2 and ECMWF moments pass the feed check',()=>{
 assert.equal(validateFeed(build('ecmwf',meta()),'ecmwf').runs[0].steps[1].lead,6);
 assert.equal(validateFeed(build('icond2',meta('icond2','ICON-D2',1)),'icond2').runs[0].steps[1].lead,2);
});
test('A swapped model, wrong interval, other run or old run is refused',()=>{
 assert.throws(()=>build('icond2',meta()));assert.throws(()=>build('ecmwf',meta('ecmwf','ECMWF IFS',1)));
 const m=meta();m.parameters.regen.file='moment_ecmwf_2026122812.bin';assert.throws(()=>build('ecmwf',m));
 assert.throws(()=>build('ecmwf',meta(),start+49*HOUR));
});
test('ECMWF shows its nearest moment, never an interpolated one',()=>{
 const f=build('ecmwf',meta()),at=h=>start+h*HOUR;
 for(const [h,source] of [[3,3],[4,3],[5,6],[6,6],[2,3]])assert.equal(momentTime(f,at(h)),at(source));
 assert.equal(momentTime(f,at(60)),at(60));assert.equal(momentTime({},at(4)),at(4));
 const rain=Float32Array.of(1);assert.equal(momentFields({rainNow:rain}).rainNow,rain);
});
test('Snowfall has its own files; a window starts once it is complete',()=>{
 const m=meta('harmonie','HARMONIE 43',1),id='moment_harmonie_2026122818';
 for(const [name,first] of [['sneeuw1',1],['sneeuw3',3],['sneeuwsom',1]])m.parameters[name]={file:id+'_'+name+'.bin',components:1,scale:16,power:2,vanaf_uur:first};
 const feed=layer=>validateFeed(momentFeed('harmonie',m,'"a"','https://harmonie-data.weerlab.nl/',start,layer),'harmonie').runs[0];
 assert.equal(feed('snow3').steps[0].lead,3);assert.equal(feed('snow3').steps[0].nativeIndex,2);assert.equal(feed('snow1').steps[0].lead,1);
 assert.deepEqual(feed('snowSum').steps[0].keys,['snowSum']);assert.notEqual(feed('snow1').native.version,feed('snow3').native.version);
 assert.throws(()=>momentFeed('harmonie',meta('harmonie','HARMONIE 43',1),'"a"','https://harmonie-data.weerlab.nl/',start,'snow1'));
});
test('Snowfall without a source gives a labelled empty panel',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async url=>String(url).includes('runs.json')?{ok:true,json:async()=>({schema:1,runs:[{steps:[]}]})}:{ok:false,json:async()=>({})};
 try{
  assert.match((await readCatalog('ecmwf','snow1')).momentUnavailable,/alleen over 3 uur/);
  assert.match((await readCatalog('icond2ruc','snowSum')).momentUnavailable,/HARMONIE/);
  assert.match((await readCatalog('harmonie46','snow3')).momentUnavailable,/tijdelijk/);
 }finally{globalThis.fetch=original;}
});
test('ICON-D2 radar and rain rate always come from the same run, also when the large update lags',async()=>{
 const hour=Math.floor(Date.now()/HOUR)*HOUR,run=new Date(hour-2*HOUR),old=new Date(hour-5*HOUR),id=run.toISOString().replace(/[-:T]/g,'').slice(0,10);
 const file=(name,extra)=>({file:'moment_icond2_'+id+name+'.bin',components:1,scale:16,power:2,vanaf_uur:1,...extra});
 const m={...meta('icond2','ICON-D2',1),run_utc:run.toISOString(),tijden_utc:Array.from({length:48},(_,i)=>new Date(+run+(i+1)*HOUR).toISOString()),
  parameters:{regen:file(''),radar:file('_radar',{scale:3,power:1,label:'Gesimuleerde radar dbz_cmax (dBZ, instantaan)'})}};
 const original=globalThis.fetch,asked=[];
 globalThis.fetch=async url=>{url=String(url);asked.push(url);
  if(url.endsWith('moment_icond2_meta.json'))return {ok:true,json:async()=>m};
  if(url.includes('icond2_canvas_meta'))return {ok:true,json:async()=>({run_utc:old.toISOString()})};
  return {ok:true,headers:new Headers({ETag:'"x"'})};};
 try{
  const rain=validateFeed(await readCatalog('icond2','rainNow'),'icond2'),radar=validateFeed(await readCatalog('icond2','radar'),'icond2');
  assert.equal(rain.runs[0].id,id);assert.equal(radar.runs[0].id,rain.runs[0].id);
  assert.deepEqual(radar.runs[0].steps.map(s=>s.valid),rain.runs[0].steps.map(s=>s.valid));
  assert.deepEqual(radar.runs[0].steps[0].keys,['radar']);assert.equal(radar.runs[0].native.meta.parameters.radar.radarKind,'column');
  assert.ok(!asked.some(u=>u.includes('icond2_canvas_meta')));
 }finally{globalThis.fetch=original;}
 const swapped=structuredClone(m);swapped.parameters.radar.label='iets anders';
 assert.throws(()=>momentFeed('icond2',swapped,'"a"','https://harmonie-data.weerlab.nl/',+run,'radar'));
});
