const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const bron=file=>fs.readFileSync(__dirname+'/../'+file,'utf8');
const window={};
for(const bestand of ['temperatuur-schaal.js','speciale-mosmix-menu.js']){
  vm.runInNewContext(bron(bestand),{window});
}
test('De legenda en het temperatuurveld gebruiken dezelfde RGB-schaal',()=>{
  const T=window.WeerlabTemperatuur;
  const kleuren=['#FF00FF','#C414EF','#7900DB','#08145E','#0A9AE3','#89EAF2','#5BD85B','#B0D86A','#ECE854','#FCC846','#F08332','#D12A31','#A5111F','#680E18'];
  const temperaturen=[-25,-20,-15,-10,-5,0,5,10,15,20,25,30,35,38];
  assert.deepEqual(temperaturen.map(T.kleur),kleuren);
  for(const [i,t] of temperaturen.entries()){
    assert.equal(T.stops[i].fractie,(t+25)/63);
    if(!i)continue;
    const vorig=temperaturen[i-1];
    const c=(n,k)=>Number.parseInt(kleuren[n].slice(k,k+2),16);
    for(let j=1;j<10;j++){
      const v=vorig+(t-vorig)*j/10;
      const verwacht=[1,3,5].map(k=>Math.round(((10-j)*c(i-1,k)+j*c(i,k))/10));
      assert.deepEqual(Array.from(T.rgb(v)),verwacht);
    }
  }
  assert.equal(T.kleur(-40),kleuren[0]);assert.equal(T.kleur(45),kleuren.at(-1));
  for(const waarde of [NaN,Infinity,null,undefined,''])assert.equal(T.kleur(waarde),null);
});
test('Alle MOS/MIX-keuzes kunnen vanuit de adresbalk terug naar dezelfde kaart',()=>{
  const m=window.WeerlabMosMenu;
  for(const [model,kaarten] of Object.entries(m.modelKaarten)){
    for(const id of kaarten){
      const tab=m.tabVoor(id);
      assert.ok(m.bekendeTabs.has(tab));
      assert.equal(m.kaartVoor(tab),id);
      assert.equal(m.modelVoor(id),model);
      assert.equal(m.titelVoor(tab),m.titels[model]);
    }
  }
  assert.equal(m.kaartVoor(''),'tx');
  assert.equal(m.kaartVoor('grondtemp'),'t10');
  assert.equal(m.kaartVoor('dagen-dwdtx'),'dwdtx');
  assert.equal(m.titelVoor('mos'),'MOS & controle');
});
test('De witte TV-wolk en het bijbehorende masker zijn allebei gesloten',()=>{
  const wolk=bron('tv-kaart.html').split('<template id="weersymbool">')[1].split('</template>')[0];
  const paden=[...wolk.matchAll(/<path d="([^"]+)" (?:fill="#000"|stroke="#fff")/g)].map(m=>m[1]);
  assert.equal(paden.length,2);
  assert.equal(paden[0],paden[1]);
  assert.match(paden[1],/Z$/);
});
