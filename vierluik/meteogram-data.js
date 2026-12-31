import {cloudTime} from './cloud-catalog.js?v=20261230-tvgetallen';
const BASE='https://harmonie-data.weerlab.nl/';
export const pointModels=new Set(['harmonie','harmonie46','icond2','icond2ruc','ecmwf']);
const wanted=['temp','dauwpunt','wind','windstoten','neerslag','bewolking','bewolking_hr','druk','cape','wolkenbasis'];
export function nearest(g,lat,lon){
 if(!g||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<g.lat_min||lat>g.lat_max||lon<g.lon_min||lon>g.lon_max||g.n_lat<2||g.n_lon<2||g.n_lat*g.n_lon>1000000)return null;
 const y=Math.round((lat-g.lat_min)/(g.lat_max-g.lat_min)*(g.n_lat-1)),x=Math.round((lon-g.lon_min)/(g.lon_max-g.lon_min)*(g.n_lon-1));
 return {index:y*g.n_lon+x,lat:g.lat_min+y*(g.lat_max-g.lat_min)/(g.n_lat-1),lon:g.lon_min+x*(g.lon_max-g.lon_min)/(g.n_lon-1)};
}
const magnitude=v=>v?.length===2&&v.every(Number.isFinite)?Math.hypot(...v):null;
const scalar=v=>Number.isFinite(v?.[0])?v[0]:null;
const direction=v=>magnitude(v)>0?(Math.atan2(-v[0],-v[1])*180/Math.PI+360)%360:null;
export const beaufort=v=>Number.isFinite(v)?[.3,1.6,3.4,5.5,8,10.8,13.9,17.2,20.8,24.5,28.5,32.7].filter(n=>v>=n).length:null;
export function decodePoint(buffer,p){
 const size=p.bytes_per_value|| (p.dtype==='float32'?4:1),v=new DataView(buffer);if(buffer.byteLength!==p.steps*p.components*size)throw Error('Onvolledig puntbestand');
 const get=i=>{const x=p.dtype==='float32'?v.getFloat32(i*size,true):p.dtype==='u8lin'?v.getUint8(i)/255:(v.getUint8(i)/(p.scale||16))**(p.power||2);return Number.isFinite(x)?x:null;};
 return Array.from({length:p.steps},(_,i)=>Array.from({length:p.components},(_,c)=>get(i*p.components+c)));
}
async function readJson(fetcher,url,signal){const r=await fetcher(url,{cache:'no-store',signal});if(!r.ok)throw Error('Modelindex niet beschikbaar');return r.json();}
async function range(fetcher,url,offset,length,signal){const r=await fetcher(url,{headers:{Range:`bytes=${offset}-${offset+length-1}`},signal,cache:'no-store'});if(r.status!==206){try{await r.body?.cancel();}catch{}throw Error('Kleine modelquery niet beschikbaar');}const b=await r.arrayBuffer();if(b.byteLength!==length)throw Error('Onvolledig modelbereik');return {b,etag:r.headers.get('etag')};}
function timesOf(m){const t=m.tijden.map(cloudTime);if(t.length<2||t.length>400||t.some((x,i)=>i&&x<=t[i-1]))throw Error('Ongeldige tijdas');return t;}
export function transform(times,raw){
 let sum=0,complete=true;
 return times.map((t,i)=>{const a=k=>raw[k]?.[i],rain=scalar(a('neerslag')),cloud=a('bewolking_hr')||a('bewolking'),base=scalar(a('wolkenbasis')),p=scalar(a('druk'));if(rain===null||rain<0)complete=false;else sum+=rain;
 const cv=j=>Number.isFinite(cloud?.[j])&&cloud[j]>=0&&cloud[j]<=1.00001?Math.min(100,cloud[j]*100):null;
 return {t,temp:scalar(a('temp')),dew:scalar(a('dauwpunt')),wind:magnitude(a('wind')),gust:magnitude(a('windstoten')),direction:direction(a('wind')),rain:rain>=0&&rain!==null?rain:null,total:complete?sum:null,low:cv(2),mid:cv(1),high:cv(0),base:base!==null&&base>=0&&base<9999?base:null,pressure:p!==null&&p>70000&&p<120000?p/100:null,cape:scalar(a('cape'))};});
}
async function fromTile({model,run,lat,lon,signal,base,fetcher,core}){
 const key=model==='harmonie'?'harmonie43':model;
 if(!core?.Loader)throw Error('Modeltijdserie-module ontbreekt');
 const loader=new core.Loader(base+'tijdseries',{fetch:async(url,opts={})=>{const r=await fetcher(url,{...opts,signal});if(opts.headers?.Range&&r.status!==206){try{await r.body?.cancel();}catch{}throw Error('Tegeldownload zonder bytebereik geweigerd');}return r;}});
 const list=await loader.runs(key),match=list.runs.find(x=>Date.parse(x.run)===run&&x.status==='complete');
 if(!match||!/^\d{10}_\d{14}\.json$/.test(match.manifest))throw Error('Geen complete tijdserie voor exact deze kaart-run');
 const man=await loader.manifest(key,match.manifest);if(Date.parse(man.run)!==run||!/^\d{10}_\d{14}\.bin$/.test(man.bin))throw Error('Tijdserie hoort niet bij kaart-run');
 const p=await loader.point(key,man,lat,lon);if(!p.inside)throw Error('Buiten het modelrooster');
 const get=(k,i)=>Number.isFinite(p.raw[k]?.v[i])?p.raw[k].v[i]:null,vec=(keys,i)=>keys.map(k=>get(k,i));let sum=0,complete=true;
 const rows=p.valid.map((t,i)=>{const rain=get('precip',i),wind=vec(['u10','v10'],i);if(rain===null){if(i>0)complete=false;}else sum+=rain;return {t,temp:get('t2m',i),dew:get('td2m',i),wind:magnitude(wind),gust:get('gust',i),direction:direction(wind),rain,total:complete?sum:null,low:get('lcc',i),mid:get('mcc',i),high:get('hcc',i),base:get('cbh',i),pressure:get('msl',i),cape:get('cape',i)};});
 return {model,run,lat,lon,times:p.valid,rows,periodic:model==='ecmwf',grids:{tile:p.point},errors:[],cloudBasePending:false};
}
async function iconBase({model,run,lat,lon,times,signal,base,fetcher}){
 const url=base+model+'_canvas_meta.json',meta=await readJson(fetcher,url,signal),p=meta.parameters.wolkenbasis;
 if(Date.parse(meta.run_utc)!==run||!p||p.source_run_utc&&Date.parse(p.source_run_utc)!==run||!new RegExp('^'+model+'_data_wolkenbasis(?:_[0-9]{10}_[a-f0-9]{12})?\\.bin$').test(p.file))return null;
 const g=p.grid||meta.grid,pt=nearest(g,lat,lon);if(!pt)return null;const t=timesOf(meta),urlBin=base+p.file,{b,etag}=await range(fetcher,urlBin,0,16,signal),h=new DataView(b),n=g.n_lat*g.n_lon;if(h.getUint16(0,true)!==g.n_lat||h.getUint16(2,true)!==g.n_lon||h.getUint16(4,true)!==t.length||h.getUint16(6,true)!==1||h.getUint8(8)!==0||!etag)return null;
 let next=0;const values=Array(times.length).fill(null),lookup=new Map(t.map((v,i)=>[v,i]));await Promise.all(Array.from({length:6},async()=>{while(next<times.length){const i=next++,step=lookup.get(times[i]);if(step===undefined)continue;const r=await range(fetcher,urlBin,16+4*(step*n+pt.index),4,signal);if(r.etag!==etag)throw Error('Wolkenbasisbron vernieuwd');const x=new DataView(r.b).getFloat32(0,true);values[i]=Number.isFinite(x)&&x>=0&&x<9999?x:null;}}));
 if(JSON.stringify(await readJson(fetcher,url,signal))!==JSON.stringify(meta))return null;return {values,ceiling:p.source==='DWD CEILING minus HSURF'};
}
async function rucPoint({model,run,lat,lon,signal,base,fetcher}){
 const path=base+'icond2ruc_canvas_meta.json',meta=await readJson(fetcher,path,signal);if(Date.parse(meta.run_utc)!==run)throw Error('Puntdata en kaart zijn nog niet dezelfde modelrun');
 const times=timesOf(meta),raw={},errors=[],grids={};const jobs=[];
 for(const k of wanted){const p=meta.parameters[k];if(!p||!/^icond2ruc_data_[a-z0-9_]+\.bin$/.test(p.file))continue;const g=p.grid||meta.grid,pt=nearest(g,lat,lon);if(!pt)continue;const url=base+p.file;
 try{const h=await range(fetcher,url,0,16,signal),v=new DataView(h.b);if(v.getUint16(0,true)!==g.n_lat||v.getUint16(2,true)!==g.n_lon||v.getUint16(4,true)!==times.length||v.getUint16(6,true)!==p.components||!h.etag)throw Error('Onjuiste header');const type=v.getUint8(8),sz=type===0?4:1,n=g.n_lat*g.n_lon;raw[k]=Array.from({length:times.length},()=>Array(p.components).fill(null));grids[k]=pt;
 for(let t=0;t<times.length;t++)for(let c=0;c<p.components;c++)jobs.push(async()=>{try{const q=await range(fetcher,url,16+((t*p.components+c)*n+pt.index)*sz,sz,signal);if(q.etag!==h.etag)throw Error('Bronrun gewijzigd');const d=new DataView(q.b),x=type===0?d.getFloat32(0,true):type===2?d.getUint8(0)/255:(d.getUint8(0)/(p.scale||16))**(p.power||2);raw[k][t][c]=Number.isFinite(x)?x:null;}catch(e){if(signal?.aborted)throw e;errors.push(k);}});
 }catch(e){if(signal?.aborted)throw e;errors.push(k);}}
 let next=0;await Promise.all(Array.from({length:10},async()=>{while(next<jobs.length)await jobs[next++]();}));if(JSON.stringify(await readJson(fetcher,path,signal))!==JSON.stringify(meta))throw Error('Bronrun gewijzigd tijdens laden');
 for(const k of new Set(errors))delete raw[k];if(!raw.temp||!raw.wind)throw Error('Temperatuur of wind niet beschikbaar');return {model,run,lat,lon,times,rows:transform(times,raw),grids,errors,cloudBasePending:false};
}
export async function loadMeteogram({model,run,lat,lon,signal,base=BASE,fetcher=fetch,onCore,core=globalThis.TSCore}){
 if(!pointModels.has(model))throw Error('Meteogram voor dit model volgt. Kies HARMONIE 43/46, ECMWF IFS, ICON-D2 of ICON-RUC.');
 if(model==='ecmwf')return fromTile({model,run,lat,lon,signal,base,fetcher,core});
 if(model==='icond2ruc'){const d=await rucPoint({model,run,lat,lon,signal,base,fetcher});const cb=await iconBase({model,run,lat,lon,times:d.times,signal,base,fetcher}).catch(()=>null);if(cb){d.rows=d.rows.map((r,i)=>({...r,base:cb.values[i]}));d.ceiling=cb.ceiling;}return d;}
 const tile=fromTile({model,run,lat,lon,signal,base,fetcher,core}).catch(()=>null);
 const url=base+`point-source/${model}/meta.json`;let meta;try{meta=await readJson(fetcher,url,signal);}catch(e){const d=await tile;if(d)return d;throw e;}if(Date.parse(meta.run_utc)!==run){const d=await tile;if(d)return d;throw Error('Puntdata en kaart zijn nog niet dezelfde modelrun; probeer het opnieuw zodra de update klaar is.');}
 const times=timesOf(meta),raw={},errors=[],grids={};
 await Promise.all(wanted.filter(k=>meta.parameters[k]).map(async k=>{const p=meta.parameters[k],pt=nearest(p.grid,lat,lon);if(!pt)return;try{
  if(p.key!==`point-source/${model}/${k}.bin`||p.steps!==times.length||p.components<1||p.components>3||!['float32','u8sqrt','u8lin'].includes(p.dtype))throw Error('Ongeldige bronmetadata');
  const stride=p.steps*p.components*(p.bytes_per_value||4),{b}=await range(fetcher,base+p.key,16+pt.index*stride,stride,signal);raw[k]=decodePoint(b,p);grids[k]=pt;
 }catch(e){if(signal?.aborted)throw e;errors.push(k);}}));
 if(JSON.stringify(await readJson(fetcher,url,signal))!==JSON.stringify(meta))throw Error('Modelrun werd vernieuwd tijdens het laden. Probeer opnieuw.');
 if(!raw.temp||!raw.wind)throw Error('Temperatuur- of winddata ontbreken voor dit punt.');
 const result=()=>({run,times,rows:transform(times,raw),grids,errors,model,lat,lon,cloudBasePending:!raw.wolkenbasis});
 // Publish only after the exact-run compact tile is joined, avoiding transient coarse cloud values.

 const original=await tile,merged=result(),lookup=new Map(original?.rows.map(r=>[r.t,r])||[]);
 if(original){merged.rows=merged.rows.map(r=>{const t=lookup.get(r.t);return t?{...r,low:t.low??r.low,mid:t.mid??r.mid,high:t.high??r.high,base:t.base,cape:r.cape??t.cape}:r;});const early=original.rows.filter(r=>r.t<times[0]);if(early.length){merged.rows=[...early,...merged.rows];merged.times=merged.rows.map(r=>r.t);}}
 if(model==='icond2'&&!merged.rows.some(r=>Number.isFinite(r.base))){const cb=await iconBase({model,run,lat,lon,times:merged.times,signal,base,fetcher}).catch(()=>null);if(cb){merged.rows=merged.rows.map((r,i)=>({...r,base:cb.values[i]}));merged.ceiling=cb.ceiling;}}
 return {...merged,cloudBasePending:false};
}
