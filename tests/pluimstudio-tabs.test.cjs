const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const h=fs.readFileSync(require('node:path').join(__dirname,'..','pluimstudio-rotterdam.html'),'utf8');
const src=h.slice(h.indexOf('// Keep the existing products unchanged'),h.indexOf("byId('refresh').addEventListener",h.indexOf('// Keep the existing products unchanged')));
function fixture(search=''){
 const ids={};for(const type of ['panels','normal','chance']){
  const elem={hidden:type!=='panels',attrs:{'aria-controls':'studio-view-'+type},events:{},setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]},addEventListener(k,v){this.events[k]=v},focus(){this.focused=true}};
  ids['studio-tab-'+type]=elem;ids['studio-view-'+type]={hidden:type!=='panels'};ids['studio-'+type+'-frame']={writes:0,set src(v){this.val=v;this.writes++},get src(){return this.val}};
 }
 const settings={place:{name:'Rotterdam',lat:51.957,lon:4.437},cycle:'00'};
 vm.runInNewContext(src,{byId:id=>ids[id],settings,URL,URLSearchParams,location:{href:'https://weerlab.nl/pluimstudio-rotterdam.html'+search,search},Number});
 return {ids,settings};
}
let {ids,settings}=fixture();assert.equal(ids['studio-normal-frame'].writes,0);assert.equal(ids['studio-chance-frame'].writes,0);
ids['studio-tab-normal'].events.click();let u=new URL(ids['studio-normal-frame'].src);assert.equal(u.pathname,'/weerbewaking_pluim.html');assert.equal(u.searchParams.get('station'),'Rotterdam');assert.equal(u.searchParams.get('run'),'00');assert.equal(ids['studio-view-normal'].hidden,false);
ids['studio-tab-chance'].events.click();assert.equal(ids['studio-view-chance'].hidden,false);assert.equal(ids['studio-view-normal'].hidden,true);assert.match(ids['studio-chance-frame'].src,/kansenpluim.html\?v=20261225-snow5/);
ids['studio-tab-normal'].events.click();assert.equal(ids['studio-normal-frame'].writes,1);
ids['studio-tab-normal'].events.keydown({key:'ArrowRight',preventDefault(){}});assert.equal(ids['studio-tab-chance'].focused,true);
ids['studio-tab-chance'].events.keydown({key:'ArrowRight',preventDefault(){}});assert.equal(ids['studio-tab-panels'].focused,true);
settings.place={name:'De Bilt',lat:52.10,lon:5.18};ids['studio-tab-normal'].events.click();assert.equal(new URL(ids['studio-normal-frame'].src).searchParams.get('station'),'De Bilt');assert.equal(ids['studio-normal-frame'].writes,2);
assert.equal(fixture('?tab=ecmwf').ids['studio-view-normal'].hidden,false);assert.equal(fixture('?tab=kansenpluim').ids['studio-view-chance'].hidden,false);assert.equal(fixture('?tab=ecmwf&afdruk=1').ids['studio-normal-frame'].writes,0);console.log('PASS: 3 tabs, lazy frames, station/cycle, keyboard and direct-link/print behavior');
