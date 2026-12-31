import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeCatalog} from '../vierluik/native-catalog.js';
import {loadNativeFrame} from '../vierluik/native-loader.js';
import {combineSignificant} from '../vierluik/significant-detail.js';
import {precipitationLegend,precipitationShade} from '../vierluik/precipitation-type.js';
const grid={n_lat:2,n_lon:2,lat_min:50,lat_max:51,lon_min:4,lon_max:5};
const target={w:2,h:2,lon0:4,lat0:51,dx:1,dy:-1};
const runId='2026123106',path=name=>`arome-native/${runId}/arome_native_data_${name}.bin`;
const meta={grid,run_utc:'2026-12-31T06:00:00Z',tijden:['2026-12-31T08:00:00+01:00'],parameters:Object.fromEntries([['temp',1],['wind',2],['neerslag',1],['ptype',1]].map(([k,components])=>[k,{file:path(k),components,...(k==='ptype'?{scale:1,power:1,kind:'arome-hydrometeor-hour'}:{})}]))};
const binary=(xs,dtype=0,components=1)=>{
 const b=new ArrayBuffer(16+xs.length*(dtype===1?1:4)),v=new DataView(b);[2,2,1,components].forEach((x,i)=>v.setUint16(i*2,x,true));v.setUint8(8,dtype);(dtype===1?new Uint8Array(b,16):new Float32Array(b,16)).set(xs);return b;
};
test('AROME: real phase codes are loaded on significant maps only; missing phase stays unknown',async()=>{
 const original=globalThis.fetch;let fail=false,old=false,requests=[];
 const fixtures={neerslag:binary([1,.3,1,1]),temp:binary([0,0,0,0]),wind:binary([0,0,0,0,0,0,0,0],0,2),ptype:binary([2,4,9,1],1)};
 globalThis.fetch=async (url,options={})=>{
   const name=String(url).split('?')[0].split('/').pop();requests.push(name);
   if(name.endsWith('meta.json'))return new Response(JSON.stringify(old?{...meta,parameters:Object.fromEntries(Object.entries(meta.parameters).filter(([k])=>k!=='ptype'))}:meta));
   const field=name.replace('arome_native_data_','').replace('.bin','');
   if(fail&&field==='ptype')return new Response(null,{status:404});
   const b=fixtures[field], [begin,end]=options.headers.Range.slice(6).split('-').map(Number);
   return new Response(b.slice(begin,end+1),{status:206,headers:{ETag:'"'+name+'"','Content-Range':`bytes ${begin}-${end}/${b.byteLength}`}});
 };
 const runFrame=async()=>{
   const feed=await nativeCatalog('arome',undefined,'significant'),run=feed.runs[0],step=run.steps[0];
   return {step,frame:combineSignificant(await loadNativeFrame(step,run,target,new AbortController().signal),target,null,null)};
 };
 try{
   const {step,frame}=await runFrame();
   assert.deepEqual([...frame.precipKind],[9,1,2,4]);
   assert.deepEqual([...frame.precipKindSource],[1,1,1,1]);
   assert.deepEqual(precipitationLegend('arome',step,true).types,[1,2,4,9,8]);
   assert.notDeepEqual(precipitationShade(2,1),precipitationShade(4,1));
   const wind=await nativeCatalog('arome',undefined,'wind');requests=[];
   await loadNativeFrame(wind.runs[0].steps[0],wind.runs[0],target,new AbortController().signal);
   assert.ok(!requests.some(r=>r.includes('ptype.bin')));
   old=true;const legacy=await runFrame();assert.deepEqual([...legacy.frame.precipKind],[8,8,8,8]);assert.match(precipitationLegend('arome',legacy.step,true,true).description,/nog geen afzonderlijk/);
 }finally{globalThis.fetch=original;}
});
