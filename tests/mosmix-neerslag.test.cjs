const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const bron=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const window={addEventListener(){}};
for(const f of ['temperatuur-schaal.js','speciale-mosmix-menu.js'])vm.runInNewContext(bron(f),{window});
const document={
  createElement:()=>({getContext:()=>({})}),
  getElementById:()=>({addEventListener(){}}),
  querySelectorAll:()=>[]
};
// Test exact de productiecode met een klein rooster, zonder een browser of netwerk.
const context={...window,window,document,atob,innerWidth:1000,WeerlabTemperatuurKaart:{},WeerlabMosStations:{KNMI:[],temperatuur:v=>v/10}};
vm.runInNewContext(bron('speciale-mosmix.js').replace('\ntoonPagina();',
  '\nwindow.api={S,deelNaam,heeftMeting,decodeNeerslag,bouwCelIndex,roosterExtremen,celFunctie,waarde,heeftKaartwaarden,D};'),context);
const api=window.api;
const rooster={nx:3,ny:1,lat0:52,lon0:5,dlat:.05,dlon:.07,iy:[0,0,0],ix:[0,1,2]};
const label='2026-12-17';
function bronbestand(){
  return {schema:1,gemaakt_utc:'2026-12-14T08:30:00Z',rooster,dagen:[{
    label,start:'2026-12-17T00:00:00+01:00',eind:'2026-12-18T00:00:00+01:00',
    mm10:Buffer.from(new Int16Array([0,867,-32768]).buffer).toString('base64'),
    sneeuw_pct:Buffer.from([0,100,255]).toString('base64')
  }]};
}
api.bouwCelIndex(rooster);
test('De twee eigen kaarten blijven gescheiden van DWD-neerslag en sneeuw in cm',()=>{
  const m=window.WeerlabMosMenu;
  for(const id of ['neerslagsom','sneeuwkans']){
    assert.ok(m.modelKaarten.eigen.includes(id));
    assert.equal(m.kaartVoor(m.tabVoor(id)),id);
    assert.ok(!m.modelKaarten.dwd.includes(id));
    const s=window.WeerlabTemperatuur[id];
    for(const punt of s.stops)assert.equal(s.kleur(punt.waarde),punt.hex);
  }
  assert.equal(m.modelVoor('sneeuw'),'dwd');
  assert.equal(m.kaartVoor('dagen-rr'),'rr');
});
test('Nul blijft zichtbaar, ontbrekend blijft leeg en hoge waarden vallen niet onder de temperatuurgrens',()=>{
  api.D.neerslag=api.decodeNeerslag(bronbestand());
  for(const [id,max] of [['neerslagsom',86.7],['sneeuwkans',100]]){
    assert.equal(api.waarde(id,label,{cel:0}).v,0);
    assert.equal(api.waarde(id,label,{cel:1}).v,max);
    assert.equal(api.waarde(id,label,{cel:2}),null);
    assert.equal(api.waarde(id,'2026-12-18',{cel:0}),null);
    assert.ok(api.heeftKaartwaarden(id,label));
    const e=api.roosterExtremen(id,api.celFunctie(id,label));
    assert.equal(e.n,2);
    assert.equal(e.punten[0].v,0);
    assert.equal(e.punten[1].v,max);
  }
});
test('Geen verschoven, onvolledige of verkeerd gedateerde velden',()=>{
  for(const edit of [j=>j.rooster={...rooster,ix:[0,2,1]},j=>j.dagen[0].mm10='',j=>j.dagen[0].eind='2026-12-18T00:00:00Z']){
    const j=bronbestand();edit(j);
    assert.throws(()=>api.decodeNeerslag(j));
  }
  for(const [start,eind] of [['2026-03-29T00:00:00+01:00','2026-03-30T00:00:00+02:00'],['2026-10-25T00:00:00+02:00','2026-10-26T00:00:00+01:00']]){
    const j=bronbestand();
    Object.assign(j.dagen[0],{start,eind,label:start.slice(0,10)});
    assert.equal(api.decodeNeerslag(j).dagen[0].sneeuwkans(1),100);
  }
});
test('Een onvolledig toekomstig etmaal is geen meting en krijgt geen Invalid Date',()=>{
  const nu=Date.parse('2026-12-14T08:05:00Z');
  const meting={label:'2026-12-14',gemeten_tot_utc:'2026-12-14T08:00:00Z',gemeten_stations:34};
  assert.ok(api.heeftMeting(meting,nu));
  for(const d of [{label,onvolledig:true},{...meting,label},{...meting,gemeten_stations:0},
    {...meting,gemeten_tot_utc:'ongeldig'},{...meting,gemeten_tot_utc:'2026-12-14T12:00:00Z'}])
    assert.equal(api.heeftMeting(d,nu),false);
});
test('Ochtend 10 en 12 uur volgen Nederlandse tijd, minimum gebruikt alle ochtenduren',()=>{
  const {S,D,celFunctie,deelNaam}=api;
  for(const [dag,utc] of [[label,9],['2026-03-29',8],['2026-10-25',9]]){
    const uren=Array.from({length:24},(_,i)=>i);
    D.uur={tijdMs:uren.map(h=>Date.parse(dag+'T00:00Z')+3600000*h),C:1,t2:uren.map(h=>10*h)};
    S.param='tx';S.dagdeel='ochtend';
    assert.equal(deelNaam(S.param,S.dagdeel),'Ochtend 10 uur');
    assert.equal(celFunctie('tx',dag)(0),utc);
    S.dagdeel='twaalf';
    assert.equal(deelNaam('tx',S.dagdeel),'Ochtend 12 uur');
    assert.equal(celFunctie('tx',dag)(0),utc+2);
    const tijden=D.uur.tijdMs;
    D.uur.tijdMs=tijden.filter((_,i)=>i!==utc+2);
    assert.equal(celFunctie('tx',dag),null);
    D.uur.tijdMs=tijden;
    S.dagdeel='ochtend';
    S.param='tn';
    assert.equal(celFunctie('tn',dag)(0),utc-4);
    S.param='tx';S.dagdeel='middag';
    assert.equal(celFunctie('tx',dag)(0),utc+7);
  }
  S.dagdeel='dag';
});
test('Een ontbrekend dagdeel krijgt geen dagsom',()=>{
  const j=bronbestand();
  j.dagen[0].dagdelen_mm10={avond:Buffer.from(new Int16Array([0,31,-32768]).buffer).toString('base64')};
  api.D.neerslag=api.decodeNeerslag(j);
  api.S.param='neerslagsom';api.S.dagdeel='avond';
  const veld=api.celFunctie('neerslagsom',label);
  assert.equal(veld(1),3.1);
  assert.ok(Number.isNaN(veld(2)));
  api.S.dagdeel='nacht';
  assert.equal(api.celFunctie('neerslagsom',label),null);
  api.S.dagdeel='dag';
  assert.equal(api.celFunctie('neerslagsom',label)(1),86.7);
});
