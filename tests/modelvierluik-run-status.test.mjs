import test from 'node:test';
import assert from 'node:assert/strict';
import {hourStates,mergeStates,runStatus} from '../vierluik/run-status.js';
const h=3600000,t=Date.parse('2026-12-28T06:00Z');
const feed=(key,leads)=>({key,runs:[{id:'x',time:new Date(t).toISOString(),steps:leads.map(lead=>({lead,valid:new Date(t+lead*h).toISOString()}))}]});
const at=(...leads)=>leads.map(l=>t+l*h);
test('source hours, missing hours and hours past the range differ',()=>{
 assert.deepEqual(hourStates(feed('harmonie',[1,2,4]),at(1,2,3,4,5)),['source','source','gap','source','beyond']);
});
test('only ECMWF has derived intermediate hours',()=>{
 assert.deepEqual(hourStates(feed('ecmwf',[3,6]),at(3,4,5,6)),['source','between','between','source']);
});
test('a sum that starts before the run or misses an hour is a gap',()=>{
 const f=feed('harmonie',[1,2,3,4,6,7,8,9]);
 assert.deepEqual(hourStates(f,at(2,3,4),3),['gap','source','source']);
 assert.deepEqual(hourStates(f,at(7,9),3),['gap','source']);
});
test('a layer the model does not deliver has no data in range',()=>{
 assert.deepEqual(hourStates({...feed('icond2',[1,2]),momentUnavailable:'x'},at(1,2,3)),['gap','gap','beyond']);
});
test('late depends on the age normal for that model',()=>{
 const now=t+8*h;
 assert.equal(runStatus(feed('harmonie',[1]),at(1),{now}).late,true);
 assert.equal(runStatus(feed('ecmwf',[3]),at(3),{now}).late,false);
 assert.deepEqual(mergeStates(['gap','gap','source']),[{state:'gap',hours:2},{state:'source',hours:1}]);
});
