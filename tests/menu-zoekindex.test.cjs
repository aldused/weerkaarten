const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const env=vm.createContext({window:{}});
vm.runInContext(source('menu-data.js')+'\n'+source('zoekindex.js'),env);
const products=Array.from(vm.runInContext('MENU_PRODUCTS',env));
const menu=source('menu.js');
const search=menu.slice(menu.indexOf('  const normalize=value'),menu.indexOf('  function searchPage()'));
function load(index){
  return vm.runInNewContext(search+'\nfindResults',{
    window:{WEERLAB_ZOEKINDEX:index},products,byId:new Map(products.map(p=>[p.id,p])),
    categories:Object.fromEntries(products.map(p=>[p.category,{name:p.category}])),typeNames:{}
  });
}
const index=env.window.WEERLAB_ZOEKINDEX;
const results=load(index);
test('Alleen openbare menu-items krijgen paginatekst',()=>{
  assert.deepEqual(Object.keys(index).sort(),products.filter(p=>!p.restricted).map(p=>p.id).sort());
});
test('Knoppen, uitleg en dynamische labels zijn doorzoekbaar',()=>{
  for(const [query,id] of Object.entries({'rastercellen windpijlen':'weerkaart',temperatuurzones:'pluim-ens6',opwarmingskaart:'klimaatdashboard'})){
    assert.equal(results(query)[0]?.id,id,query);
  }
  assert.ok(results('korrelhagel').some(p=>p.id==='weerkaart'));
  assert.equal(results('rastercellen onbestaandzoekwoord').length,0);
});
test('Vaste resultaten blijven bovenaan, ook als de extra index ontbreekt',()=>{
  for(const find of [results,load(undefined)]){
    for(const [query,id] of Object.entries({' PLUIM ':'pluim-ens6',weerpluimen:'pluim-ens6',regen:'radar',onweer:'bliksem'})){
      assert.equal(find(query)[0].id,id,query);
    }
  }
});
