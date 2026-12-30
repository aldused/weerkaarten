import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {soften,motion,paintSky,between} from '../vierluik/tv-style.js';

const w=320,h=180,blob=(cx,cy,r=22)=>Float32Array.from({length:w*h},(_,k)=>Math.exp(-(((k%w)-cx)**2+(Math.floor(k/w)-cy)**2)/(2*r*r)));
const hour=rain=>({rain,cloud:null,kind:new Uint8Array(w*h).fill(1)});
const centre=out=>{let s=0,x=0,y=0;for(let k=0;k<w*h;k++){const a=out[4*k+3];s+=a;x+=a*(k%w);y+=a*Math.floor(k/w);}return [x/s,y/s];};

test('verzachten houdt de hoeveelheid gelijk en strijkt een cel uit',()=>{
 const f=new Float32Array(w*h);f[90*w+160]=100;const s=soften(f,w,h,4);
 assert.ok(Math.abs(s.reduce((a,b)=>a+b)-100)<.01);assert.ok(Math.max(...s)<5);assert.equal(f[90*w+160],100);
});
test('een bui verplaatst zich tussen twee uren in plaats van te vervagen',()=>{
 const a=blob(120,80),b=blob(150,92),flow=motion(a,b,w,h),out=new Uint8ClampedArray(w*h*4);
 for(const [f,x,y] of [[0,120,80],[.5,135,86],[1,150,92]]){
  paintSky(out,w,h,hour(a),hour(b),flow,f,()=>[30,90,200]);
  const [cx,cy]=centre(out);assert.ok(Math.abs(cx-x)<4&&Math.abs(cy-y)<4,`${f}: ${cx},${cy}`);
 }
});
test('gelijke uren geven geen beweging',()=>{
 const {u,v}=motion(blob(160,90),blob(160,90),w,h);assert.ok([...u,...v].every(x=>x===0));
});
test('ontbrekende waarden blijven ontbrekend of volgen het dichtstbijzijnde uur',()=>{
 const r=between(Float32Array.of(0,NaN,4),Float32Array.of(10,6,NaN),.25);
 assert.equal(r[0],2.5);assert.ok(Number.isNaN(r[1]));assert.equal(r[2],4);
});
test('tv-stijl is te kiezen, Weerlab blijft standaard en de tv-tekenroutine schrijft geen tekst',()=>{
 const html=fs.readFileSync(new URL('../vierluik/index.html',import.meta.url),'utf8'),map=fs.readFileSync(new URL('../vierluik/map.html',import.meta.url),'utf8');
 assert.match(html,/<option value="weerlab" selected>/);assert.match(html,/<option value="tv">Tv, zonder tekst/);
 const tv=map.slice(map.indexOf('const tvSky'),map.indexOf("$('png').addEventListener"));
 assert.ok(tv.length>1000);assert.doesNotMatch(tv,/fillText|strokeText/);
});
test('tv met getallen is een aparte keuze; getallen volgen het dichtstbijzijnde uur en het vinkje komt terug',()=>{
 const read=f=>fs.readFileSync(new URL('../vierluik/'+f,import.meta.url),'utf8'),map=read('map.html'),app=read('app.js');
 assert.match(read('index.html'),/<option value="tvNumbers">Tv, met getallen/);
 assert.match(app,/numbers:style==='tvNumbers'/);
 assert.match(map,/wordless=!numbers;if\(numbers\)values\.checked=true/);
 assert.match(map,/numberFields=null;lineNumbers=\[\];values\.checked=checked/);
 assert.match(map,/cityLabels\(ctx,numberFields\|\|fields\)/);
});
