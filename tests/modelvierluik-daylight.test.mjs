import {test} from 'node:test';
import assert from 'node:assert/strict';
import {daylightMarks} from '../vierluik/daylight.js';
const marks=(...dates)=>daylightMarks(dates.map(Date.parse));
test('Winterdag in De Bilt, inclusief de nacht voor en na',()=>{
 const points=marks('2026-12-19T00:00Z','2026-12-20T00:00Z');
 assert.deepEqual(points.map(p=>p.kind),['night','day','night','midnight']);
 assert.ok(points[1].percent*24/100>7.5&&points[1].percent*24/100<8);
 assert.ok(points[2].percent*24/100>15&&points[2].percent*24/100<15.75);
 assert.equal(Math.round(points[3].percent*1440/100),23*60);
});
test('Zomer, ongelijke stappen en lokale middernacht',()=>{
 const points=marks('2026-06-21T18:00Z','2026-06-21T21:00Z','2026-06-21T23:00Z');
 assert.equal(points[0].kind,'day');
 assert.equal(points.at(-1).percent,75);
});
test('De klokwissel geeft geen extra middernacht',()=>{
 for(const [date,hours] of [['2026-03-28T22:00Z',23],['2026-10-24T21:00Z',25]]){
   const start=Date.parse(date);
   const points=daylightMarks([start,start+27*3600000]).filter(p=>p.kind==='midnight');
   assert.equal(points.length,2);
   assert.equal(Math.round((points[1].percent-points[0].percent)*27/100),hours);
 }
 assert.deepEqual(daylightMarks([0]),[]);
});
