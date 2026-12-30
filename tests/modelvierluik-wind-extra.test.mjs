import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {isolines,lineLabels} from '../vierluik/isolines.js';
import {windExtraFeed,windVector,isWindExtra} from '../vierluik/wind-extra.js';
import {windCatalog} from '../vierluik/wind-catalog.js';
import {windForceMarks,jetMarks,jetColors} from '../vierluik/wind-colors.js';
import {validateFeed} from '../vierluik/forecast-core.js';
import {packsReady} from '../vierluik/pack-check.js';
import {loadNativeFrame} from '../vierluik/native-loader.js';

test('lines lie where a sloping pressure field has a whole value, and skip gaps',()=>{
 const w=40,h=30,field=Float32Array.from({length:w*h},(_,i)=>1000+(i%w)*.25);
 const lines=isolines(field,w,h,1);
 assert.deepEqual([...lines.keys()].sort((a,b)=>a-b).slice(0,3),[1001,1002,1003]);
 for(const [x1,,x2] of lines.get(1003)){assert.ok(Math.abs(x1-12)<1e-4);assert.ok(Math.abs(x2-12)<1e-4);}
 field.fill(NaN);assert.equal(isolines(field,w,h,1).size,0);
});
test('each line gets one number, never on top of another',()=>{
 const line=y=>Array.from({length:50},(_,i)=>[i*8,y]);
 const labels=lineLabels(new Map([[1000,line(10)],[1001,line(20)],[1002,line(30)]]),x=>x>20&&x<380);
 assert.equal(labels.length,3);
 for(const a of labels)for(const b of labels)if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=46);
});
const url='https://harmonie-data.weerlab.nl/',now=Date.parse('2026-12-30T06:00Z');
const grid={n_lat:2,n_lon:2,lat_min:49,lat_max:56,lon_min:0,lon_max:11};
const vector=gzipSync(Uint8Array.from([40,40,40,40,64,64,64,64]),{mtime:0});
const pressure=gzipSync(new Uint8Array(Uint16Array.from([5000,5000,5000,5000]).buffer),{mtime:0});
const offsets=b=>[0,b.length,2*b.length];
const meta=()=>({model:'HARMONIE 43',run_utc:'2026-12-30T05:00Z',tijden_utc:['2026-12-30T06:00Z','2026-12-30T07:00Z'],bijgewerkt:'x',grid,parameters:{
 wind100:{file:'wind_harmonie_2026123005_wind100.bin',components:2,scale:4,offsets:offsets(vector)},
 druk:{file:'wind_harmonie_2026123005_druk.bin',components:1,step:.02,offset:900,offsets:offsets(pressure)}}});
test('extra wind maps accept only a complete index of the right run',()=>{
 const feed=windExtraFeed('harmonie','wind100',meta(),url,now);
 assert.ok(validateFeed(feed,'harmonie'));assert.equal(feed.runs[0].steps[1].lead,2);
 for(const spoil of [m=>m.model='ICON-D2',m=>m.parameters.druk.file='wind_harmonie_2026123004_druk.bin',m=>m.parameters.wind100.offsets.pop(),m=>delete m.parameters.druk,m=>m.tijden_utc.reverse()]){
  const m=meta();spoil(m);assert.throws(()=>windExtraFeed('harmonie','wind100',m,url,now));
 }
 assert.throws(()=>windExtraFeed('harmonie','wind100',meta(),url,Date.parse('2027-01-02')),/verouderd/);
 assert.equal(isWindExtra('gust'),false);
});
test('one hour is fetched and decoded: 10 m/s towards the east at 1000 hPa',async()=>{
 const feed=windExtraFeed('harmonie','wind100',meta(),url,now),real=globalThis.fetch,asked=[];
 globalThis.fetch=async(u,o)=>{asked.push(o.headers.Range);const b=u.includes('wind100')?vector:pressure;return new Response(b,{status:206,headers:{ETag:'"a"'}});};
 try{
  const f=await loadNativeFrame(feed.runs[0].steps[1],feed.runs[0],feed.grid,new AbortController().signal);
  assert.ok(Math.abs(f.wind100[0]-36)<1e-4);assert.ok(Math.abs(f.u[0]-10)<1e-4);assert.ok(Math.abs(f.v[0])<1e-4);
  assert.ok(Math.abs(f.lines.values[0]-1000)<1e-3);assert.equal(f.lines.bold,5);
  assert.deepEqual(asked,[`bytes=${vector.length}-${2*vector.length-1}`,`bytes=${pressure.length}-${2*pressure.length-1}`]);
 }finally{globalThis.fetch=real;}
});
test('heading points where the air goes',()=>{
 const [u,v]=windVector([[5],[128/4]],{scale:4});assert.ok(Math.abs(u[0])<1e-6);assert.ok(Math.abs(v[0]+5)<1e-6);
});
test('late isobars never hold up the wind map',async()=>{
 const run='2026-12-30T05:00:00Z',m={run_utc:run,grid,tijden:['2026-12-30T07:00'],parameters:{wind:{file:'harmonie_data_wind.bin',components:2},druk:{file:'harmonie_data_druk.bin',components:1}}};
 const standard={runs:[{id:'2026123005',time:run,steps:[{lead:1,valid:'2026-12-30T06:00:00Z'}]}]};
 const fetcher=async(u,o)=>o.method==='HEAD'?new Response(null,{headers:{ETag:'"f"'}}):Response.json(m);
 const feed=await windCatalog('harmonie','wind',standard,undefined,{fetcher,preferHR:false}),native=feed.runs[0].native;
 assert.deepEqual(native.fields,['wind']);assert.equal(native.isobars,true);
 const checked=[];
 assert.equal(await packsReady(feed,undefined,async u=>{checked.push(u);return Response.json({file:'harmonie_data_wind.bin',sourceEtag:'"f"'});}),true);
 assert.equal(checked.length,1);
});
test('wind force numbers stand where each force starts on the km/h scale',()=>{
 assert.deepEqual(windForceMarks.map(m=>m.text),['2','3','4','5','6','7','8','9','10','11','12']);
 assert.deepEqual(windForceMarks.map(m=>Math.round(m.at*150)),[6,12,20,29,39,50,62,75,88,103,118]);
 assert.equal(windForceMarks.find(m=>m.light).text,'9');
});

test('300 hPa numbers stand in the bar at their own speed, white from 140 knots',()=>{
 assert.deepEqual(jetMarks.map(m=>m.text),['40','60','80','100','120','140','160','180','200']);
 for(const m of jetMarks)assert.ok(Math.abs(20+m.at*jetColors.length-Number(m.text))<1e-9);
 assert.equal(jetMarks.find(m=>m.light).text,'140');
});
