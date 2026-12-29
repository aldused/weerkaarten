import test from 'node:test';
import assert from 'node:assert/strict';
import {HOUR,dayKey,validateFeed,hourlyTimes,comparisonTimes,hasForecastTime,closestIndex} from '../vierluik/forecast-core.js';
const begin=Date.parse('2026-11-21T12:00Z');
const feed=(key,hours)=>({schema:1,key,grid:{w:2,h:2,lon0:1,lat0:54,dx:1,dy:-1},updated:'2026-11-21T12:00Z',runs:[{id:'2026112112',time:'2026-11-21T12:00Z',enc:{},steps:hours.map(lead=>({lead,valid:new Date(begin+lead*HOUR).toISOString(),keys:['t2m'],asset:key+'-2026112112-'+'a'.repeat(20)+'.json'}))}]});
test('ECMWF tussenuren vergelijken exact met regionale uren',()=>{
 const e=feed('ecmwf',[0,3,6]),h=feed('harmonie',[1,2,3,4,5,6]);
 assert.deepEqual(comparisonTimes({ecmwf:e,harmonie:h},['ecmwf','harmonie'],begin+HOUR),[1,2,3,4,5,6].map(i=>begin+i*HOUR));
});
test('Ontbrekende bronstappen worden niet kunstmatig opgevuld',()=>{assert.deepEqual(hourlyTimes(feed('ecmwf',[0,6])),[begin,begin+6*HOUR]);});
test('Nieuwe dag sluit verstreken uren uit en behoudt gekozen toekomsttijd',()=>{
 const c={harmonie:feed('harmonie',[0,1,2,3,4])},times=comparisonTimes(c,['harmonie'],begin+2.5*HOUR);
 assert.deepEqual(times,[2,3,4].map(i=>begin+i*HOUR));assert.equal(closestIndex(times,begin+4*HOUR),2);
});
test('Beperkende modelhorizon bepaalt alleen voor gekozen modellen het bereik',()=>{
 const c={harmonie:feed('harmonie',[1,2,3,4]),icond2:feed('icond2',[1,2])};
 assert.equal(comparisonTimes(c,['harmonie'],begin).length,4);assert.equal(comparisonTimes(c,['harmonie','icond2'],begin).length,2);
});
test('Lokale kalender werkt over de wintertijdwisseling zonder tijden te verwarren',()=>{
 assert.equal(dayKey('2026-10-24T22:00Z'),'2026-10-25');assert.equal(dayKey('2026-10-25T01:00Z'),'2026-10-25');
});
test('Index met verkeerde asset of niet oplopende tijd wordt geweigerd',()=>{
 const f=feed('harmonie',[1,2]);assert.equal(validateFeed(f,'harmonie').runs[0].id,'2026112112');f.runs[0].steps[0].asset='../other.json';assert.throws(()=>validateFeed(f,'harmonie'));
 assert.throws(()=>validateFeed(feed('harmonie',[2,1]),'harmonie'));
});

test('Tijdbalk loopt door zolang twee modellen te vergelijken zijn',()=>{
 const c={harmonie:feed('harmonie',[1,2,3,4,5]),icond2:feed('icond2',[1,2]),ecmwf:feed('ecmwf',[0,3,6,9])},hours=l=>l.map(h=>begin+h*HOUR);
 assert.deepEqual(comparisonTimes(c,['harmonie','icond2','ecmwf'],begin),hours([1,2,3,4,5]));
 assert.deepEqual(comparisonTimes(c,['icond2','ecmwf'],begin),hours([1,2]));
 assert.equal(hasForecastTime(c.icond2,begin+5*HOUR),false);
 assert.equal(hasForecastTime(c.harmonie,begin+5*HOUR),true);
});
test('Een enkel model, ook tweemaal gekozen, toont zijn hele eigen bereik',()=>{
 const c={ecmwf:feed('ecmwf',[0,3,6,9])},all=Array.from({length:10},(_,h)=>begin+h*HOUR);
 assert.deepEqual(comparisonTimes(c,['ecmwf'],begin),all);assert.deepEqual(comparisonTimes(c,['ecmwf','ecmwf'],begin),all);
});
test('Gaten worden niet opgevuld en een ontbrekende index geeft geen tijden',()=>{
 const c={harmonie:feed('harmonie',[1,3]),icond2:feed('icond2',[1,2,3])};
 assert.deepEqual(comparisonTimes(c,['harmonie','icond2'],begin),[1,3].map(h=>begin+h*HOUR));
 assert.deepEqual(comparisonTimes({},[],begin),[]);assert.deepEqual(comparisonTimes(c,['harmonie','ecmwf'],begin),[]);
});

test('Los uurbestand wordt alleen met geldige naam gebruikt, anders valt de stap terug op het zesuursblok',()=>{
 const f=feed('harmonie',[1,2]);
 f.runs[0].steps[0].bin='harmonie-2026112112-001-'+'b'.repeat(20)+'.bin';
 f.runs[0].steps[1].bin='../harmonie-2026112112-002-'+'b'.repeat(20)+'.bin';
 const steps=validateFeed(f,'harmonie').runs[0].steps;
 assert.equal(steps[0].bin,'harmonie-2026112112-001-'+'b'.repeat(20)+'.bin');
 assert.equal('bin' in steps[1],false);assert.match(steps[1].asset,/\.json$/);
});
