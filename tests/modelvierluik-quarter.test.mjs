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
const url='https://harmonie-data.weerlab.nl/',feed=(m=meta(),now=run+HOUR)=>quarterFeed(m,'"a"',url,now);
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
 assert.throws(()=>feed(meta(),run+15*HOUR));assert.throws(()=>quarterFeed(meta(),undefined,url,run));
 assert.throws(()=>feed({...meta(),model:'ICON-D2'}));
});
test('other models show the hour that contains the quarter',()=>{
 const at=m=>run+3*HOUR+m*60000;
 for(const m of [15,30,45,60])assert.equal(sourceTime({},at(m)),at(60));
 assert.equal(sourceTime({quarter:true},at(15)),at(15));
});
test('shared quarters need the containing hour in every other model',()=>{
 const now=run+2*HOUR+20*60000,c={icond2ruc:feed(),harmonie:hourly('harmonie'),icond2:hourly('icond2',8)};
 const all=quarterTimes(c,['harmonie','icond2ruc'],'common',now);
 assert.equal(all[0],run+2*HOUR+QUARTER);assert.equal(all.at(-1),run+14*HOUR);
 assert.equal(quarterTimes(c,['icond2','icond2ruc'],'common',now).at(-1),run+4*HOUR);
 assert.equal(quarterTimes(c,['icond2','icond2ruc'],'all',now).at(-1),run+14*HOUR);
 assert.equal(quarterTimes(c,['icond2ruc','icond2ruc'],'common',now).length,all.length);
});
test('without a quarter source the timeline is hourly',()=>{
 const c={icond2ruc:hourly('icond2ruc'),harmonie:hourly('harmonie')};
 assert.ok(quarterTimes(c,['harmonie','icond2ruc'],'common',run).every(t=>t%HOUR===0));
});
test('lead time names the quarter',()=>{
 assert.equal(leadText(2*HOUR),'+2u');assert.equal(leadText(2*HOUR+QUARTER),'+2u15');assert.equal(leadText(QUARTER),'+0u15');
});
test('maps carry no place names',()=>{
 assert.doesNotMatch(readFileSync(new URL('../vierluik/map.html',import.meta.url),'utf8'),/placeNames|namePlaces/);
});
