import test from 'node:test';
import assert from 'node:assert/strict';
import {PRECIPITATION,intervalRate,precipitationPeriod,cumulativeTPInterval} from '../precipitation.mjs';
import {precipitationColor,precipitationLegend} from '../precipitation-colors.mjs';
import {normalizeFieldData,fileURL,fmt} from '../core.mjs';
import {renderTile} from '../tile-renderer.mjs';
const record=(run,valid,cumulativeMetres)=>({run,valid,cumulativeMetres});
const run='2026-09-19T00:00:00Z';
test('tp includes all phases and convection; m-to-mm and backward interval amounts are distinct',()=>{
 assert.equal(PRECIPITATION.parameter,'tp');assert.equal(PRECIPITATION.paramId,228);
 assert.equal(PRECIPITATION.transportUnit,'mm');
 for(const hours of [1,3,6]){
  const result=cumulativeTPInterval(record(run,'2026-09-19T12:00:00Z',.012),record(run,`2026-09-19T${12+hours}:00:00Z`,.012+.002*hours));
  assert.ok(Math.abs(result.amountMm-2*hours)<1e-12);assert.ok(Math.abs(result.rateMmH-2)<1e-12);
  const om={values:Float32Array.of(2*hours)};normalizeFieldData(om,'precipitation',hours);
  assert.equal(om.values[0],2,'OM is already mm, not metres or cumulative');
  normalizeFieldData(om,'precipitation',hours);assert.equal(om.values[0],2,'no double division');
 }
});
test('do not deaccumulate across runs, conceal a reset as dry weather, or accept missing intervals',()=>{
 const old=record(run,'2026-09-19T12:00:00Z',.020);
 assert.throws(()=>cumulativeTPInterval(old,record('2026-09-19T12:00:00Z','2026-09-19T13:00:00Z',.001)),/modelruns/);
 assert.throws(()=>cumulativeTPInterval(old,record(run,'2026-09-19T13:00:00Z',.019)),/daalt/);
 assert.throws(()=>cumulativeTPInterval(old,record(run,'2026-09-19T14:00:00Z',.025)),/periode/);
 assert.ok(Number.isNaN(intervalRate(-2,1)));assert.ok(Number.isNaN(intervalRate(NaN,1)));
 assert.equal(intervalRate(-1e-8,1),0);
 assert.equal(cumulativeTPInterval(record(run,'2026-09-19T00:00:00Z',0),record(run,'2026-09-19T01:00:00Z',.001)).rateMmH,1);
 assert.throws(()=>precipitationPeriod(run,'2026-09-19T01:00:00Z',3),/periode/);
 const valid='2026-09-19T15:00:00Z';
 assert.notEqual(fileURL({reference_time:run},valid),fileURL({reference_time:'2026-09-18T12:00:00Z'},valid),'cache key includes run even at identical validity');
});
test('UTC duration survives local midnight and both DST transitions',()=>{
 for(const [start,end,expected] of [
 ['2026-09-19T21:00:00Z','2026-09-20T00:00:00Z',['19 sep','20 sep']],
 ['2026-03-29T00:00:00Z','2026-03-29T03:00:00Z',['29 mrt','29 mrt']],
 ['2026-10-25T00:00:00Z','2026-10-25T03:00:00Z',['25 okt','25 okt']],
 ]){
  const r=start.slice(0,10)+'T00:00:00Z';
  const result=cumulativeTPInterval(record(r,start,.003),record(r,end,.009));
  assert.ok(Math.abs(result.rateMmH-2)<1e-12);assert.equal(result.hours,3);
  assert.ok(fmt(result.start,{day:'numeric',month:'short'}).startsWith(expected[0]));
  assert.ok(fmt(result.end,{day:'numeric',month:'short'}).startsWith(expected[1]));
 }
});
test('rain and snow have an exact visibility threshold; no quantization halo or NaN color',()=>{
 for(const variable of ['precipitation','snowfall_water_equivalent']){
  for(const value of [-1,0,.01,.04762,.049,.049999,NaN,Infinity])assert.equal(precipitationColor(variable,value)[3],0);
  assert.equal(precipitationColor(variable,.05)[3],240,'the lowest class starts exactly at 0.05 mm/h');
 }
 assert.deepEqual(precipitationColor('precipitation',1),[55,176,248,240]);
 assert.deepEqual(precipitationColor('precipitation',4),[31,121,221,240]);
 assert.deepEqual(precipitationColor('precipitation',30),[241,52,42,240]);
 assert.deepEqual(precipitationColor('precipitation',100),[241,52,42,240]);
});
test('rain and snow use flat classes: one colour per band, a hard edge at every class boundary',()=>{
 const classes={precipitation:[.05,.15,.3,.6,1,2,4,8,16,30],snowfall_water_equivalent:[.05,.1,.2,.5,1,2,4,8]};
 for(const variable of ['precipitation','snowfall_water_equivalent']){
  const bounds=classes[variable];
  for(let i=0;i<bounds.length-1;i++){
   const lower=bounds[i],upper=bounds[i+1],inside=precipitationColor(variable,lower+(upper-lower)*.01);
   for(const f of [.25,.5,.75,1])assert.deepEqual(precipitationColor(variable,lower+(upper-lower)*f),inside,`${variable}: one colour from ${lower} to ${upper}`);
   // The top class is open-ended: everything above its lower bound keeps its colour.
   if(i<bounds.length-2)assert.notDeepEqual(precipitationColor(variable,upper*1.001),inside,`${variable}: new class above ${upper}`);
   else assert.deepEqual(precipitationColor(variable,upper*3),inside);
   assert.equal(inside[3],240,'every class has the same opacity');
  }
  // Actual renderer, with a small continuous field through the visibility
  // boundary: transparent on one side, the full lowest class on the other.
  const pixels=renderTile({variable,data:{values:[]},grid:{getInterpolatedValue:(_v,_lat,lon)=>.05+(lon-8.4)*.002}},{z:6,x:33,y:21});
  const alphas=new Set();let steps=0;
  for(let x=0;x<256;x++){alphas.add(pixels[x*4+3]);if(x&&pixels[x*4+3]!==pixels[(x-1)*4+3])steps++;}
  assert.deepEqual([...alphas].sort((a,b)=>a-b),[0,240],'no half-transparent halo');
  assert.equal(steps,1,'exactly one hard edge');
 }
});
test('each legend tick has exactly the same value and RGBA as an actual map pixel',()=>{
 const coords={z:6,x:33,y:21};
 for(const variable of ['precipitation','snowfall_water_equivalent']){
  const legend=precipitationLegend(variable);
  for(let i=0;i<legend.values.length;i++){
   const value=legend.values[i],stop=legend.stops.find(s=>s.value===value);
   assert.equal(stop.percent,i*25);
   const pixels=renderTile({variable,data:{values:[]},grid:{getInterpolatedValue:()=>value}},coords);
   assert.deepEqual([...pixels.slice(0,4)],stop.rgba);
  }
 }
 const below=renderTile({variable:'precipitation',data:{values:[]},grid:{getInterpolatedValue:()=>.049}},coords);
 assert.ok(below.every(v=>v===0));
});
test('total precipitation never adds snow or convective precipitation again',()=>{
 const tp={values:Float32Array.of(9)},sf={values:Float32Array.of(3)};
 normalizeFieldData(tp,'precipitation',3);normalizeFieldData(sf,'snowfall_water_equivalent',3);
 assert.equal(tp.values[0],3);assert.equal(sf.values[0],1);assert.equal(tp.values[0]*3,9);
});

