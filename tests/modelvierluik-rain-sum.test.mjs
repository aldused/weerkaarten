import test from 'node:test';
import assert from 'node:assert/strict';
import {rainWindow,differenceRain,rainSumLevels,rainSumColors} from '../vierluik/rain-sum.js';

const t=Date.parse('2026-12-10T00:00Z'), h=3600000;
const steps=Array.from({length:31},(_,i)=>({lead:i,valid:new Date(t+i*h).toISOString()}));
function run(list){return {time:steps[0].valid,steps:list,byTime:new Map(list.map((s,i)=>[Date.parse(s.valid),i]))};}
test('6, 12 and 24 hours end at the selected valid hour, not model start',()=>{
 for(const hours of [6,12,24]){
   const plan=rainWindow(run(steps),t+30*h,hours);
   assert.equal(plan.endStep.lead,30);
   assert.equal(plan.startStep.lead,30-hours);
   assert.equal(plan.fromRunStart,false);
 }
});
test('too recent a run, missing start and missing end do not return a partial period',()=>{
 assert.equal(rainWindow(run(steps),t+5*h,6),null);
 assert.equal(rainWindow(run(steps.filter(s=>s.lead!==18)),t+30*h,12),null);
 assert.equal(rainWindow(run(steps),t+31*h,12),null);
 assert.equal(rainWindow(run(steps),t+30*h,0),null);
});
test('model start may be implicit zero; estimated endpoints are flagged',()=>{
 const list=steps.slice(1).map(s=>s.lead===12?{...s,interpolation:true}:s);
 assert.deepEqual(rainWindow(run(list),t+12*h,12),{startStep:undefined,endStep:list[11],fromRunStart:true,estimated:true});
});
test('missing and non-monotone pixels stay missing, not dry',()=>{
 const a=new Float32Array([5,2,NaN,8,7]), b=new Float32Array([2,4,0,NaN,7]);
 assert.deepEqual([...differenceRain(a,b,false)],[3,NaN,NaN,NaN,0]);
 assert.deepEqual([...differenceRain(a,null,true)],[5,2,NaN,8,7]);
 assert.equal(differenceRain(a,null,false),null);
 assert.equal(differenceRain(b.slice(0,1),a,false),null);
 assert.equal(differenceRain(new Float32Array([NaN]),null,true),null);
 assert.equal(rainSumColors.length,rainSumLevels.length);
});