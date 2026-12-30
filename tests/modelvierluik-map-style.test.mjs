import test from 'node:test';
import assert from 'node:assert/strict';
import {gridSpots} from '../vierluik/grid-values.js';
import {nlDetail} from '../vierluik/nl-detail.js';
import {intensityScale,accumulationScale} from '../vierluik/rain-scale.js';
import {radarScale,dbzFromRate,estimateReflectivity} from '../vierluik/radar-reflectivity.js';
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
test('radar follows the colours and conversion of the source map',()=>{
 for(const [rate,dbz] of [[1,28],[10,47.1],[.1,8.9]]){assert.ok(Math.abs(dbzFromRate(rate)-dbz)<.01);assert.ok(Math.abs(estimateReflectivity([rate])[0]-dbz)<.01);}
 for(const [dbz,hex] of [[0,'#ccd1d8'],[20,'#2e8b58'],[40,'#f2d23a'],[50,'#e5492f'],[60,'#d14bd0']])near(radarScale.color(dbz),rgb(hex),1,dbz);
 near(radarScale.color(-40),radarScale.color(-10),0,-40);near(radarScale.color(90),radarScale.color(75),0,90);
 assert.equal(radarScale.alpha(-10),0);assert.equal(radarScale.alpha(1),255);assert.equal(radarScale.alpha(0,'column'),0);assert.equal(radarScale.alpha(6,'column'),255);assert.ok(radarScale.alpha(-5)>90&&radarScale.alpha(-5)<140);
 assert.equal(radarScale.legend.length,85);assert.deepEqual(radarScale.ticks.filter(Boolean),['0','20','40','60']);
 const [dry,missing]=estimateReflectivity([0,NaN]);assert.ok(dry<radarScale.min);assert.ok(Number.isNaN(missing));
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
