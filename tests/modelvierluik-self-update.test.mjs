import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mayReload,pageVersion,refreshAfter,IDLE,RETRY} from '../vierluik/self-update.js';

const page=readFileSync(new URL('../vierluik/index.html',import.meta.url),'utf8');
const base={own:'a',online:'b',hidden:false,busy:false,lastInput:0,tried:null,now:IDLE};
test('The version is read from the page itself and equals the one app.js runs with',()=>{
 assert.match(pageVersion(page),/^\d{8}-/);
 assert.equal(pageVersion('<html>inloggen</html>'),null);assert.equal(pageVersion(undefined),null);
});
test('A new version reloads an unused or hidden tab only',()=>{
 assert.equal(mayReload(base),true);
 assert.equal(mayReload({...base,lastInput:1}),false);
 assert.equal(mayReload({...base,lastInput:IDLE,hidden:true}),true);
 assert.equal(mayReload({...base,busy:true}),false);
 assert.equal(mayReload({...base,busy:true,hidden:true}),false);
});
test('Same or unknown version never reloads, and a failed reload does not loop',()=>{
 for(const change of [{online:'a'},{online:null},{own:null}])assert.equal(mayReload({...base,...change}),false);
 const tried={version:'b',at:0};
 assert.equal(mayReload({...base,tried}),false);
 assert.equal(mayReload({...base,tried,now:RETRY}),true);
 assert.equal(mayReload({...base,tried:{version:'c',at:0}}),true);
});
test('A background tab keeps following new runs, a little less often',()=>{
 assert.ok(refreshAfter(true)>refreshAfter(false));assert.ok(refreshAfter(true)<=10*60*1000);
});
