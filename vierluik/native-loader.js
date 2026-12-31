import {createFrameCache} from './frame-cache.js?v=20261127-kaartbuffer';
import {cloudBaseData} from './cloud-base.js?v=20261230-tvgetallen';
import {windVector} from './wind-extra.js?v=20261230-tvgetallen';
import {exactWindGrid} from './wind-catalog.js?v=20261230-tvgetallen';
import {noFalseFog} from './visibility-labels.js?v=20261230-tvgetallen';
import {missingCells} from './rain-gaps.js?v=20261230-tvgetallen';
import {nativeHeader,resampleNative} from './native-format.js?v=20261230-tvgetallen';
import {packSourcePattern,packSlot,validateHourIndex,expandHourBlock} from './hour-pack.js?v=20261227-uurblokken';
const headers=new Map(),frames=new Map();
const rangeHeaders=createFrameCache(32768,64,()=>256,async ({url,info,meta},signal,priority)=>{
 const result=await byteRange(url,0,15,info.etag,signal,priority);
 return {...nativeHeader(result.buffer,info,meta),etag:result.etag};
});
const nativeUrl=file=>new URL(file,'https://harmonie-data.weerlab.nl/').href;
// Each map owns its cache. A full-resolution H46 cloud run is about 100 MiB decoded.
const wholeFiles=createFrameCache(112*1024**2,2,entry=>entry.buffer.byteLength,async ({url,info,meta},signal,priority)=>{
 const response=await fetch(url,{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(info.highResolution?30000:12000)]),priority});
 if(!response.ok||cleanEtag(response.headers.get('ETag'))!==cleanEtag(info.etag)){
  await response.body?.cancel();throw Error('Modelrun is gewijzigd');
 }
 const buffer=await response.arrayBuffer(),header=nativeHeader(buffer.slice(0,16),info,meta);
 const size=header.nLat*header.nLon*header.nComp*header.bytes;
 if(buffer.byteLength!==16+size*header.nSteps)throw Error('Modelbestand onvolledig');
 return {buffer,header,size};
});
const cleanEtag=value=>value?.replace(/^W\//,'');
// Each source version can share one validated index. A missing pack is retried
// on a later selection, not on every adjacent frame during a publisher update.
const noPack=new Map();
const hourIndices=createFrameCache(512*1024,64,x=>256+x.offsets.length*8,async ({file,info,meta},signal,priority)=>{
 const response=await fetch(nativeUrl('vierluik-uren/'+packSlot(file)+'.json')+'?etag='+encodeURIComponent(info.etag),{
  cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(2000)]),priority
 });
 if(!response.ok)throw Error('Uurindex nog niet beschikbaar');
 return validateHourIndex(await response.json(),file,info.etag,info,meta,nativeHeader);
});
const rawHours=createFrameCache(16*1024**2,16,b=>b.byteLength,async ({info,source,step},signal,priority)=>{
 const key=info.file+'|'+info.etag;
 const {header,offsets,packEtag}=await hourIndices(key,{file:info.file,info,meta:source.meta},signal,priority);
 const i=step.nativeIndex;
 if(!Number.isInteger(i)||i<0||i>=header.nSteps)throw Error('Ongeldig native uur');
 const url=nativeUrl('vierluik-uren/'+packSlot(info.file)+'.pack')+'?etag='+encodeURIComponent(packEtag);
 const {buffer}=await byteRange(url,offsets[i],offsets[i+1]-1,packEtag,signal,priority);
 signal.throwIfAborted();
 const raw=await expandHourBlock(buffer,header);
 signal.throwIfAborted();
 return raw;
});
async function packedHour(info,source,step,target,magnitude,signal,priority){
 if(!info.etag||!packSourcePattern.test(info.file)||!signal)return null;
 const key=info.file+'|'+info.etag;
 if((noPack.get(key)||0)>Date.now())return null;
 try{
  const raw=await rawHours(key+'|'+step.nativeIndex,{info,source,step},signal,priority);
  const {header}=await hourIndices(key,{file:info.file,info,meta:source.meta},signal,priority);
  signal.throwIfAborted();
  return resampleNative(raw,header,info,target,magnitude,step.lead);
 }catch(error){
  if(signal.aborted)throw error;
  noPack.set(key,Date.now()+30000);
  if(noPack.size>64)noPack.delete(noPack.keys().next().value);
  return null; // Existing exact-source loading remains the safe fallback.
 }
}

