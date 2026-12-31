import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {meanWindMsTicks,meanWindTicks,meanWindDisplay,meanWindUnitLabel,meanWindMenuValue,meanWindMenuUnit} from '../vierluik/wind-colors.js';
test('exact conversion from the existing km/u source to m/s',()=>{
 for(const [kmh,ms] of [[0,0],[18,5],[36,10],[54,15],[72,20],[108,30],[144,40]]){assert.equal(meanWindDisplay(kmh,'ms'),ms);assert.equal(meanWindDisplay(kmh,'kmh'),kmh);}
 assert.equal(meanWindDisplay(9,'ms'),2.5);
 assert.equal(meanWindTicks.length,meanWindMsTicks.length);
 assert.deepEqual(meanWindMsTicks,['0','6,9','13,9','20,8','27,8','34,7','≥41,7']);
});
test('all three wind presentations resolve to the one native wind layer',()=>{
 for(const unit of ['ms','kmh','bft'])assert.equal(meanWindMenuUnit(meanWindMenuValue(unit)),unit);
 assert.equal(meanWindMenuUnit('gust'),null);assert.equal(meanWindUnitLabel('ms'),'m/s');
 const html=readFileSync(new URL('../vierluik/index.html',import.meta.url),'utf8'),app=readFileSync(new URL('../vierluik/app.js',import.meta.url),'utf8'),map=readFileSync(new URL('../vierluik/map.html',import.meta.url),'utf8');
 for(const id of ['ws','wsMs','wsKmh'])assert.ok(html.includes('value="'+id+'"'));
 assert.match(app,/setMeanWindUnit\(unit\)/);assert.match(app,/setLayer\('ws'\)/);
 assert.match(app,/windMs:\$\('wind-style'\)\.value==='ms'/);
 assert.match(map,/meanWindDisplay\(x,'ms'\),1/);assert.match(map,/meanWindUnit\(\)==='ms'\?meanWindMsTicks:meanWindTicks/);
 assert.match(map,/windKmh','windMs','radarCells'/);
 assert.match(app,/saveTab\(\)/);
});
