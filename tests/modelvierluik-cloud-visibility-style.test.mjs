import test from 'node:test';
import assert from 'node:assert/strict';
import {visibilityScale,shortMeters,logField,lightNumber} from '../vierluik/visibility-labels.js';
import {cloudBaseScale,cloudBaseLevels} from '../vierluik/cloud-base.js';
import {cloudVeilAlpha,cloudVeilLegend} from '../vierluik/clouds.js';
import {baseMaps,baseMapFor} from '../vierluik/base-map.js';
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const near=(a,b,d,label)=>assert.ok(a.every((c,i)=>Math.abs(c-b[i])<=d),`${label}: ${a} / ${b}`);
test('visibility equals the measured colours, from fog to clear',()=>{
 for(const [v,hex] of visibilityScale.stops)near(visibilityScale.color(v),rgb(hex),4,v);
 near(visibilityScale.color(0),rgb('#2b0b5b'),0,0);near(visibilityScale.color(50000),rgb('#f2f4f5'),0,50000);
 assert.equal(visibilityScale.ticks.length,9);assert.equal(visibilityScale.legend.length,128);
});
test('cloud base: red is very low, ordinary stratus yellow, fair-weather cloud green',()=>{
 assert.deepEqual(cloudBaseLevels,[30,50,100,200,500,1000,2000,6000]);
 for(const [v,hex] of cloudBaseScale.stops)near(cloudBaseScale.color(v),rgb(hex),4,v);
 near(cloudBaseScale.color(0),rgb('#2b0b5b'),0,0);near(cloudBaseScale.color(9000),rgb('#eff4fa'),1,9000);
 const [low,stratus,cumulus]=[120,450,1500].map(cloudBaseScale.color);
 assert.ok(low[0]>150&&low[1]<80);assert.ok(stratus[0]>200&&stratus[1]>180);assert.ok(cumulus[1]>cumulus[0]&&cumulus[1]>cumulus[2]);
 assert.equal(cloudBaseScale.legend.length,(cloudBaseLevels.length-1)*16);
});
test('short numbers never confuse metres and kilometres',()=>{
 assert.deepEqual([0,447,994,996,1000,8140,9940,9960,13400,50000].map(shortMeters),['0','450','990','1,0k','1,0k','8,1k','9,9k','10k','13k','50k']);
 assert.equal(shortMeters(NaN),'');assert.equal(shortMeters(-1),'');
});
test('blending on a logarithmic scale keeps missing values missing',()=>{
 const f=logField(Float32Array.from([0,1000,NaN,-1]));
 assert.equal(Math.round(Math.exp(f[0])),10);assert.equal(Math.round(Math.exp(f[1])),1000);assert.ok(Number.isNaN(f[2])&&Number.isNaN(f[3]));
});
test('a cloud layer is white over green land and dark sea; missing is not clear',()=>{
 assert.equal(cloudVeilAlpha(0),0);assert.equal(cloudVeilAlpha(100),241);assert.ok(Number.isNaN(cloudVeilAlpha(NaN)));
 for(const [cover,alpha] of [[25,.33],[50,.57],[65,.72],[85,.88]])assert.ok(Math.abs(cloudVeilAlpha(cover)/255/.945-alpha)<.02);
 const over=(ground,cover)=>rgb(ground).map(v=>Math.round(v+(255-v)*cloudVeilAlpha(cover)/255));
 near(over(baseMaps.veil.land,100),rgb('#f6f7f5'),2,'land');near(over(baseMaps.veil.sea,100),rgb('#f2f3f6'),3,'zee');
 assert.equal(cloudVeilLegend.length,40);
 for(const layer of ['cloudTotal','cloudLowFirst','cloudHigh','cloudMiddle','cloudLow'])assert.equal(baseMapFor(layer),baseMaps.veil);
 assert.notEqual(baseMapFor('clouds'),baseMaps.veil);
});
test('numbers in dark fog are white, elsewhere dark; missing is never white',()=>{
 assert.deepEqual([0,120,760,910,5000,NaN].map(lightNumber),[true,true,true,false,false,false]);
});
