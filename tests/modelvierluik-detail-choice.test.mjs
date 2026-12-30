import test from 'node:test';
import assert from 'node:assert/strict';
import {preferHighResolutionCloud as fine} from '../vierluik/cloud-catalog.js';
const laptop={width:1440,height:900},phone={width:390,height:844};
const line=(o={})=>({deviceMemory:8,connection:{effectiveType:'4g',downlink:1.5,saveData:false,...o}});
test('the device decides on detail, not the width of one pane',()=>{
 globalThis.innerWidth=371;
 try{assert.equal(fine(line(),laptop),true);assert.equal(fine(line(),phone),false);assert.equal(fine(line(),{width:844,height:390}),false);}
 finally{delete globalThis.innerWidth;}
});
test('slow lines, data saving and little memory keep the light grid',()=>{
 for(const o of [{effectiveType:'3g'},{downlink:.6},{saveData:true}])assert.equal(fine(line(o),laptop),false);
 assert.equal(fine({...line(),deviceMemory:4},laptop),false);assert.equal(fine(undefined,undefined),true);
});
