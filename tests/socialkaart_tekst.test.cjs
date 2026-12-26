const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../socialkaart/kern');
require('../socialkaart/tekst');
const frame = {nacht:true,titel:'Vannacht',verloop:[null,{nat:6,eindNat:1}]};
const kaart = () => Object.fromEntries(K.LOCATIES.map(l => [l.id,{temp:2,sym:'regen',bft:3,richting:'ZW',ontbreekt:[]}]));
test('regen trekt weg',()=>assert.match(K.bericht(frame,kaart()),/Tegen de ochtend/));
test('eigen symbool krijgt voorrang',()=>{
  const w = kaart();
  w.twente = {...w.twente,sym:'sneeuw',aangepast:{sym:true}};
  assert.match(K.bericht(frame,w),/sneeuwen in Twente/);
});
test('geen voorstel bij ontbrekende waarden',()=>{
  const w = kaart();
  w.twente.ontbreekt = ['temp'];
  assert.equal(K.bericht(frame,w),'');
});
