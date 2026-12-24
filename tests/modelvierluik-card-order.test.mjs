import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {moveCard,normalizeCardOrder} from '../vierluik/card-order.js';
test('Schuif een kaart naar plek 1, 2 of 4; laat kaartidentiteiten intact',()=>{
 let order=normalizeCardOrder(null);
 order=moveCard(order,3,0);
 assert.deepEqual(order,[3,0,1,2]);
 order=moveCard(order,2,1);
 assert.deepEqual(order,[3,2,0,1]);
 assert.deepEqual(moveCard(order,3,3),[2,0,1,3]);
 assert.deepEqual(moveCard(order,3,2,2),order);
});
test('Bewaar alleen een geldige, volledige volgorde',()=>{
 assert.deepEqual(normalizeCardOrder([2,0,1,3]),[2,0,1,3]);
 for(const malformed of [[],[1,2,3,4],[0,0,2,3],['0',1,2,3],null]){
  assert.deepEqual(normalizeCardOrder(malformed),[0,1,2,3]);
 }
});
test('ICON-RUC is een extra optie, niet een van de vier standaardkaarten',()=>{
 const app=readFileSync(new URL('../vierluik/app.js',import.meta.url),'utf8');
 const block=app.match(/const cards = \[([\s\S]*?)\];/)[1];
 assert.deepEqual([...block.matchAll(/model:'([^']+)'/g)].map(m=>m[1]),['harmonie','icond2','ecmwf','harmonie46']);
 assert.match(app,/icond2ruc:\{model:'icond2ruc',short:'RUC',name:'ICON-RUC'/);
});
