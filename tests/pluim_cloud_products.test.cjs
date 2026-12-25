'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const cloud=require('../pluim_cloud_probability.js');
const root=path.join(__dirname,'..');
function read(name){return fs.readFileSync(path.join(root,name),'utf8')}
function extract(source,name){
  const at=source.indexOf('function '+name+'(');assert(at>=0,name);
  const brace=source.indexOf('{',at);let depth=0;
  for(let i=brace;i<source.length;i++){
    if(source[i]==='{')depth++;
    if(source[i]==='}'&&--depth===0)return source.slice(at,i+1);
  }
  throw Error(name);
}
function pureContext(extra={}){
  return {Date,Number,Object,Array,Set,Map,Math,Intl,console,
    WeerlabCloudProbability:cloud,CLOUD_CATS:cloud.CLOUD_CATEGORIES,...extra};
}
function strip(x){return JSON.parse(JSON.stringify(x))}
function cloudConfig(source,indent){
  const start=source.indexOf('\n'+indent+'cloud: {'),end=source.indexOf('\n'+indent+'thunder: {',start);
  assert(start>=0&&end>start);
  const ctx=vm.createContext(pureContext({percentiel:(arr,p)=>{
    const vals=arr.filter(Number.isFinite).sort((a,b)=>a-b);
    if(!vals.length)return null;
    const i=p/100*(vals.length-1);return vals[Math.floor(i)]+(vals[Math.ceil(i)]-vals[Math.floor(i)])*(i%1);
  }}));
  return vm.runInContext('({'+source.slice(start,end)+'}).cloud',ctx);
}
const jan=read('janvisser.html'),studio=read('pluimstudio-rotterdam.html');
let rendered;
const fakeRoot={children:[],innerHTML:'',insertAdjacentHTML(){}};
const mkEl=(parent,tag,attributes,text)=>{const node={tag,attributes,text,children:[]};parent.children.push(node);return node;};
const janCtx=vm.createContext(pureContext({
  document:{getElementById:()=>fakeRoot},mkEl,CHART_W:1180,CHART_H:420,FONT_TITLE:24,FONT_Y_AXIS:15,FONT_BADGE:12,FONT_SUBTITLE:16,
  DOW_NL_FULL:['Zo','Ma','Di','Wo','Do','Vr','Za'],DOW_NL:['Zo','Ma','Di','Wo','Do','Vr','Za'],MON_NL:Array(12).fill('m'),
  WeerlabDayNight:require('../pluim-dag-nacht.js'),
}));
vm.runInContext(['compute1hCloudCategories','drawCloudChart'].map(name=>extract(jan,name)).join('\n'),janCtx);
const studioCtx=vm.createContext(pureContext());
vm.runInContext(extract(studio,'cloudStackSeries'),studioCtx);
const kleurCfg=cloudConfig(read('kleurpluim.html'),'  '),exportCfg=cloudConfig(read('weerbewaking_pluim_export.js'),'    ');
function getHourly(matrix,times){
  const hourly={time:times.map(t=>new Date(t).toISOString())};
  matrix.forEach((row,i)=>hourly['cloud_cover'+(i?'_member'+String(i).padStart(2,'0'):'')]=row);
  return hourly;
}
function directStack(matrix){
  const result=[];
  for(let j=0;j<matrix[0].length;j++){
    const vals=matrix.slice(1).map(row=>row[j]).filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100);
    const counts=Array(5).fill(0);
    for(const value of vals)counts[Math.min(4,Math.floor(value/20))]++;
    result.push(vals.length?cloud.percentagesFromCounts(counts,vals.length):[null,null,null,null,null]);
  }
  return result;
}
function verifyProducts(matrix,times){
  const expected=directStack(matrix);
  const hourly=getHourly(matrix,times);
  const points=janCtx.compute1hCloudCategories({hourly});
  assert.equal(points.length,times.length);
  assert.deepEqual(strip(points.map(p=>p.pct)),expected);
  assert.equal(+points.at(-1).t,+new Date(times.at(-1)));
  fakeRoot.children=[];
  janCtx.drawCloudChart('chart-cl','De Bilt',points,points[0].t);
  const groups=fakeRoot.children.filter(node=>node.tag==='g'&&node.attributes['data-cloud-time']);
  assert.equal(groups.length,times.length);
  assert.equal(groups.at(-1).attributes['data-cloud-time'],new Date(times.at(-1)).toISOString());
  for(const [j,g] of groups.entries()){
    if(expected[j].every(v=>v===null)){assert.equal(g.children.filter(node=>node.tag==='rect').length,0);continue;}
    const heights=g.children.filter(node=>node.tag==='rect').map(node=>Number(node.attributes.height));
    assert(Math.abs(heights.reduce((s,v)=>s+v,0)-(420-54-74))<.04,'bar never exceeds 100%');
  }
  const studio=studioCtx.cloudStackSeries(matrix.slice(1));
  assert.deepEqual(strip(studio[0].values),expected.map(row=>row[0]));
  for(const cfg of [kleurCfg,exportCfg]){
    const stats=cfg.makeStats(hourly.time,matrix);
    assert.deepEqual(strip(stats.map(row=>row.extra.stack)),expected);
  }
  for(const pct of expected) if(pct[0]!==null)assert(Math.abs(pct.reduce((s,v)=>s+v,0)-100)<1e-8);
  return expected;
}
const times=Array.from({length:5},(_,i)=>Date.parse('2026-12-24T18:00:00Z')+i*3600000);
const synthetic=[[100,100,100,100,100],...Array.from({length:50},(_,i)=>[i%5*20,i===0?100:10,null,101,80])];
verifyProducts(synthetic,times);
assert.equal(studioCtx.cloudStackSeries(synthetic.slice(1))[4].values[1],2);
const harmonie=read('pluim_harmoneps.html');
let chartData;
const hc=vm.createContext(pureContext({WeerlabDayNight:require("../pluim-dag-nacht.js"),chart:null,document:{getElementById:()=>null},_pct:()=>null,Chart:class{
  static getChart(){return null}
  constructor(_,cfg){chartData=cfg}
}}));
vm.runInContext(extract(harmonie,'renderHHCloud'),hc);
hc.renderHHCloud(times,times,[[0,null,100,0,20],[20,null,100,20,20],[40,null,100,40,20],[60,null,100,60,20],[80,null,100,80,20],[100,null,100,100,20]]);
assert.deepEqual(strip(chartData.data.datasets.slice(0,5).map(x=>x.data[1])),[null,null,null,null,null]);
assert.equal(chartData.data.datasets[4].data[2],100);
assert(Math.abs(chartData.data.datasets.slice(0,5).reduce((sum,x)=>sum+x.data[0],0)-100)<1e-8);
console.log('Cloud-producttest: Jan Visser alle tijdstippen en SVG-staafjes 100%; Studio, Kleur en RRDK-export gelijke kansen; HARMONIE behoudt alle 6 leden.');
if(process.env.WEERLAB_CLOUD_AUDIT_ARCHIVE){
  const run=JSON.parse(fs.readFileSync(process.env.WEERLAB_CLOUD_AUDIT_ARCHIVE,'utf8')).runs[0];
  const fields=run.members,t=run.times_ms;
  const expected=verifyProducts(fields.cloud_cover,t);
  const shadow=cloud.combineShadowMembers(fields.cloud_cover_low.slice(1),fields.cloud_cover_mid.slice(1),fields.cloud_cover.slice(1));
  assert(shadow.every((row,i)=>row.every((value,j)=>value===null||value<=fields.cloud_cover[i+1][j]+1e-8)));
  const shadowStack=cloud.probabilityStack(shadow);
  assert(shadowStack.validCounts.every(n=>n===50));
  const i=t.indexOf(Date.parse('2026-12-27T01:00:00Z'));
  console.log(run.run,t.length,'De Bilt',new Date(t[i]).toISOString(),'totale kansklassen',expected[i],'schaduw',shadowStack.percentagesByTime[i]);
}
