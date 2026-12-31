import test from 'node:test';
import assert from 'node:assert/strict';
import {regionNames,zhGeometry,zhBounds,regionBounds,regionHome,regionalMapScale,regionalCentre,validRegion} from '../vierluik/regions.js';
const horizontal=Math.cos(52.1*Math.PI/180);
test('Zuid-Holland outline and extent use all original provincial vertices',()=>{
 const points=[];function collect(v){if(typeof v[0]==='number')points.push(v);else v.forEach(collect)}collect(zhGeometry.coordinates);
 assert.ok(points.length>=300);
 assert.deepEqual(zhBounds,{west:Math.min(...points.map(p=>p[0])),east:Math.max(...points.map(p=>p[0])),south:Math.min(...points.map(p=>p[1])),north:Math.max(...points.map(p=>p[1]))});
 assert.equal(regionNames.zh,'Zuid-Holland');assert.equal(validRegion('made-up'),'benelux');
});
test('Every pane shape fits all of Zuid-Holland, with coast and model heading clear',()=>{
 for(const [width,height,header] of [[230,550,42],[480,225,42],[720,380,42],[980,700,0],[360,500,0],[160,190,42],[980,350,42]]){
  const pane={width,height,horizontal,header};const scale=regionalMapScale(1,pane,'zh');const c=regionalCentre(regionHome('zh'),{...pane,scale},'zh');
  const top=c.lat+height/2/scale-(header?Math.min(header+32,height*.28):0)/scale;
  const bottom=c.lat-height/2/scale,west=c.lon-width/2/(scale*horizontal),east=c.lon+width/2/(scale*horizontal);
  assert.ok(west<=zhBounds.west&&east>=zhBounds.east&&top>=zhBounds.north&&bottom<=zhBounds.south,JSON.stringify({pane,west,east,top,bottom}));
  assert.equal(regionalMapScale(2,pane,'zh'),scale*2);
 }
 assert.equal(regionalMapScale(1,{width:500,height:300,horizontal},'benelux'),null);
});
