import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

for(const file of ['vierluik/map.html','modelkaarten-benelux.html'])test('no minus zero on '+file,()=>{
  const line=readFileSync(new URL('../'+file,import.meta.url),'utf8').match(/^const num = .*$/m)[0];
  const num=new Function(line+'return num;')();
  assert.deepEqual([num(-.4),num(-0),num(-.04,1),num(.2)],['0','0','0,0','0']);
  assert.deepEqual([num(-.6),num(-.06,1),num(-10),num(-1000),num(NaN)],['-1','-0,1','-10','-1.000','—']);
});
