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
const frames = Object.fromEntries(K.FRAMES.map(f => [f,{frame:f,titel:f[0].toUpperCase()+f.slice(1),nacht:f==='vannacht'}]));
test('aanhoudende regen en dezelfde wind maar één keer noemen',()=>{
  const tekst = K.doorlopend(frames, kaart);
  assert.equal(tekst.match(/regent/g).length,1);
  assert.equal(tekst.match(/zuidwestenwind/g).length,1);
  assert.match(tekst,/Ook morgen/);
});
test('recente briefing houdt morgenavond buiten het bericht',()=>{
  const doc = {querySelector:()=>({textContent:'zaterdag 26 december 2026, 14.00 uur'}),
    querySelectorAll:()=>['Vandaag','Weerbeeld: bewolkt','Vanavond en vannacht','Weerbeeld: Regen in het westen, later ook in het oosten. Achter het front brede opklaringen.','Morgen','Weerbeeld: droog','Morgenavond','Weerbeeld: in het noorden nog een enkele bui'].map((textContent,i)=>({textContent,tagName:i%2?'P':'H3'}))};
  const nu = Date.parse('2026-12-26T13:15Z');
  const b = K.leesBriefing(doc,nu);
  assert.equal(b.noordBui,false);
  assert.match(K.doorlopend(frames,kaart,b),/van west naar oost/);
  assert.equal(K.leesBriefing(doc,nu+3*36e5),null);
});