test('recorded independent GRIB observations: two runs, wet/dry and 3/6h match same-grid OM within its 0.1 mm quantization',async()=>{
 const {readFile}=await import('node:fs/promises');
 const fixture=JSON.parse(await readFile(new URL('./precipitation-audit/reference-intervals.json',import.meta.url)));
 let wet=0,dry=0;
 for(const interval of fixture.intervals)for(const p of interval.samples){
  const valid=lead=>new Date(Date.parse(interval.run)+lead*3600000).toISOString();
  const result=cumulativeTPInterval(record(interval.run,valid(interval.startLead),p.previousCumulativeMetres),record(interval.run,valid(interval.endLead),p.cumulativeMetres));
  assert.equal(result.hours,interval.hours);
  assert.ok(Math.abs(result.amountMm-p.regularOMIntervalMm)<=.051,`${interval.run} ${p.name}`);
  assert.ok(Math.abs(result.amountMm-p.convertedIntervalMm)<1e-12);
  if(result.amountMm>0)wet++;else dry++;
 }
 assert.ok(wet>10&&dry>10);
});

test('recorded native point API matches OM at the SAME grid cell, run and backward interval',async()=>{
 const {readFile}=await import('node:fs/promises');
 const fixture=JSON.parse(await readFile(new URL('./precipitation-audit/pinned-api-comparison.json',import.meta.url)));
 for(const frame of fixture.results)for(const p of frame.samples){
  assert.ok(Math.abs(p.apiIntervalSumMm-p.omNodeIntervalMm)<=.0051*frame.hours);
  assert.ok(Math.abs(intervalRate(p.omNodeIntervalMm,frame.hours)-p.convertedNodeRate)<1e-7);
 }
 assert.equal(fixture.results.length,6);assert.ok(fixture.components.checked>2000);
});

test('light and moderate rain stay cool coloured; warm colours are reserved for higher rates',()=>{
 for(const value of [.1,.3,.6,1,2,4,8]){
  const [r,g,b]=precipitationColor('precipitation',value);
  assert.ok(b>r&&b>g,`${value} mm/h remains a blue/cyan shade`);
 }
 const [r,g,b]=precipitationColor('precipitation',16);
 assert.ok(r>b&&g>b,'16 mm/h is visibly yellow');
});
