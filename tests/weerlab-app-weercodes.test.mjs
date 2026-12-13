import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const context = {window:{}, localStorage:{getItem:()=>null}};
for (const name of ['core','icons']) vm.runInNewContext(fs.readFileSync(new URL('../weerbewaking_raster_'+name+'.js', import.meta.url),'utf8'),context);
const {WP,Icons}=context.window;
test('WaWa regen bij Berkhout zonder wolkmeting toont een wolk met regen, geen zon',()=>{
  const {icon,text}=WP.knmiWeather(81,null);
  assert.equal(text,'Regenbui'); assert.equal(icon.sky,false);
  const svg=Icons.icon(icon,false,36);
  assert.match(svg,/class="cl"/); assert.match(svg,/mbDrop/); assert.doesNotMatch(svg,/mbSun|rotate\(/);
});
test('WaWa 23 is eerdere regen, 83/84 zijn regenbuien en echte sneeuw blijft sneeuw',()=>{
  assert.equal(WP.knmiWeather(23,8).icon.snow,0);
  assert.equal(WP.knmiWeather(23,8).icon.rain,0);
  assert.equal(WP.knmiWeather(23,null).icon,null);
  for(const w of [83,84]) {assert.equal(WP.knmiWeather(w,8).icon.snow,0); assert.ok(WP.knmiWeather(w,8).icon.rain);}
  for(const w of [70,71,72,73,77,85,86,87]) assert.ok(WP.knmiWeather(w,8).icon.snow);
  assert.equal(WP.knmiWeather(75,8).icon.snow,0);
  assert.equal(WP.knmiWeather(45,8).icon.mist,false);
  assert.equal(WP.knmiWeather(33,8).icon.mist,true);
});
test('Druppels zonder wolk in broncode krijgen een wolk; droog zonnesymbool houdt geen wolk',()=>{
  assert.match(Icons.icon(WP.decode('1919999',61,0),false,36),/class="cl"/);
  assert.doesNotMatch(Icons.icon(WP.decode('1999999',0,0),false,36),/class="cl"/);
  assert.equal(WP.decode(null,23,8).snow,1,'WeatherPro WW is not reinterpreted as WaWa');
});
test('Maritieme vooruitblik is geen publiekscode; echte wind- en sneeuwcodes blijven door',()=>{
  const base={level:2,type:1,expires:'2026-12-14T03:37:34Z'};
  const now=new Date('2026-12-13T09:00:00Z');
  const sea={...base,text:'Vanaf zaterdag: kans op wind.\n\nWNW-6\n\nDeze weersituatie is nog onzeker.'};
  const real={...base,text:'Zware windstoten tot 90 km/u in het kustgebied.'};
  const snow={...base,type:2,text:'Glad door sneeuw.'};
  assert.equal(WP.publicKnmiWarnings([sea,real,snow,{...real,expires:'2026-12-12Z'}],now).map(w=>w.text).join('|'),real.text+'|'+snow.text);
  assert.equal(WP.publicKnmiWarnings([{...sea,level:3}],now).length,1);
});
