import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../vierluik/map.html',import.meta.url),'utf8');
const code=html.slice(html.indexOf('function compactLegendLayout('),html.indexOf('const modelSource='));
const ctx={measureText:s=>({width:[...s].length*6.2})};
const legend=layer=>runInNewContext(code+'\ncompactLegendLayout',{state:{layer}});
const item=textContent=>({textContent});
const bar=(ticks,marks=[])=>({querySelectorAll:s=>s==='b'?marks:[],nextElementSibling:{children:ticks.map(item)}});
const blocks=[
 {heading:'Totale bewolking'},{bar:bar(['0%','25%','50%','75%','100%'])},
 {heading:'Neerslagtype'},{rows:['Regen','Sneeuw','Mix: regen en natte sneeuw','Korrelhagel / ijskorrels','Type onbekend'].map(item)},
 {heading:'Modelzicht'},{rows:['200 m–1 km','Minder dan 200 m'].map(item)},
 {heading:'Neerslagintensiteit (mm/u) · voorbeeld regen'},{bar:bar(['0,05','','0,2','','0,5','','1','','2','','5','','12','','≥40'])},
 {caption:'Pijlen: richting waarin de lucht stroomt.'}
];
test('weather export: side-by-side scales and all source colours, omit unavailable visibility',()=>{
 const result=legend('weather')(ctx,blocks,{});
 const scales=result.plan.filter(g=>g.kind==='scales');
 assert.equal(scales.length,2);assert.equal(scales[0].y,scales[1].y);assert.equal(scales[0].w,379);assert.equal(scales[1].x,421);
 assert.ok(result.height<=100,result.height);
 const labels=Array.from(result.plan.find(g=>g.kind==='keys').items,i=>i.label);
 assert.deepEqual(labels,['Regen / onbekend','Sneeuw','Mix: regen en natte sneeuw','Korrelhagel / ijskorrels']);
 assert.ok(!result.plan.some(g=>g.heading==='Modelzicht'));
 const withVis=legend('weather')(ctx,blocks,{vis:new Float32Array([NaN,500])});
 assert.ok(withVis.plan.some(g=>g.heading==='Modelzicht'));assert.ok(withVis.height<=120);
});
test('single scale full width, multi-scalar retains every tick, marked scales full width',()=>{
 const b1={heading:'Windsnelheid'},{bar:b2}= {bar:bar(['0','5','10','15','20','25'],[{textContent:'4'}])};
 const one=legend('ws')(ctx,[b1,{bar:b2}],{});
 assert.equal(one.plan[0].w,780);
 const many=legend('ptypeMap')(ctx,[{heading:'Regen'},{bar:bar(['0,1','0,3','0,5','1','2','3','5','10','20','≥50'])},{heading:'Sneeuw'},{bar:bar(['0,1','0,3','0,5','1','2','3','5','10','20','≥50'])}],{});
 assert.equal(many.plan.length,2);for(const g of many.plan)assert.equal(g.blocks[0].bar.nextElementSibling.children.length,10);
});
