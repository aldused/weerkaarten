import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {boundaryLines} from '../vierluik/boundaries.js';
import {borderLines} from '../vierluik/border-lines.js';
import {nlProvinceLines,nlProvincePairs} from '../vierluik/nl-province-lines.js';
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

test('Alle 23 grensparen van de twaalf Nederlandse provincies zijn aanwezig en sluiten aan',()=>{
 const html=readFileSync(new URL('../vierluik/map.html',import.meta.url),'utf8');
 const lines=nlProvinceLines[0].coordinates;
 assert.equal(lines.length,23);assert.equal(nlProvincePairs.length,23);
 assert.equal(new Set(nlProvincePairs.flat()).size,12);
 assert.equal(new Set(nlProvincePairs.map(p=>[...p].sort().join('|'))).size,23);
 assert.ok(lines.every(line=>line.length>2&&line.every(([x,y])=>x>=3.7&&x<=7.3&&y>=51.2&&y<=53.6)));
 const ends=new Map();
 for(const line of lines)for(const p of [line[0],line.at(-1)]){const k=p.join(',');ends.set(k,(ends.get(k)||0)+1);}
 assert.equal([...ends.values()].filter(n=>n===3).length,12);
 assert.equal([...ends.values()].filter(n=>n===1).length,10);
 assert.ok([...ends.values()].every(n=>n===1||n===3));
 for(const pair of [['Drenthe','Groningen'],['Drenthe','Fryslân'],['Groningen','Fryslân'],['Overijssel','Drenthe'],['Overijssel','Fryslân'],['Flevoland','Fryslân'],['Zeeland','Zuid-Holland']]){
  const i=nlProvincePairs.findIndex(p=>pair.every(n=>p.includes(n)));assert.ok(i>=0,pair.join('/'));assert.ok(lines[i].length>10);
 }
 const grevelingen=lines[nlProvincePairs.findIndex(p=>p.includes('Zeeland')&&p.includes('Zuid-Holland'))];
 assert.ok(grevelingen.some(([x,y])=>x<3.83&&y>51.76&&y<51.80));assert.ok(grevelingen.some(([x,y])=>x>4.22&&y<51.67));
 assert.match(html,/boundaryLines\(geo.provinces.slice\(12\),true\),\.\.\.nlProvinceLines/);
});
