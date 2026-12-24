import test from 'node:test';
import assert from 'node:assert/strict';
import {blendIFSFields,hourlyIFSFrames,usesIFSPeriod} from '../hourly-ifs.mjs';
import {HOUR} from '../core.mjs';

const native=[3,6,12].map(lead=>({time:lead*HOUR,hours:lead===12?6:3,url:`https://data/0p1/${lead}.bin`}));

test('IFS adds unique whole hours with an intact source bracket and native time blocks',()=>{
  const frames=hourlyIFSFrames(native,3*HOUR);
  assert.deepEqual(frames.map(frame=>frame.time/HOUR),[3,4,5,6,7,8,9,10,11,12]);
  assert.equal(new Set(frames.map(f=>f.url)).size,frames.length);
  const halfway=frames.find(f=>f.time===9*HOUR);
  assert.equal(halfway.between.fraction,.5);
  assert.equal(halfway.between.after,native[2]);
  assert.equal(halfway.hours,6);
  assert.equal(native[2].between,undefined);
  assert(usesIFSPeriod('precipitation')&&usesIFSPeriod('snowfall_water_equivalent')&&usesIFSPeriod('wind_gusts_10m'));
  assert(!usesIFSPeriod('precipitation_total'));
});

function field(values,plus={}){
  const array=n=>Float32Array.of(n), data={values:array(values),...plus};
  return {data,packed:{kind:'regular',grid:{n_lon:1,n_lat:1}}};
}

test('rain totals conserve endpoints, directions wrap, and missing condensate falls back',()=>{
  const frame=hourlyIFSFrames(native,9*HOUR)[0];
  const sum=blendIFSFields(field(4,{start:0,end:6*HOUR}),field(10,{start:0,end:12*HOUR}),frame,'precipitation_total').data;
  assert.equal(sum.values[0],7);
  assert.equal(sum.start,0);assert.equal(sum.end,9*HOUR);
  const wind=blendIFSFields(field(10,{directions:Float32Array.of(359)}),field(10,{directions:Float32Array.of(1)}),frame,'wind_u_component_10m').data;
  assert(wind.directions[0]<1||wind.directions[0]>359);
  assert(wind.values[0]>9.9&&wind.values[0]<=10);
  const clouds=blendIFSFields(field(40,{cloudLow:Float32Array.of(60)}),field(100,{cloudLow:Float32Array.of(80),cloudIceWater:Float32Array.of(.2)}),frame,'cloud_cover').data;
  assert.equal(clouds.cloudLow[0],70);
  assert.equal(clouds.cloudIceWater,undefined);
});
