import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {momentLevels,momentColors,momentTicks,momentFields,rateFromReflectivity,momentMissing,momentFailed} from '../vierluik/rain-moment.js';
import {estimateReflectivity} from '../vierluik/radar-reflectivity.js';
import {readCatalog} from '../vierluik/data-source.js';

test('Rate survives the dBZ detour within the 1/3 dB source step',()=>{
 const source=[.05,.1,.3,1,2,5,10,20,50];
 const stored=estimateReflectivity(source).map(v=>Math.round(v*3)/3);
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
test('Scale has one colour and tick per ascending class',()=>{
 assert.equal(momentLevels.length,momentColors.length);assert.equal(momentTicks.length,momentLevels.length);
 assert.ok(momentLevels.every((v,i)=>!i||v>momentLevels[i-1]));
});
test('Other models and a failed source get a labelled empty panel, never an hourly sum',async()=>{
 const original=globalThis.fetch,asked=[];
 globalThis.fetch=async url=>{asked.push(String(url));
  return String(url).includes('runs.json')?{ok:true,json:async()=>({schema:1,runs:[{steps:[]}]})}:{ok:false,json:async()=>({})};};
 try{
  const ecmwf=await readCatalog('ecmwf','rainNow');assert.equal(ecmwf.momentUnavailable,momentMissing);
  const h46=await readCatalog('harmonie46','rainNow');assert.equal(h46.momentUnavailable,momentFailed);
  assert.ok(asked.every(u=>!/neerslag|cumul/.test(u)));
 }finally{globalThis.fetch=original;}
});
test('Layer is registered in every place that needs it',()=>{
 const read=f=>readFileSync(new URL('../vierluik/'+f,import.meta.url),'utf8');
 assert.match(read('index.html'),/data-quick="rainNow"/);assert.match(read('index.html'),/value="rainNow"/);
 assert.match(read('tab-identity.js'),/rainNow:/);assert.match(read('app.js'),/case 'rainNow'/);assert.match(read('map.html'),/layer==='rainNow'/);
});
test('Rain layers share one blue-to-yellow order without green',async()=>{
 const {rainRateLevels,rainRateColors}=await import('../vierluik/rain-render.js');
 const {radarLevels,radarColors}=await import('../vierluik/radar-reflectivity.js');
 const {rainSumColors}=await import('../vierluik/rain-sum.js');
 // The same rate has the same colour in the hourly sum and at the moment.
 for(const v of [.05,.1,.3,.5,1,2,5,10,20])assert.equal(rainRateColors[rainRateLevels.indexOf(v)],momentColors[momentLevels.indexOf(v)]);
 assert.equal(rainRateLevels.length,rainRateColors.length);
 assert.equal(radarColors[radarLevels.indexOf(36)],momentColors[momentLevels.indexOf(5)]);
 for(const hex of [...rainRateColors,...radarColors,...rainSumColors,...momentColors]){
  const [r,g,b]=hex.slice(1).match(/../g).map(x=>parseInt(x,16));
  assert.ok(!(g>r+8&&g>b+8),hex+' is green');
 }
});
