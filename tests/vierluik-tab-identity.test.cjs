const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../vierluik/tab-identity.js'),'utf8');
function setup(){
 let icon;
 const link=()=>({attrs:{},setAttribute(name,value){this.attrs[name]=value;},getAttribute(name){return this.attrs[name];},replaceWith(other){icon=other;},remove(){icon=null;}});
 const original=link();original.setAttribute('href','favicon.svg?v=20261222-wl');icon=original;
 const document={title:'Weerlab',querySelector:()=>icon,createElement:link,head:{append(el){icon=el;}}};
 const window={};vm.runInNewContext(source,{window,document,encodeURIComponent});
 return {api:window.WeerlabTabIdentity,document,icon:()=>icon,original};
}
test('Alle kaartlagen hebben herkenbare titel; temperatuur rood en neerslag blauw',()=>{
 const {api}=setup();
 for(const layer of ['weather','t2m','td2m','rh','cape','windchill','t850','t500','rate','rainNow','radar','ptot','ptypeMap','ws','windDir','gust','cloudBase','clouds','cloudLowFirst','cloudRgb','cloudHigh','cloudMiddle','cloudLow','sun','sunTotal','frz','sdep','vis'])assert(api.identity(layer),layer);
 assert.match(decodeURIComponent(api.identity('t2m').icon),/#c62828/);
 assert.match(decodeURIComponent(api.identity('rate').icon),/#1768ca/);
 assert.equal(api.identity('ptot',12).title,'Neerslagsom · 12 uur · Vierluik · Weerlab');
 assert.equal(api.identity('ptot',1).title,'Neerslagsom · 1 uur · Vierluik · Weerlab');
 assert.equal(api.identity('ptot',3).title,'Neerslagsom · 3 uur · Vierluik · Weerlab');
 assert.equal(api.identity('constructor'),null);
});
test('Onafhankelijke tabbladen, terug naar origineel',()=>{
 const a=setup(),b=setup();
 a.api.apply('t2m');b.api.apply('rate');
 assert.match(a.document.title,/^Temperatuur/);
 assert.match(b.document.title,/^Neerslag/);
 assert.notEqual(a.icon().attrs.href,b.icon().attrs.href);
 a.api.apply('ws');assert.match(a.document.title,/^Windkracht/);
 assert.match(b.document.title,/^Neerslag/);
 a.api.reset();assert.equal(a.icon(),a.original);
});
test('MOS/MIX-producten delen de groene M, andere tabbladen niet',()=>{
 const {api,document,icon,original}=setup();
 for(const route of ['speciale-mos-mix','speciale-mos-mix?tab=wind','mosmix-werkstation','mosmix-overzicht','mosmix-minikaarten','mosmix-parameter','mosmix-trend','mosmix-verificatie','mosmix-eu','mosmix-neerslagkans','mosmix'])assert(api.isMosRoute(route),route);
 for(const route of ['weerkaart','menu/overzicht','pluimstudio','actueel','mosmixfake'])assert(!api.isMosRoute(route),route);
 document.title='MOS/MIX · Weerlab';api.applyMos();assert.equal(document.title,'MOS/MIX · Weerlab');
 assert.equal(icon().attrs.href,'mosmix-tab.svg?v=20261222-m');
 api.apply('t2m');assert.match(document.title,/^Temperatuur/);assert.match(decodeURIComponent(icon().attrs.href),/#c62828/);
 api.applyMos();assert.equal(icon().attrs.href,'mosmix-tab.svg?v=20261222-m');
 api.reset();assert.equal(icon(),original);
 const svg=fs.readFileSync(require('node:path').join(__dirname,'../mosmix-tab.svg'),'utf8');
 assert.match(svg,/stroke="#087e43"/);
});
test('Weerbriefing krijgt een zwarte W zonder titel of andere iconen te veranderen',()=>{
 const {api,document,icon,original}=setup();
 document.title='Weerbriefing · Weerlab';api.applyBriefing();
 assert.equal(document.title,'Weerbriefing · Weerlab');
 assert.equal(icon().attrs.href,'weerbriefing-tab.svg?v=20261222-w');
 const svg=fs.readFileSync(require('node:path').join(__dirname,'../weerbriefing-tab.svg'),'utf8');
 assert.match(svg,/stroke="#000000"/);
 api.applyMos();assert.equal(icon().attrs.href,'mosmix-tab.svg?v=20261222-m');
 api.apply('t2m');assert.match(decodeURIComponent(icon().attrs.href),/#c62828/);
 api.reset();assert.equal(icon(),original);
});

test('ECMWF-pluim krijgt eigen icoon met ensemblelijnen',()=>{
 const {api,document,icon,original}=setup();
 document.title='Pluim ECMWF · Weerlab';api.applyPlume();
 assert.equal(document.title,'Pluim ECMWF · Weerlab');
 assert.equal(icon().attrs.href,'pluim-tab.svg?v=20261222-p');
 const svg=fs.readFileSync(require('node:path').join(__dirname,'../pluim-tab.svg'),'utf8');
 assert.match(svg,/stroke="#4e9a43"/);assert.match(svg,/stroke="#c62828"/);
 api.applyBriefing();assert.equal(icon().attrs.href,'weerbriefing-tab.svg?v=20261222-w');
 api.applyPlume();api.applyMos();assert.equal(icon().attrs.href,'mosmix-tab.svg?v=20261222-m');
 api.applyPlume();api.reset();assert.equal(icon(),original);
 const menu=fs.readFileSync(require('node:path').join(__dirname,'../menu.js'),'utf8');
 assert(menu.includes("state.product?.id==='pluim-ens6'||state.productRoute==='pluim-ens6'"));
});

test('Algemeen WL-favicon is de standaard en blijft behouden na speciale tabbladen',()=>{
 const {api,icon,original}=setup();
 assert.equal(icon().attrs.href,'favicon.svg?v=20261222-wl');
 for(const apply of [()=>api.apply('t2m'),()=>api.applyMos(),()=>api.applyBriefing(),()=>api.applyPlume()]){
  apply();assert.notEqual(icon().attrs.href,original.attrs.href);
  api.reset();assert.equal(icon(),original);assert.equal(icon().attrs.href,'favicon.svg?v=20261222-wl');
 }
 const path=require('node:path');
 for(const f of ['index.html','index_be.html'])assert.match(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),/rel="icon" href="favicon\.svg\?v=20261222-wl"/);
 const svg=fs.readFileSync(path.join(__dirname,'../favicon.svg'),'utf8');
 assert.match(svg,/stroke="#ffffff"/);assert.match(svg,/fill="#102b46"/);
});
