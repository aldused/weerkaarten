const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), html=fs.readFileSync(path.join(root,'feestdagen_weer.html'),'utf8');
for(const [,attrs,body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) if(!/\bsrc=/.test(attrs))new vm.Script(body);
// Synthetic conflicting station records remain stable when the live archive grows.
const DATA={stations:{260:{naam:'De Bilt'},235:{naam:'De Kooy'}},data:{
 260:{Prinsjesdag:[{jaar:2020,datum:'2020-09-15',TX:351,TN:80,RH:15,SQ:100,FG:60,FX:100}]},
 235:{Prinsjesdag:[{jaar:2020,datum:'2020-09-15',TX:121,TN:-12,RH:434,SQ:118,FG:150,FX:280}]}
}};
const dom={
 'periode-select':{value:'all'},'jaar-enkel':{value:'2026'},'jaar-van':{value:'2025'},'jaar-tot':{value:'1901'},
 'stat-grid':{innerHTML:'',children:[],appendChild(x){this.children.push(x)}},
 'extra-stat-grid':{innerHTML:'',children:[],appendChild(x){this.children.push(x)}},'station-banner':{},'extra-stats':{}
};
const context=vm.createContext({DATA,Date,Intl,huidigStation:'__alle__',huidigFeestdag:'Prinsjesdag',huidigParam:'TX',document:{getElementById:id=>dom[id],createElement:()=>({style:{setProperty(){}}})}});
for(const [start,end] of [['function vandaag()', 'function msToBft('],['function msToBft(', 'const FEESTDAG_META'],['function getJaarRange()', '// ── Station select'],['function verversStats()', '// ── Ranking'],['function formatDatum(', '// ── Jaarwisseling middernacht']])vm.runInContext(html.slice(html.indexOf(start),html.indexOf(end)),context);
for(let year=1901;year<2401;year++){
 const d=new Date(context.kalenderDatum('Prinsjesdag',year)+'T12:00:00Z');assert.equal(d.getUTCDay(),2);assert(d.getUTCDate()>=15&&d.getUTCDate()<=21);
}
assert.equal(context.kalenderDatum('Prinsjesdag',2026),'2026-09-15');
context.verversStats();const original=dom['stat-grid'].children.map(c=>c.innerHTML);
assert(original[0].includes('35,1°C'));assert(original[1].includes('-1,2°C'));
dom['stat-grid'].children=[];context.huidigParam='FX';context.verversStats();assert.deepEqual(dom['stat-grid'].children.map(c=>c.innerHTML),original,'National records are independent of selected ranking parameter');
dom['periode-select'].value='custom';assert.equal(context.getJaarRange().join(','),'1901,2025');
dom['jaar-van'].value='';dom['jaar-tot'].value='garbage';assert.equal(context.getJaarRange().join(','),'1901,'+new Date().getFullYear());
dom['periode-select'].value='jaar';assert.equal(context.alleSelectieRijen().length,0,'Future holiday is never shown as an observation');
console.log('OK: scripts parse, 500 years of third Tuesdays, national records, invalid periods and future dates.');

const kerst=vm.runInContext(fs.readFileSync(path.join(root,'kerstavond_data.js'),'utf8')+'\nKERSTAVOND_DATA',context);
vm.runInContext(html.slice(html.indexOf('function jwBuild('),html.indexOf('function jwRender(')),context);
dom['jaar-enkel'].value='2025';
const bilt=context.jwBuild('260',kerst,true);
assert.equal(bilt.chartEntries[0].label,'2025');
assert.equal(bilt.chartEntries[0].temp,-0.8);
assert.equal(bilt.stats[2].label,'Gemiddeld 23:00');
assert.equal(context.jwBuild('260',kerst,false).chartEntries[0].label,'2024 → 2025');
assert.equal(context.jwBuild('20',kerst,true),null);
assert.equal(context.jwBuild('__alle__',kerst,true).chartEntries.length,1);

// 23:00 Nederlandse wintertijd valt op 22 UTC. Een ontbrekend uur blijft leeg.
const mosContext=vm.createContext({
  window:{addEventListener(){}},document:{addEventListener(){}},setInterval(){},atob,
  WeerlabMosStations:{celVoor:()=>0,temperatuur:v=>v/10}
});
const mos=vm.runInContext(fs.readFileSync(path.join(root,'kerstavond-mos.js'),'utf8')+'\nKerstMos',mosContext);
const bron={stations:[],rooster:{iy:[0]},velden:{t2:Buffer.from([94,0,86,0]).toString('base64')},
  tijden:['2026-12-24T22:00:00Z','2026-12-24T23:00:00Z']};
const reeks=mos.lees(bron,2026,DATA.stations).reeksen[260];
assert.equal(reeks.temp,9.4);
assert.equal(reeks.reeks[6],8.6);
assert(Number.isNaN(reeks.reeks[4]));
assert.equal(mos.lees(bron,2027,DATA.stations).reeksen[260],undefined);

// Run the Christmas Eve chart with the user's example and inspect its axis.
(async () => {
  const elements = new Map(), fixed = Date.UTC(2026, 11, 21, 3);
  class TestDate extends Date { static now() { return fixed; } }
  const station = {260:{naam:'De Bilt',lat:52.10,lon:5.18}};
  const temps = [10.7, 10.7, 10.9, 11.2, 11.4, 11.6, 11.8];
  const bytes = Buffer.alloc(temps.length*2);
  temps.forEach((v,i)=>bytes.writeInt16LE(Math.round(v*10),i*2));
  let config;
  const fixture = {
    DATA:{stations:station},Date:TestDate,Intl,atob,console,
    window:{addEventListener(){}},setInterval(){},
    document:{addEventListener(){},getElementById(id){
      if(!elements.has(id))elements.set(id,{});
      return elements.get(id);
    }},
    WeerlabMosStations:{WGT:'https://test.invalid/',celVoor:()=>0,temperatuur:v=>v/10},
    fetch:async()=>({ok:true,json:async()=>({
      analyse_utc:'2026-12-20T00:00:00Z',stations:[],rooster:{iy:[0]},
      velden:{t2:bytes.toString('base64')},
      tijden:temps.map((_,i)=>new Date(Date.UTC(2026,11,24,17+i)).toISOString())
    })}),
    Chart:class {constructor(_canvas,options){config=options;}}
  };
  const entry = vm.runInNewContext(fs.readFileSync(path.join(root,'kerstavond-mos.js'),'utf8')+'\nKerstMos',fixture);
  await entry.toon('260',{data:{260:{}}},2026,2026,()=>{});
  assert.equal(elements.get('kerst-mos-titel').textContent,'Kerstavond 2026 · De Bilt');
  const label = config.options.scales.y.ticks.callback;
  assert.equal(label(11.600000000000001),'11,6°');
  assert.equal(label(11.000000000000002),'11°');
  assert.equal(label(-1.4000000000000002),'-1,4°');
  assert.equal(label(-Number.EPSILON),'0°');
  assert.deepEqual(Array.from(config.data.datasets[0].data),temps);
  console.log('OK: Christmas Eve axis uses at most one decimal; data unchanged.');
})().catch(err=>{console.error(err);process.exitCode=1;});
