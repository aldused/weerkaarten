import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {harmonie} from '../edge-fields/harmonie.mjs';
import {harmonieFrames} from '../forecast-models.mjs';
import {createRegularGrid,decodeRegularPacket} from '../regular-grid.mjs';
import {addInterval,AccumulationFields} from '../accumulation.mjs';
import {significantVariables,buildSignificantField} from '../significant-weather.mjs';
import {exportLegends} from '../png-export.mjs';
import {gapCells,MISSING_WEATHER} from '../precipitation-gaps.mjs';
import {renderTile} from '../tile-renderer.mjs';
import {transparentField} from '../transparent-field.mjs';
const grid={n_lat:3,n_lon:4,lat_min:50,lat_max:54,lon_min:2,lon_max:8},bounds=[0,49,10,56],version='2026122811-0123456789abcdef';
const path=`/harmonie/harmonie46/${version}/`,run='2026-12-28T11:00:00Z';
const info={grid,offset:0,length:12,components:1,bytes:1,dtype:1,scale:50,power:3};
const manifest=(check,fields={precipitation:info})=>({schema:1,model:'harmonie46',version,reference_time:run,valid_times:[1,2,3].map(h=>new Date(Date.parse(run)+h*3600000).toISOString()),fields,...(check?{precipitation_check:check}:{})});
async function request(meta,step,bytes=new Uint8Array(12)){
 const saved=globalThis.caches;globalThis.caches={default:{match:async()=>null,put:async()=>{}}};
 const store={get:async(key,o)=>key.endsWith('meta.json')?{json:async()=>meta}:{arrayBuffer:async()=>bytes.buffer.slice(o.range.offset,o.range.offset+o.range.length)}};
 const source=path+String(step).padStart(3,'0')+'.bin';
 try{
  const r=await harmonie(new Request('https://test'+source+'?'+new URLSearchParams({v:'1',variable:'precipitation',bounds:bounds.join(',')})),{HARMONIE_MAPS:store},{waitUntil(){}});
  if(r.status!==200)return r;
  return decodeRegularPacket(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),{source,variable:'precipitation',bounds});
 }finally{globalThis.caches=saved;}
}
test('only the listed cell and hour become missing; dry stays zero',async()=>{
 const check={status:'partial',missing:{1:[5]}};
 const hit=await request(manifest(check),1),dry=await request(manifest(check),0);
 assert.deepEqual([...hit.values].map(Number.isNaN),Array.from({length:12},(_,i)=>i===5));assert.equal(hit.metadata.missingCells,true);
 assert.ok(dry.values.every(v=>v===0));assert.equal(dry.metadata.missingCells,undefined);
 assert.deepEqual((await request(manifest(),1)).metadata,dry.metadata.source?{...dry.metadata,source:path+'001.bin'}:null);
});
test('an invalid list never turns into dry weather',async()=>{
 for(const missing of [undefined,{},{1:[12]},{1:[-1]},{1:'5'}])assert.throws(()=>gapCells(manifest({status:'partial',missing}),1),/ongeldig/);
 const saved=console.error;console.error=()=>{};try{assert.equal((await request(manifest({status:'partial',missing:{1:[99]}}),1)).status,502);}finally{console.error=saved;}
});
test('a run without precipitation keeps its other fields and never offers precipitation',async()=>{
 const other=Object.fromEntries(['cloud_cover','temperature_2m','wind_u_component_10m','visibility'].map(v=>[v,{grid}]));
 const [frame]=harmonieFrames(manifest({status:'missing'},other),'harmonie46',Date.parse(run));
 assert.equal(frame.modelMeta.precipitationMissing,true);assert.ok(!frame.modelMeta.variables.includes('precipitation'));
 assert.ok(!significantVariables(frame.modelMeta).includes('precipitation'));
 assert.throws(()=>harmonieFrames(manifest(undefined,other),'harmonie46',Date.parse(run)),/Onvolledige/);
 assert.equal((await request(manifest({status:'missing'},other),1)).status,404);
});
test('a sum stays missing after one missing hour',async()=>{
 const packet=(values,missingCells)=>({metadata:{kind:'regular',source:path,grid,...(missingCells?{missingCells}:{})},values:Float32Array.from(values)});
 const sum=new Float32Array(2);addInterval(sum,packet([1,NaN]),'precipitation',1);addInterval(sum,packet([2,3]),'precipitation',1);assert.deepEqual([...sum],[3,NaN]);
 const parts=[packet([1,1]),packet([1,NaN],true),packet([1,1])];
 const plan={steps:parts.map((_,i)=>({url:String(i),time:i+1,start:i,hours:1})),start:0,end:3,run:0,variable:'precipitation'};
 const total=await new AccumulationFields(async url=>parts[url]).get(plan,'precipitation_total',bounds);
 assert.deepEqual([...total.values],[3,NaN]);assert.equal(total.metadata.missingCells,true);
});
test('missing cells are drawn, dry cells and the area outside the grid are not',()=>{
 const values=new Float32Array(12);values[5]=NaN;const g=createRegularGrid(grid);
 for(const variable of ['precipitation','precipitation_total']){
  const field={variable,grid:g,packed:{missingCells:true},data:{values}};assert.equal(transparentField(field),false);
  const alpha=(z,x,y)=>renderTile(field,{z,x,y}).filter((_,i)=>i%4===3);
  assert.ok(alpha(9,261,168).some(v=>v===255));assert.ok(alpha(9,265,166).every(v=>v===0));assert.ok(alpha(5,14,10).every(v=>v===0));
  assert.ok(renderTile({...field,packed:{}},{z:9,x:261,y:168}).every(v=>v===0));
 }
});
test('significant weather marks the gap instead of showing clouds or clear sky there',()=>{
 const flat=v=>new Float32Array(12).fill(v),g=createRegularGrid(grid),rain=flat(0);rain[5]=NaN;
 const cloud={grid:g,data:{values:flat(0),metadata:{}},cloudLow:flat(0),cloudMid:flat(0),cloudHigh:flat(0)};
 const out=buildSignificantField({precipitation:{grid:g,data:{values:rain,metadata:{missingCells:true}}},cloud_cover:cloud},[0,50,8,54],200);
 const og=createRegularGrid(out.metadata.grid);assert.equal(out.metadata.missingCells,true);
 assert.equal(og.getNearestNeighborValue(out.values,52,4),MISSING_WEATHER);assert.ok(Number.isNaN(og.getNearestNeighborValue(out.values,52,.3)));
 const tile=x=>renderTile({variable:'significant_weather',grid:og,packed:out.metadata,data:out},{z:9,x,y:168}).filter((_,i)=>i%4===3);
 assert.ok(tile(261).some(v=>v===255));assert.ok(tile(256).every(v=>v===0));assert.equal(og.getNearestNeighborValue(out.values,53.9,7.5),1);
});
test('an exported map explains missing precipitation',()=>{
 const label=missingRain=>exportLegends({mode:'rain',variables:['precipitation'],cloudVisible:0,missingRain}).at(-1).label;
 assert.match(label('cells'),/gestreept/);assert.match(label('run'),/deze modelrun/);assert.equal(label(null),'Neerslag · mm/u');
});
test('the publisher records missing cells and leaves a sound run byte-identical',()=>{
 const dir=mkdtempSync(join(tmpdir(),'gaps-'));
 try{
  const names={neerslag:1,temp:1,bewolking:3,wind:2,zicht:1},steps=3;
  const header=n=>{const b=Buffer.alloc(16);[3,4,steps,n].forEach((v,i)=>b.writeUInt16LE(v,i*2));return b;};
  for(const [k,n] of Object.entries(names))writeFileSync(join(dir,k+'.bin'),Buffer.concat([header(n),Buffer.alloc(12*4*n*steps)]));
  const base={run_utc:run,uren:steps,grid,tijden:['2026-12-28T13:00','2026-12-28T14:00','2026-12-28T15:00'],parameters:Object.fromEntries(Object.entries(names).map(([k,n])=>[k,{file:k+'.bin',components:n}]))};
  const build=meta=>{writeFileSync(join(dir,'m.json'),JSON.stringify(meta));const o=JSON.parse(execFileSync('python3',[new URL('../harmonie-publish/build_map_source.py',import.meta.url).pathname,'--model','harmonie46','--meta',join(dir,'m.json'),'--output',join(dir,'out')],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},stdio:['ignore','pipe','ignore']}));return JSON.parse(readFileSync(join(o.path,'meta.json')));};
  const plain=build(base);assert.equal(build({...base,neerslag_controle:{status:'goed'}}).version,plain.version);
  const partial=build({...base,neerslag_controle:{status:'deels',ontbrekend:{2:[5]}}});
  assert.deepEqual(partial.precipitation_check,{status:'partial',missing:{1:[5]}});assert.notEqual(partial.version,plain.version);
  const {neerslag,...rest}=base.parameters,gone={...base,parameters:rest};
  const none=build({...gone,neerslag_controle:{status:'weg'}});assert.equal(none.fields.precipitation,undefined);assert.equal(none.precipitation_check.status,'missing');
  assert.throws(()=>build(gone));assert.throws(()=>build({...base,neerslag_controle:{status:'deels',ontbrekend:{9:[5]}}}));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
