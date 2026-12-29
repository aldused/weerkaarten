import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {QUARTER,quarterFeed,quarterTimes,sourceTime,leadText} from '../vierluik/quarter.js';
import {HOUR,validateFeed} from '../vierluik/forecast-core.js';
const run=Date.parse('2026-12-29T04:00Z'),iso=t=>new Date(t).toISOString();
const meta=()=>({model:'ICON-D2-RUC',run_utc:'2026-12-29T04:00Z',interval_minutes:15,
 tijden_utc:Array.from({length:56},(_,i)=>iso(run+(i+1)*QUARTER)),
 grid:{n_lat:351,n_lon:541,lat_min:49,lat_max:56,lon_min:.5,lon_max:11.3},
 parameters:{neerslag:{file:'icond2ruc_kwartier_2026122904.bin',components:1,scale:16,power:2}}});
const url='https://harmonie-data.weerlab.nl/',feed=(m=meta(),now=run+HOUR)=>quarterFeed('icond2ruc',m,'"a"',url,now);
const hourly=(key,n=60)=>({schema:1,key,runs:[{id:'2026122900',time:iso(run-4*HOUR),steps:Array.from({length:n},(_,i)=>({lead:i+1,valid:iso(run+(i-3)*HOUR)}))}]});

test('56 quarters pass the feed check with exact end times',()=>{
 const f=validateFeed(feed(),'icond2ruc'),s=f.runs[0].steps;
 assert.equal(s.length,56);assert.equal(s[0].lead,.25);assert.equal(s[0].valid,'2026-12-29T04:15:00.000Z');assert.equal(s.at(-1).lead,14);
});
test('quarter leads stay forbidden for ordinary models',()=>{
 assert.throws(()=>validateFeed({...feed(),quarter:false},'icond2ruc'));
});
test('a shifted, old, foreign or incomplete source is refused',()=>{
 const shifted=meta();shifted.tijden_utc[3]=shifted.tijden_utc[4];assert.throws(()=>feed(shifted));
 const other=meta();other.parameters.neerslag.file='icond2ruc_kwartier_2026122903.bin';assert.throws(()=>feed(other));
 assert.throws(()=>feed(meta(),run+15*HOUR));assert.throws(()=>quarterFeed('icond2ruc',meta(),undefined,url,run));
 assert.throws(()=>feed({...meta(),model:'ICON-D2'}));
});
test('other models show the hour that contains the quarter',()=>{
 const at=m=>run+3*HOUR+m*60000;
 for(const m of [15,30,45,60])assert.equal(sourceTime({},at(m)),at(60));
 assert.equal(sourceTime({quarter:true},at(15)),at(15));
});
const d2=(m={})=>quarterFeed('icond2',{...meta(),model:'ICON-D2',run_utc:'2026-12-29T03:00Z',tijden_utc:Array.from({length:192},(_,i)=>iso(run-HOUR+(i+1)*QUARTER)),
 parameters:{neerslag:{file:'icond2_kwartier_2026122903.bin',components:1,scale:16,power:2}},...m},'"b"',url,run);
test('ICON-D2 has 192 quarters and never passes for ICON-RUC',()=>{
 const f=validateFeed(d2(),'icond2');assert.equal(f.runs[0].steps.length,192);assert.equal(f.runs[0].steps.at(-1).lead,48);
 assert.throws(()=>d2({model:'ICON-D2-RUC'}));assert.throws(()=>quarterFeed('icond2',meta(),'"a"',url,run));assert.throws(()=>quarterFeed('harmonie',meta(),'"a"',url,run));
});
test('quarters run on while two models can be compared',()=>{
 const c={icond2ruc:feed(),icond2:d2(),harmonie:hourly('harmonie')};
 assert.equal(quarterTimes(c,['icond2ruc','icond2'],run).at(-1),run+14*HOUR);
 assert.equal(quarterTimes(c,['icond2ruc','icond2','harmonie'],run).at(-1),run+47*HOUR);
 assert.equal(quarterTimes(c,['icond2'],run).at(-1),run+47*HOUR);
 assert.equal(quarterTimes(c,['icond2ruc'],run).at(-1),run+14*HOUR);
});
test('the timeline follows the quarters that lie ahead',()=>{
 const now=run+2*HOUR+20*60000,c={icond2ruc:feed(),harmonie:hourly('harmonie')};
 const all=quarterTimes(c,['harmonie','icond2ruc'],now);
 assert.equal(all[0],run+2*HOUR+QUARTER);assert.equal(all.at(-1),run+14*HOUR);
});
test('without a quarter source the timeline is hourly',()=>{
 const c={icond2ruc:hourly('icond2ruc'),harmonie:hourly('harmonie')};
 assert.ok(quarterTimes(c,['harmonie','icond2ruc'],run).every(t=>t%HOUR===0));
});
test('lead time names the quarter',()=>{
 assert.equal(leadText(2*HOUR),'+2u');assert.equal(leadText(2*HOUR+QUARTER),'+2u15');assert.equal(leadText(QUARTER),'+0u15');
});
test('maps carry no place names',()=>{
 assert.doesNotMatch(readFileSync(new URL('../vierluik/map.html',import.meta.url),'utf8'),/placeNames|namePlaces/);
});
