import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {boundaryLines} from '../vierluik/boundaries.js';
import {borderLines} from '../vierluik/border-lines.js';
import {zhProvinceLines} from '../vierluik/zh-province-lines.js';
const id=([a,b])=>[a.map(v=>Math.round(v*1e5)).join(','),b.map(v=>Math.round(v*1e5)).join(',')].sort().join('|');
test('Omgekeerde dubbele grenssegmenten worden één lijn, zonder andere grenzen te verliezen',()=>{
 const features=[{type:'LineString',coordinates:[[0,0],[1,1],[2,2]]},{type:'LineString',coordinates:[[1,1],[0,0],[0,1]]}];
 const all=boundaryLines(features)[0].coordinates,shared=boundaryLines(features,true)[0].coordinates;
 assert.equal(all.length,3);assert.deepEqual(shared,[[[0,0],[1,1]]]);assert.equal(new Set(all.map(id)).size,all.length);
});
test('Werkelijke Beneluxkaart houdt alleen interne provinciegrenzen over en tekent landen eenmaal',()=>{
 const html=readFileSync(new URL('../vierluik/map.html',import.meta.url),'utf8'),geo=JSON.parse(html.match(/<script id="bundle" type="application\/json">(.*?)<\/script>/s)[1]).map;
 const counts=new Map();geo.provinces.forEach((g,owner)=>{for(const line of g.type==='LineString'?[g.coordinates]:g.coordinates)for(let i=1;i<line.length;i++){const k=id([line[i-1],line[i]]);if(!counts.has(k))counts.set(k,new Set());counts.get(k).add(owner);}});
 const provinces=boundaryLines(geo.provinces,true)[0].coordinates,borders=boundaryLines(borderLines)[0].coordinates;
 assert.equal(provinces.length,[...counts.values()].filter(owners=>owners.size>1).length);
 assert.ok(provinces.length>500);assert.ok(provinces.every(edge=>counts.get(id(edge)).size>1));assert.equal(new Set(borders.map(id)).size,borders.length);
});

test('Zuid-Holland krijgt vijf gedetailleerde binnengrenzen, ook door de Grevelingen',()=>{
 const html=readFileSync(new URL('../vierluik/map.html',import.meta.url),'utf8');
 const geo=JSON.parse(html.match(/<script id="bundle" type="application\/json">(.*?)<\/script>/s)[1]).map;
 const old=geo.provinces[8], points=old.coordinates.flat();
 assert.ok(points.some(p=>p[0]<4&&p[1]<51.8));assert.ok(points.some(p=>p[0]>4.9)&&points.some(p=>p[1]>52.3));
 const lines=zhProvinceLines[0].coordinates;
 assert.equal(lines.length,5);
 assert.ok(lines.every(line=>line.length>8&&line.every(([x,y])=>x>=3.77&&x<=5.04&&y>=51.64&&y<=52.34)));
 assert.ok(lines.some(line=>line.some(([x,y])=>x<3.83&&y>51.76&&y<51.80)&&line.some(([x,y])=>x>4.22&&y<51.67)));
 assert.match(html,/boundaryLines\(geo.provinces.filter\(\(_,i\)=>i!==8\),true\),\.\.\.zhProvinceLines/);
});
