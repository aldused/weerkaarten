import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nearest,decodePoint,transform,beaufort,loadMeteogram} from '../vierluik/meteogram-data.js';
const grid={lat_min:50,lat_max:52,lon_min:3,lon_max:5,n_lat:3,n_lon:3};
test('nearest native point, no outside-domain clipping',()=>{assert.equal(nearest(grid,51.3,4.4).index,4);assert.equal(nearest(grid,52.1,4),null);});
test('point-major bytes preserve components and native coding',()=>{const v=new Float32Array([3,4,0,10]);assert.deepEqual(decodePoint(v.buffer,{dtype:'float32',steps:2,components:2}),[[3,4],[0,10]]);assert.deepEqual(decodePoint(Uint8Array.from([0,50,100]).buffer,{dtype:'u8sqrt',scale:50,power:3,steps:3,components:1}),[[0],[1],[8]]);});
test('native wind vector, missing CAPE and cloud base are not zero, rain totals stop on gaps',()=>{const r=transform([0,1,2],{wind:[[3,4],[null,null],[0,0]],windstoten:[[6,8]],temp:[[4]],neerslag:[[.5],[null],[1]],bewolking:[[.9,.5,.1]],druk:[[99500]],wolkenbasis:[[9999]]});assert.equal(r[0].wind,5);assert.equal(r[0].gust,10);assert.equal(r[0].pressure,995);assert.equal(r[0].low,10);assert.equal(r[0].base,null);assert.equal(r[0].cape,null);assert.equal(r[0].total,.5);assert.equal(r[1].total,null);assert.equal(r[2].total,null);assert.equal(r[1].wind,null);assert.equal(r[2].direction,null);assert.equal(beaufort(5.5),4);});
test('refuse wrong model run and unsupported models rather than mixing forecasts',async()=>{const fake=async()=>new Response(JSON.stringify({run_utc:'2026-12-31T12:00Z'}));await assert.rejects(loadMeteogram({model:'harmonie',run:Date.parse('2026-12-31T11:00Z'),lat:51,lon:4,fetcher:fake,core:null}),/zelfde modelrun/);await assert.rejects(loadMeteogram({model:'arome',run:0,lat:51,lon:4,fetcher:fake}),/volgt/);});
import {cloudGraph,cloudShade} from '../vierluik/meteogram.js';
test('cloud shades progress from clear to overcast and missing is distinct',()=>{
 assert.equal(cloudShade(0),'#fafafa');assert.equal(cloudShade(100),'#3a3a3a');assert.equal(cloudShade(50),'#9a9a9a');assert.match(cloudShade(null),/missing/);
});
test('cloud chart shows H/M/L in order and preserves missing values and optional base',()=>{
 const rows=[{t:Date.parse('2026-12-31T23:00Z'),high:10,mid:50,low:100,base:900},{t:Date.parse('2027-01-01T00:00Z'),high:null,mid:0,low:80,base:null}];
 const svg=cloudGraph(rows,0);assert.ok(svg.indexOf('aria-label="Hoog"')<svg.indexOf('aria-label="Midden"'));assert.ok(svg.indexOf('aria-label="Midden"')<svg.indexOf('aria-label="Laag"'));assert.match(svg,/data-layer="high"[^>]+fill="url\(#mg-cloud-missing\)"/);assert.match(svg,/Basis \(m\)/);assert.doesNotMatch(cloudGraph(rows.map(r=>({...r,base:null})),1),/Basis \(m\)/);
});
import {timeTicks,domain,meteogramExportSVG,graph} from '../vierluik/meteogram.js';
test('detail grid marks local midnight and 3-hour labels, with less frequent long-range labels',()=>{
 const t=Date.parse('2026-12-31T20:00Z'),short=timeTicks(t,t+60*3600000),long=timeTicks(t,t+120*3600000);
 assert.equal(short.find(v=>v.day).t,Date.parse('2026-12-31T23:00Z'));
 assert.ok(short.some(v=>v.hour===3&&v.show));assert.ok(long.some(v=>v.hour===3&&!v.show));assert.ok(long.some(v=>v.hour===6&&v.show));
 assert.ok(domain([-12,-8],false)[1]<0);
 const svg=graph([{t,v:-12},{t:t+3600000,v:-8}],0,{id:'temperature',title:'Temperatuur',unit:'°C',series:[{get:r=>r.v,color:'#000'}]});
 assert.doesNotMatch(svg,/NaN|Infinity/);
});
test('full export contains escaped metadata, extra charts, units and footer',()=>{
 const data=meteogramExportSVG({label:'<Model>',location:'51,9 NB',period:'NL',summary:'6°C',footnote:'modeldata',panels:[{title:'Temperatuur',legend:'°C',height:180,svg:'<svg viewBox="0 0 800 180"><text>6</text></svg>'},{title:'Bewolking',legend:'geen data'}]});
 assert.equal(data.width,1000);assert.ok(data.height>400);assert.match(data.svg,/&lt;Model&gt;/);assert.match(data.svg,/© Ed Aldus/);assert.match(data.svg,/Niet beschikbaar/);assert.match(data.svg,/width="952" height="214.2"/);
});
