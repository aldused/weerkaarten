import test from 'node:test';
import assert from 'node:assert/strict';
import {smoothScale,smoothSwatches} from '../vierluik/smooth-scale.js';
import {gridSpots} from '../vierluik/grid-values.js';
import {nlDetail} from '../vierluik/nl-detail.js';
import {rainRateLevels,rainRateColors} from '../vierluik/rain-render.js';
import {momentLevels,momentColors} from '../vierluik/rain-moment.js';
import {rainSumScale} from '../vierluik/rain-sum.js';
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const scales=[[rainRateLevels,rainRateColors],[momentLevels,momentColors],...[1,3,24].map(h=>{const s=rainSumScale(h);return [s.levels,s.colors];})];
test('every class starts close to its legend colour and no shade turns green',()=>{
 for(const [levels,colors] of scales){
  const s=smoothScale(levels,colors);
  levels.forEach((v,i)=>{if(v>0){const got=s.color(v*1.03),want=rgb(colors[i]);assert.ok(got.every((c,j)=>Math.abs(c-want[j])<34),`${v}: ${got} / ${want}`);}});
  for(let v=levels.find(x=>x>0);v<levels.at(-1)*2;v*=1.01){const [r,g,b]=s.color(v);assert.ok(!(g>r+4&&g>b+4),`${v}: ${r},${g},${b}`);}
 }
});
test('the legend keeps a hard edge between blue and yellow',()=>{
 const swatches=smoothSwatches(rainRateColors),yellow=rainRateLevels.indexOf(5);
 assert.equal(swatches[yellow-1],rainRateColors[yellow-1]);assert.match(swatches[0],/gradient/);assert.equal(swatches.length,rainRateColors.length);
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
