const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../vierluik/tab-identity.js'),'utf8');
function setup(){
 let icon;
 const link=()=>({attrs:{},setAttribute(name,value){this.attrs[name]=value;},getAttribute(name){return this.attrs[name];},replaceWith(other){icon=other;},remove(){icon=null;}});
 const original=link();original.setAttribute('href','weerlab_logo.svg');icon=original;
 const document={title:'Weerlab',querySelector:()=>icon,createElement:link,head:{append(el){icon=el;}}};
 const window={};vm.runInNewContext(source,{window,document,encodeURIComponent});
 return {api:window.WeerlabTabIdentity,document,icon:()=>icon,original};
}
test('Alle kaartlagen hebben herkenbare titel; temperatuur rood en neerslag blauw',()=>{
 const {api}=setup();
 for(const layer of ['weather','t2m','td2m','windchill','t850','t500','rate','radar','ptot','ptypeMap','ws','windDir','gust','cloudBase','clouds','cloudRgb','cloudHigh','cloudMiddle','cloudLow','sun','sunTotal','frz','sdep','vis'])assert(api.identity(layer),layer);
 assert.match(decodeURIComponent(api.identity('t2m').icon),/#c62828/);
 assert.match(decodeURIComponent(api.identity('rate').icon),/#1768ca/);
 assert.equal(api.identity('ptot',12).title,'Neerslagsom · 12 uur · Vierluik · Weerlab');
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
