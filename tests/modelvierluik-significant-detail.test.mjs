import test from 'node:test';
import assert from 'node:assert/strict';
import {combineSignificant,significantPeriodStep,significantShades,significantLevels,significantBand,significantColor} from '../vierluik/significant-detail.js';
import {significantCatalog} from '../vierluik/significant-catalog.js';
const g={lon0:1,lat0:2,dx:1,dy:-1,w:2,h:2};
const finer={lon0:0,lat0:2,dx:.5,dy:-.5,w:5,h:3};
const arr=a=>Float32Array.from(a);
test('Finer precipitation retains real rates, unknown phase outside standard coverage and no false dry',()=>{
 const base={rate:arr([.4,.4,0,2]),rain:arr([.4,.4,0,2]),precipKind:Uint8Array.from([1,2,0,5]),tcc:arr([0,20,50,100]),t2m:arr([1,2,3,4])};
 const rate=arr([.2,.3,.2,.3,NaN,0,.01,1,2,3,0,0,.2,0,1.2]);
 const clouds=arr(Array(15).fill(60));
 const f=combineSignificant(base,g,{grid:finer,fields:{rate,rainSourceHours:3}},{grid:finer,fields:{tcc:clouds}});
 assert.equal(f.significantGrid,finer);assert.deepEqual([...f.rate],[...rate]);
 assert.equal(f.precipKind[0],8);assert.equal(f.precipKind[2],1);assert.equal(f.precipKind[3],2);
 assert.equal(f.precipKind[4],0);assert.equal(f.precipKind[5],0);assert.equal(f.precipKind[6],0);
 assert.equal(f.precipKind[12],8);assert.equal(f.precipKind[14],5);
 assert.equal(f.tcc[0],60);assert.equal(f.tcc[2],0);assert.equal(f.cloudEstimateMask[0],1);assert.equal(f.cloudEstimateMask[2],0);
 assert.ok(Number.isNaN(f.t2m[0]));assert.equal(f.rainSourceHours,3);
});
test('Native total clouds are authoritative and no missing value becomes clear',()=>{
 const f=combineSignificant({rain:arr([0,0,0,NaN]),rate:arr([0,0,0,0]),tcc:arr([0,1,2,NaN])},g,null,{grid:g,total:true,fields:{tcc:arr([99,20,0,NaN])}});
 assert.equal(f.tcc[0],99);assert.equal(f.tcc[2],0);assert.ok(Number.isNaN(f.tcc[3]));assert.ok(Number.isNaN(f.rate[3]));assert.equal(f.cloudEstimate,false);
});
test('No precipitation source means missing, not dry; no fabricated winter phase',()=>{
 const f=combineSignificant({rate:arr([0,0,0,0]),tcc:arr([0,0,0,0])},g,null,null);
 assert.ok([...f.rate].every(Number.isNaN));
});
test('Significant scale keeps categories and clear distinct',()=>{
 assert.equal(significantLevels.length,15);assert.equal(significantBand(.05),0);assert.equal(significantBand(.1),1);assert.equal(significantBand(40),14);
 assert.equal(new Set(significantShades[1].map(x=>x.join(','))).size,15);
 assert.notDeepEqual(significantShades[1][10],significantShades[2][10]);
 assert.deepEqual(significantShades[8],significantShades[1]);
 // Measured blue up to 1 mm/h, and never greener than it is blue.
 assert.deepEqual(significantColor(1,1),[47,127,214]);assert.deepEqual(significantColor(1,.2),[163,209,242]);
 for(let v=.05;v<100;v*=1.1){const [r,gr,b]=significantColor(1,v);assert.ok(b>gr&&gr>r,`${v}`);}
 assert.deepEqual(significantColor(0,1),significantColor(1,1));
});
test('Only same-run supplemental data are admitted; base still works when either fails',async()=>{
 const mk=(id,updated)=>({schema:1,key:'harmonie',updated,grid:g,runs:[{id,time:id==='2026122601'?'2026-12-26T01:00Z':'2026-12-26T00:00Z',enc:{},steps:[{lead:1,valid:'2026-12-26T02:00Z',keys:['rain'],asset:'harmonie-'+id+'-00000000000000000000.json'}]}]});
 const base=mk('2026122601','b'),cloud=mk('2026122600','c'),rain=mk('2026122601','r');
 const f=await significantCatalog('harmonie',base,null,{rain:async()=>rain,cloud:async()=>cloud});
 assert.equal(f.significant.rain.updated,'r');assert.equal(f.significant.cloud,null);assert.equal(f.runs[0].id,'2026122601');
 const fallback=await significantCatalog('harmonie',base,null,{rain:async()=>{throw Error('offline')},cloud:async()=>{throw Error('offline')}});
 assert.deepEqual(fallback.significant,{rain:null,cloud:null,total:false});
});

test('IFS between hours uses the interval ending at the right source step, not an earlier interval',()=>{
 const left={lead:24},right={lead:27},step={lead:25,interpolation:{left,right,fraction:1/3}};
 assert.equal(significantPeriodStep(step,'ecmwf'),right);
 assert.equal(significantPeriodStep(right,'ecmwf'),right);
 assert.equal(significantPeriodStep(step,'harmonie'),step);
});
