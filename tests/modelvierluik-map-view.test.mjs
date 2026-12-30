import test from 'node:test';
import assert from 'node:assert/strict';
import {HOME,homeLat,mapScale,shownCentre,behindHeader} from '../vierluik/map-view.js';

const limits={west:.55,east:11.24,north:55.95,south:49.04},horizontal=Math.cos(52*Math.PI/180);
const view=(want,width,height,header=0)=>{
 const pane={width,height,horizontal,limits,header},scale=mapScale(1,pane),c=shownCentre(want,{...pane,scale});
 return {...c,south:c.lat-height/2/scale,north:c.lat+height/2/scale-header/scale,west:c.lon-width/2/(scale*horizontal),east:c.lon+width/2/(scale*horizontal)};
};
test('The whole Netherlands is in view in every pane shape, Limburg included',()=>{
 for(const [w,h,header] of [[990,515,0],[986,592,0],[1386,597,0],[1900,850,0],[950,440,42],[495,300,42],[700,380,42],[470,920,42],[245,560,42],[390,600,42],[950,850,0],[900,900,0]]){
  const v=view(HOME,w,h,header);
  assert.ok(v.south<=50.75,`${w}x${h} zuid ${v.south}`);assert.ok(v.north>=53.5,`${w}x${h} noord ${v.north}`);
  assert.ok(v.west<=3.36&&v.east>=7.2,`${w}x${h} ${v.west} ${v.east}`);
 }
});
test('No pane shows area without data',()=>{
 for(const [w,h] of [[990,515],[470,920],[950,440],[300,900]]){
  const v=view(HOME,w,h);
  assert.ok(v.south>=limits.south-1e-6&&v.north<=limits.north+1e-6&&v.west>=limits.west-1e-6&&v.east<=limits.east+1e-6,`${w}x${h}`);
 }
});
test('A chosen centre is kept, apart from the edge of the data',()=>{
 const v=view({lat:51.9,lon:5.5},990,515);assert.equal(v.lat,51.9);assert.ok(v.lon>5&&v.lon<6.5);
 assert.equal(homeLat(900,130),HOME.lat);
});
test('Numbers avoid the header, but not the free map beside it',()=>{
 assert.equal(behindHeader(600,60,42,false),true);assert.equal(behindHeader(600,60,42,true),false);
 assert.equal(behindHeader(200,60,42,true),true);assert.equal(behindHeader(600,60),false);assert.equal(behindHeader(600,120,42),false);
});
