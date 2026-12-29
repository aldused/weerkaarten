import test from 'node:test';
import assert from 'node:assert/strict';
import {gridSpots} from '../vierluik/grid-values.js';
import {nlDetail} from '../vierluik/nl-detail.js';
import {intensityScale,accumulationScale} from '../vierluik/rain-scale.js';
import {radarScale,rateFromDbz,estimateReflectivity} from '../vierluik/radar-reflectivity.js';
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const near=(a,b,d,label)=>assert.ok(a.every((c,i)=>Math.abs(c-b[i])<=d),`${label}: ${a} / ${b}`);
test('map colours equal the measured colour at every stop',()=>{
 for(const scale of [intensityScale,accumulationScale])for(const [v,hex] of scale.stops)near(scale.color(v),rgb(hex),3,v);
 // Values outside the scale keep the end colours.
 near(accumulationScale.color(900),rgb('#e7c3ff'),0,900);near(intensityScale.color(250),rgb('#b02fd7'),0,250);
});
test('intensity and accumulation are two different scales',()=>{
 assert.deepEqual(intensityScale.ticks,['0,1','0,2','0,5','1','2','5','10','20','50','100']);
 assert.deepEqual(accumulationScale.ticks,['0,1','0,2','0,5','1','2','5','10','20','50','100','200','400']);
 near(intensityScale.color(2),[31,158,106],3,'2 mm/h');near(accumulationScale.color(2),[53,148,191],3,'2 mm');
});
test('halfway between two ticks the legend and the map show the logarithmic middle',()=>{
 for(const scale of [intensityScale,accumulationScale]){
  const values=scale.ticks.map(t=>Number(t.replace(',','.')));
  assert.equal(scale.legend.length,(values.length-1)*16);
  values.slice(1).forEach((next,k)=>near(scale.legend[k*16+8].match(/\d+/g).slice(0,3).map(Number),scale.color(Math.sqrt(values[k]*next)*(next/values[k])**(1/32)),3,next));
 }
});
test('radar has the colour of the rain rate it stands for',()=>{
 for(const rate of [.1,.2,.5,1,2,5,10,20,50,100]){
  const [dbz]=estimateReflectivity([rate]);
  near(radarScale.color(dbz),intensityScale.color(rate),3,dbz);assert.ok(Math.abs(rateFromDbz(dbz)-rate)<rate*1e-3);
 }
 assert.deepEqual(radarScale.ticks,['7','15','23','31','39','47','55+']);assert.equal(radarScale.legend.length,96);
 near(radarScale.color(70),intensityScale.color(100),0,70);
});
test('numbers stay on the same geographic places at every size',()=>{
 const spots=gridSpots({west:0,north:56,east:11,south:49},117,190,43,31);
 assert.ok(spots.length>100);const xs=[...new Set(spots.map(s=>s[0]))];
 assert.ok((xs[1]-xs[0])*117>=43);assert.ok(spots.every(([x,y])=>x>=0&&x<=11&&y>=49&&y<=56));
});
test('the Dutch coast is detailed',()=>{
 let n=0;for(const line of nlDetail.coast[0].coordinates)for(const [x,y] of line)if(x>3.3&&x<7.25&&y>51.2&&y<53.6)n++;
 assert.ok(n>1500,String(n)); // the coarse map had about 300 points here
});
