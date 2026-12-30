import test from 'node:test';
import assert from 'node:assert/strict';
import {SIZES,FPS,videoTimes,videoSeconds} from '../vierluik/video.js';
import {HOME,mapScale,shownCentre} from '../vierluik/map-view.js';

const H=36e5,times=Array.from({length:61},(_,i)=>i*H);
test('period starts at the chosen hour and includes both ends',()=>{
  assert.deepEqual(videoTimes(times,10*H,24),times.slice(10,35));
  assert.deepEqual(videoTimes(times,50*H,24),times.slice(50));
  assert.deepEqual(videoTimes(times,5*H,0),times.slice(5));
});
test('every size is 16:9 and every speed uses whole video frames',()=>{
  for(const {width,height} of Object.values(SIZES))assert.equal(width*9,height*16);
  for(const speed of [2,4,6])assert.equal(FPS%speed,0);
  assert.equal(videoSeconds(25,4),7.75);
});
test('the video map is filled with model data on both sides, with all of the Netherlands',()=>{
  const horizontal=Math.cos(52.1*Math.PI/180),limits={west:.55,east:11.24,north:55.95,south:49.04};
  const pane={width:1280,height:576,horizontal,limits,fill:true},scale=mapScale(1,pane);
  const {lon,lat}=shownCentre(HOME,{...pane,scale});
  assert.ok(lon-640/(scale*horizontal)>=limits.west-1e-6&&lon+640/(scale*horizontal)<=limits.east+1e-6);
  assert.ok(lat+288/scale>53.56,'Rottumerplaat');assert.ok(lat-288/scale<50.75,'Vaals');
});
