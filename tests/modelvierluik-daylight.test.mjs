import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sunTimes,hourLight} from '../vierluik/daylight.js';
import {dayKey,HOUR} from '../vierluik/forecast-core.js';

const hours=(start,count)=>Array.from({length:count},(_,i)=>Date.parse(start)+i*HOUR);
const clock=t=>new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(Math.round(t/60000)*60000);

test('De Bilt, 20 december 2026: geel van 08.45 tot 16.29 uur',()=>{
 const times=hours('2026-12-19T23:00Z',24);
 const sun=sunTimes(dayKey(times[0]));
 assert.equal(clock(sun.rise),'08:45');
 assert.equal(clock(sun.set),'16:29');
 const bars=times.map((_,i)=>hourLight(times,i,sun));
 assert.ok(bars.slice(0,9).every(b=>b.start===b.end));
 assert.equal(clock(times[9]+(bars[9].start-50)*HOUR/100),'08:45');
 assert.ok(bars.slice(10,16).every(b=>b.start===0&&b.end===100));
 assert.equal(clock(times[16]+(bars[16].end-50)*HOUR/100),'16:29');
 assert.ok(bars.slice(17).every(b=>b.start===b.end));
 assert.equal(bars.filter(b=>b.midnight).length,1);
});
test('Een gedeeltelijke dag en ongelijke modelstappen volgen de uurknoppen',()=>{
 const sun=sunTimes('2026-12-20');
 const times=['06:00','09:00','12:00'].map(t=>Date.parse('2026-12-20T'+t+':00+01:00'));
 assert.ok(Math.abs(hourLight(times,1,sun).start-41.67)<0.1);
 assert.equal(hourLight([times[2]],0,sun).end,100);
});
test('Zomer- en wintertijd: ook op dagen met 23 of 25 uren één lokale middernacht',()=>{
 for(const [stamp,count] of [['2026-03-28T23:00Z',23],['2026-10-24T22:00Z',25],['2026-06-20T22:00Z',24]]){
   const times=hours(stamp,count),date=dayKey(times[0]),sun=sunTimes(date);
   assert.ok(times.every(t=>dayKey(t)===date));
   const bars=times.map((_,i)=>hourLight(times,i,sun));
   assert.equal(bars.filter(b=>b.midnight).length,1);
   for(const [i,t] of times.entries())assert.equal(bars[i].start<=50&&bars[i].end>50,t>=sun.rise&&t<sun.set);
 }
});