async function byteRange(url,begin,end,etag,signal,priority){
 const headers={Range:`bytes=${begin}-${end}`};if(etag)headers['If-Match']=cleanEtag(etag);
 const response=await fetch(url,{headers,cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):undefined,priority});
 if(response.status!==206){await response.body?.cancel();throw Error('Native deelbestand niet beschikbaar (HTTP '+response.status+')');}
 // The data origin exposes ETag through CORS. Content-Range is verified when exposed.
 const range=response.headers.get('Content-Range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
 if(range&&(Number(range[1])!==begin||Number(range[2])!==end)){await response.body?.cancel();throw Error('Native bron levert een afwijkend tijdvak');}
 const actual=cleanEtag(response.headers.get('ETag'));
 if(!actual||(etag&&actual!==cleanEtag(etag))){await response.body?.cancel();throw Error('Native bronrun is gewijzigd');}
 const buffer=await response.arrayBuffer();if(buffer.byteLength!==end-begin+1)throw Error('Onvolledige native bron');
 return {buffer,etag:actual};
}
async function field(name,step,run,target,magnitude,signal,priority){
 const source=run.native,info=source.meta.parameters[name];if(!info)return null;
 if(info.offsets){
  const grid=info.grid||source.meta.grid,o=info.offsets,i=step.nativeIndex;
  const header={nLat:grid.n_lat,nLon:grid.n_lon,nComp:info.components,dtype:info.dtype,bytes:info.dtype===3?2:1,grid};
  const {buffer}=await byteRange(nativeUrl(info.file),o[i],o[i+1]-1,undefined,signal,priority);
  return resampleNative(await expandHourBlock(buffer,header),header,info,target,false,step.lead);
 }
 // Mutable products may be stored with Content-Encoding: gzip.
 // Their byte ranges refer to the compressed stream.
 if(source.wholeFile){
  const packed=await packedHour(info,source,step,target,magnitude,signal,priority);
  if(packed)return packed;
  // The largest sources are never fetched whole for one hour. Try the pack once
  // more; if that fails too, the page refreshes itself and picks a lighter map.
  if(signal&&info.highResolution&&packSourcePattern.test(info.file)){
   noPack.delete(info.file+'|'+info.etag);
   const again=await packedHour(info,source,step,target,magnitude,signal,priority);
   if(again)return again;
   throw Error('Uurpakket niet beschikbaar');
  }
  const url=nativeUrl(info.file)+'?v='+encodeURIComponent(source.version)+'&etag='+encodeURIComponent(info.etag);
  const {buffer,header,size}=await wholeFiles(url,{url,info,meta:source.meta},signal,priority);
  const begin=16+step.nativeIndex*size;
  return resampleNative(buffer.slice(begin,begin+size),header,info,target,magnitude,step.lead);
 }
 const url=nativeUrl(info.file)+'?v='+encodeURIComponent(source.version);
 if(signal){
  const header=await rangeHeaders(JSON.stringify([url,info.etag]),{url,info,meta:source.meta},signal,priority);
  const size=header.nLat*header.nLon*header.nComp*header.bytes,begin=16+step.nativeIndex*size;
  if(step.nativeIndex<0||step.nativeIndex>=header.nSteps)throw Error('Native tijdstap ontbreekt');
  const {buffer}=await byteRange(url,begin,begin+size-1,header.etag,signal,priority);
  signal.throwIfAborted();
  return resampleNative(buffer,header,info,target,magnitude,step.lead);
 }
 if(!headers.has(url))headers.set(url,byteRange(url,0,15,info.etag).then(r=>({...nativeHeader(r.buffer,info,source.meta),etag:r.etag})).catch(e=>{headers.delete(url);throw e;}));
 const header=await headers.get(url),key=url+'|'+step.nativeIndex+'|'+magnitude;
 if(!frames.has(key)){
  const size=header.nLat*header.nLon*header.nComp*header.bytes,begin=16+step.nativeIndex*size;
  frames.set(key,byteRange(url,begin,begin+size-1,header.etag).then(r=>resampleNative(r.buffer,header,info,target,magnitude,step.lead)).catch(e=>{frames.delete(key);throw e;}));
  if(frames.size>12)frames.delete(frames.keys().next().value);
 }
 return frames.get(key);
}
const fraction=x=>Math.max(0,Math.min(1,x));
// Isobars are drawn from the pressure on its own grid. Without them the wind map stays valid.
async function isobars(step,run,signal,priority){
 const info=run.native.meta.parameters.druk,grid=exactWindGrid(info?.grid||run.native.meta.grid);
 if(!info||!grid)return null;
 try{const [p]=await field('druk',step,run,grid,false,signal,priority);return {values:Float32Array.from(p,x=>x/100),grid,step:1,bold:5};}
 catch(error){if(signal?.aborted)throw error;return null;}
}
export async function loadNativeFrame(step,run,target,signal,priority){
 const names=run.native.fields|| (run.native.singleField?[run.native.singleField]:['temp','dauwpunt','wind','windstoten','bewolking','neerslag','cumul','druk','zicht','cloud_total','sneeuwhoogte',...(run.native.phaseField?['ptype']:[])]);
 const [lines,...values]=await Promise.all([run.native.isobars?isobars(step,run,signal,priority):null,...names.map(name=>{const pending=field(name,step,run,target,name==='windstoten',signal,priority);return name==='ptype'?pending.catch(error=>{if(signal?.aborted)throw error;return null;}):pending;})]),raw=Object.fromEntries(names.map((name,i)=>[name,values[i]]));
 const f={nativeSource:true,regional:true,gustPeriod:step.gustPeriod,rainSourceHours:step.rainSourceHours,windArrowsStandard:!!run.native.windArrowsStandard};
 for(const [source,dest] of [['temp','t2m'],['dauwpunt','td2m'],['neerslag','rain'],['cumul','ptot'],['zicht','vis'],['cloud_total','tcc'],['sneeuwhoogte','sdep']])if(raw[source])f[dest]=raw[source][0];
 if(['neerslag','cumul'].some(n=>raw[n]&&missingCells(run.native.meta.parameters[n].gaps,step.lead)))f.rainGaps=true;
 if(f.vis)f.vis=noFalseFog(f.vis);
 if(raw.temperature_850hPa)f.t850=raw.temperature_850hPa[0];
 if(raw.cape)f.cape=Float32Array.from(raw.cape[0],v=>Number.isFinite(v)&&v>=0?v:NaN);
 if(raw.snow_depth)f.sdep=Float32Array.from(raw.snow_depth[0],v=>Number.isFinite(v)&&v>=0?v*100:NaN);
 if(raw.zon){f.sun=Float32Array.from(raw.zon[0],v=>Number.isFinite(v)&&v>=0&&v<=60?v:NaN);f.sunSourceHours=1;f.sunPeriod=60;f.sunEstimated=false;}
 if(raw.regen)f.rainNow=raw.regen[0];
 if(raw.sneeuw1)f.snow1=raw.sneeuw1[0];
 if(raw.sneeuw3)f.snow3=raw.sneeuw3[0];
 if(raw.sneeuwsom)f.snowSum=raw.sneeuwsom[0];
 if(raw.radar){f.radar=raw.radar[0];f.radarKind=run.native.meta.parameters.radar.radarKind;}
 if(raw.wolkenbasis){const info=run.native.meta.parameters.wolkenbasis,data=cloudBaseData(raw.wolkenbasis[0],info);f.cloudBase=data.values;f.cloudBaseStatus=data.status;f.cloudBaseKind=info.kind;}
 if(raw.wind){[f.u,f.v]=raw.wind;f.ws=Float32Array.from(f.u,(u,i)=>Math.hypot(u,f.v[i])*3.6);}
 if(lines)f.lines=lines;
 if(raw.stootmax)f.gustMax=raw.stootmax[0];
 for(const [name,unit,line,step,bold] of [['wind100',3.6,'druk',1,5],['wind300',3600/1852,'hoogte300',8,40]])if(raw[name]){
  [f.u,f.v]=windVector(raw[name],run.native.meta.parameters[name]);
  f[name]=Float32Array.from(raw[name][0],v=>v*unit);
  f.lines={values:raw[line][0],grid:target,step,bold};
 }
 if(raw.windstoten)f.gust=Float32Array.from(raw.windstoten[0],v=>v*3.6);
 if(raw.druk&&!raw.wind100)f.msl=Float32Array.from(raw.druk[0],p=>p/100);
 if(raw.bewolking){[f.cloudHigh,f.cloudMiddle,f.cloudLow]=raw.bewolking.map(layer=>Float32Array.from(layer,v=>Number.isFinite(v)&&v>=0&&v<=1?100*v:NaN));f.clouds=f.cloudHigh;}
 if(raw.bewolking&&!f.tcc)f.tcc=Float32Array.from(raw.bewolking[0],(_,i)=>100*(1-raw.bewolking.reduce((v,layer)=>v*(1-fraction(layer[i])),1)));
 if(raw.bewolking||raw.cloud_total)f.cloudTotal=f.tcc;
 if(f.rain){
  const n=f.rain.length;f.rate=Float32Array.from(f.rain,v=>Math.max(0,v));f.precipKind=new Uint8Array(n);f.strength=new Uint8Array(n);
  for(let i=0;i<n;i++)if(f.rate[i]>=.045){const code=raw.ptype?.[0][i];f.precipKind[i]=step.ptypeSource==='arome-hydrometeor-hour'&&[1,2,4,9].includes(code)?code:8;f.strength[i]=Math.max(0,[.05,.2,.5,1,2,5,10].findLastIndex(v=>f.rate[i]>=v));}
  f.ptypeMap=f.precipKind;
 }
 return f;
}
