const test=require('node:test');
const assert=require('node:assert/strict');
const {selectFrame,cellLines,stitch}=require('../wintersport-freezing-grid.js');
test('Nulgradencontour komt door interpolatie uit het modelrooster',()=>{
 assert.deepEqual(cellLines(0,0,100,200,200,100,150),[[[0,.5],[1,.5]]]);
 assert.deepEqual(cellLines(0,0,0,200,200,100,150),[]);
 assert.deepEqual(cellLines(0,0,100,100,100,100,150),[]);
 assert.equal(cellLines(0,0,100,200,100,200,150).length,2);
});
test('Aangrenzende rastersegmenten worden één lijn',()=>{
 assert.deepEqual(stitch([[[0,.5],[1,.5]],[[1,.5],[2,.5]]]),[[[0,.5],[1,.5],[2,.5]]]);
});
test('Alleen dezelfde run, hoogte-eenheid en geldigheid kunnen worden gebruikt',()=>{
 const run='2026-12-16T00:00Z',stamp=Date.parse('2026-12-16T15:00Z'), key='2026121600';
 const m={run:key,run_time:run,grid:{type:'latlon',nx:1851,ny:781,lon0:-90,lat0:86,dlon:.1,dlat:-.1},enc:{frz:{kind:'linear',unit:'m',scale:25,offset:0}},steps:{15:{valid:'2026-12-16T15:00Z',layers:{frz:12218}}}};
 assert.equal(selectFrame(m,key,run,stamp).subdir,'015');
 assert.throws(()=>selectFrame(m,key,run,stamp+1000*60*60));
 assert.throws(()=>selectFrame(m,key,'2026-12-15T12:00Z',stamp));
});
