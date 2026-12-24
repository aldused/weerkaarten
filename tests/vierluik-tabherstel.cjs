// Uitvoeren met Node en Playwright. Alle vier tabbladen delen dezelfde browsercontext.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const base='http://localhost/index.html';
const hour=3600000, start=Math.floor(Date.now()/hour)*hour;
let skip=0;
function feed(key){
  return {key,schema:1,grid:{lon0:4,lat0:52,w:2,h:2,dx:1,dy:-1},runs:[{
    id:'2026121912',time:new Date(start).toISOString(),enc:'test',
    steps:Array.from({length:48},(_,lead)=>({lead,valid:new Date(start+lead*hour).toISOString(),keys:[],
      asset:key+'-2026121912-00000000000000000000.json'})).slice(skip)
  }]};
}
const mapFixture=`<html><head></head><body><script>
  window.setVierluikOptions=window.preloadVierluikMap=window.preloadVierluikAssets=()=>{};
  window.prepareVierluikMap=async s=>s;
  window.presentVierluikMap=s=>{document.body.textContent=s.layer;return {ready:true,legend:''}};
  onmessage=({data})=>{
    if(data.zoom)parent.postMessage({type:'map-view',view:{lat:52,lon:5,zoom:data.zoom}},'*');
    if(data.view)document.body.dataset.zoom=data.view.zoom;
  };
</script></body></html>`;
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
 try{
  const context=await browser.newContext({viewport:{width:1920,height:850}});
  const errors=[];
  context.on('page',p=>p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)}));
  await context.route('**/*',r=>{
    const u=new URL(r.request().url()),file=path.resolve(root,'.'+u.pathname);
    if(u.pathname.endsWith('/runs.json'))return r.fulfill({json:feed(u.pathname.split('/').at(-2)),headers:{'access-control-allow-origin':'*'}});
    if(u.pathname==='/vierluik/map.html')return r.fulfill({contentType:'text/html',body:mapFixture});
    if(u.host==='localhost'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&/\.(js|css)$|index.html$/.test(file))return r.fulfill({path:file});
    if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<body></body>'});
    return r.abort();
  });
  const tabs=await Promise.all(Array.from({length:4},()=>context.newPage()));
  const layers=['t2m','ws','ptot12','gust'];
  const layouts=['4','2','4','1'];
  const panel=p=>p.frameLocator('#product-frame');
  for(const [i,p] of tabs.entries()){
    p.setDefaultTimeout(5000);
    await p.goto(base+'#weerkaart');
    const f=panel(p);
    await f.locator('#card-0').waitFor();
    await f.locator('#layer-select').selectOption(layers[i]);
    await f.locator('button[data-layout="'+layouts[i]+'"]').click();
    await f.locator('#time-slider').fill(String(i+3));
    if(i===0){
      await f.locator('#model-0').selectOption('ecmwf');
      await f.locator('#show-values').check();
      await f.locator('#zoomin').click();
      await f.frameLocator('#frame-1').locator('body[data-zoom="1.25"]').waitFor({state:'attached'});
    }
    if(i===3)await f.locator('#focus-model').selectOption('2');
  }
  for(const p of tabs)await p.bringToFront();
  await Promise.all(tabs.map(p=>p.reload()));
  for(const [i,p] of tabs.entries()){
    const f=panel(p);
    await f.locator('#card-0').waitFor({state:'attached'});
    assert.equal(await f.locator('#layer-select').inputValue(),layers[i]);
    assert.equal(await f.locator('#maps').getAttribute('data-layout'),layouts[i]);
    assert.equal(await f.locator('#time-slider').inputValue(),String(i+3));
    assert.equal(await f.locator('#model-0').inputValue(),i===0?'ecmwf':'harmonie');
    assert.equal(await f.locator('#show-values').isChecked(),i===0);
    if(i===0)await f.frameLocator('#frame-0').locator('body[data-zoom="1.25"]').waitFor({state:'attached'});
    if(i===3)assert.equal(await f.locator('#focus-model').inputValue(),'2');
    console.log('Hersteld',i+1,layers[i],layouts[i]);
  }
  skip=5; // Oude uren zijn niet meer beschikbaar in de nieuwe modelrun.
  await Promise.all(tabs.map(p=>p.reload()));
  for(const [i,p] of tabs.entries()){
    const f=panel(p);
    await f.locator('#card-0').waitFor({state:'attached'});
    assert.equal(await f.locator('#time-slider').inputValue(),String(Math.max(0,i+3-skip)));
    assert.equal(await f.locator('#layer-select').inputValue(),layers[i]);
  }
  console.log('Verstreken uren vervangen door het eerst beschikbare uur');
  // De schuif loopt tussen de middelpunten van de eerste en laatste uurknop.
  const page=tabs[0],frame=panel(page);
  for(const width of [1920,1460,390]){
    await page.setViewportSize({width,height:820});
    for(const n of [0,6,23,24,42]){
      await frame.locator('#time-slider').fill(String(n));
      const stamp=new Date(start+(skip+n)*hour).toISOString();
      await frame.locator('#valid-clock[datetime="'+stamp+'"]').waitFor();
      const result=await frame.locator('#time-axis').evaluate(axis=>{
        const slider=axis.querySelector('input'),active=axis.querySelector('.active');
        const rect=slider.getBoundingClientRect(),button=active.getBoundingClientRect();
        const thumb=parseFloat(getComputedStyle(axis).getPropertyValue('--thumb'));
        const x=rect.left+thumb/2+(rect.width-thumb)*slider.value/slider.max;
        const viewport=axis.parentElement.getBoundingClientRect();
        return {delta:Math.abs(x-button.left-button.width/2),visible:x>=viewport.left&&x<=viewport.right,
          hour:active.textContent,day:active.dataset.day};
      });
      assert.ok(result.visible&&result.delta<1,JSON.stringify({width,n,result}));
      assert.equal(result.hour,await frame.locator('#valid-clock').textContent());
      assert.equal(result.day,await frame.locator('.day-switch .active').getAttribute('data-date'));
    }
  }
  console.log('Schuif, uurknop, dag en geldige kaarttijd komen overeen');
  for(const [i,hash] of ['#radar','#pluim-ens6','#kansenpluim?plaats=Rotterdam','#weerkaart'].entries()){
    const p=tabs[i];
    await p.goto(base+hash);
    await p.locator('#product-frame[data-route="'+hash.slice(1)+'"]').waitFor({state:'attached'});
    await p.evaluate(()=>history.replaceState(null,'',location.pathname));
    await p.reload();
    assert.equal(new URL(p.url()).hash,hash);
  }
  assert.deepEqual(errors,[]);
  console.log('Alle vier de routes hersteld');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
