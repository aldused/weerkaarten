import {RainOutage,hasRainOutage} from './rain-gaps.js?v=20261230-windkracht';
const CLOUD_SOURCES={
 gfs:{meta:'gfs_native_canvas_meta.json',file:/^gfs-native\/\d{10}\/gfs_native_data_bewolking\.bin$/,liveRegional:true},
 iconeu:{meta:'icon_eu_native_canvas_meta.json',file:/^icon-eu-native\/\d{10}\/icon_eu_native_data_bewolking\.bin$/,liveRegional:true},
 harmonie:{meta:'harmonie_canvas_meta.json',file:/^harmonie_data_bewolking\.bin$/},
 harmonie46:{meta:'harmonie46_canvas_meta.json',file:/^harmonie46_data_bewolking\.bin$/},
 icond2:{meta:'icond2_canvas_meta.json',file:/^icond2_data_bewolking\.bin$/},
 icond2ruc:{meta:'icond2ruc_canvas_meta.json',file:/^icond2ruc_data_bewolking\.bin$/,liveRegional:true},
 ecmwf:{meta:'ecmwf_native_canvas_meta.json',file:/^ecmwf-native\/\d{10}\/ecmwf_native_data_bewolking\.bin$/},
 arome:{meta:'arome_native_canvas_meta.json',file:/^arome-native\/\d{10}\/arome_native_data_bewolking\.bin$/},
 ukv:{meta:'ukv_native_canvas_meta.json',file:/^ukv-native\/\d{10}\/ukv_native_data_bewolking\.bin$/}
};
const CLOUD_HR_FILES={harmonie:'wolken_native_bewolking.bin',harmonie46:'harmonie46_native_bewolking.bin'};
function exactCloudGrid(g){
 if(!g||![g.lat_min,g.lat_max,g.lon_min,g.lon_max].every(Number.isFinite)||g.lat_min>=g.lat_max||g.lon_min>=g.lon_max||
   !Number.isInteger(g.n_lat)||!Number.isInteger(g.n_lon)||g.n_lat<2||g.n_lon<2||g.n_lat*g.n_lon>400000)return null;
 return {lon0:g.lon_min,lat0:g.lat_max,dx:(g.lon_max-g.lon_min)/(g.n_lon-1),dy:-(g.lat_max-g.lat_min)/(g.n_lat-1),w:g.n_lon,h:g.n_lat,nativeCloud:true};
}
// The device counts, not the pane: four maps side by side on a laptop are each narrower than a phone.
// Chrome's downlink estimate sags after small requests, so only a truly slow line gets the coarse grid.
export function preferHighResolutionCloud(nav=globalThis.navigator,screen=globalThis.screen){
 const c=nav?.connection,side=Math.min(screen?.width,screen?.height);
 return !(side>0&&side<=500)&&!c?.saveData&&!['slow-2g','2g','3g'].includes(c?.effectiveType)&&!(c?.downlink>0&&c.downlink<1)&&!(nav?.deviceMemory>0&&nav.deviceMemory<=4);
}
const CLOUD_BASE_FILES={
 iconeu:/^icon-eu-native\/\d{10}\/icon_eu_native_data_wolkenbasis\.bin$/,
 harmonie:/^harmonie_data_wolkenbasis\.bin$/,
 harmonie46:/^harmonie46_data_wolkenbasis\.bin$/,
 icond2:/^icond2_data_wolkenbasis(?:_\d{10}_[a-f0-9]{12})?\.bin$/,
 icond2ruc:/^icond2ruc_data_wolkenbasis(?:_\d{10}_[a-f0-9]{12})?\.bin$/,
 ecmwf:/^ecmwf-native\/\d{10}\/ecmwf_(?:native_data_wolkenbasis|om_data_wolkenbasis_\d{10}_[a-f0-9]{12})\.bin$/,
 arome:/^arome-native\/\d{10}\/arome_native_data_wolkenbasis\.bin$/,
 ukv:/^ukv-native\/\d{10}\/ukv_native_data_wolkenbasis\.bin$/
};
const RADAR_FILES={
 harmonie:/^harmonie_data_radar\.bin$/,
 harmonie46:/^harmonie46_data_(?:radar|regenrate)\.bin$/,
 icond2:/^icond2_data_radar\.bin$/
};
export const hasRadarSource=key=>Object.hasOwn(RADAR_FILES,key);
export function cloudTime(value){
 if(typeof value!=='string')throw Error('Wolkentijd ontbreekt');
 if(/(Z|[+-]\d\d:\d\d)$/.test(value)){const t=Date.parse(value);if(!Number.isFinite(t))throw Error('Ongeldige wolkentijd');return t;}
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(value))throw Error('Ongeldige lokale wolkentijd');
 // Regional metadata uses local Dutch time without an offset.
 const desired=Date.parse(value+'Z');let utc=desired;
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 for(let i=0;i<3;i++){const p=Object.fromEntries(fmt.formatToParts(new Date(utc)).map(p=>[p.type,p.value]));const local=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);const correction=desired-local;if(!correction)return utc;utc+=correction;}
 throw Error('Lokale wolkentijd bestaat niet');
}
export function cloudCatalog(key,field='bewolking',signal,fine=preferHighResolutionCloud()){
 if(!['bewolking','wolkenbasis','cloud_total'].includes(field)||field==='cloud_total'&&key!=='ecmwf')throw Error('Onbekend wolkenveld');
 return singleFieldCatalog(key,field,signal,fine);
}
export function radarCatalog(key,signal){
 return singleFieldCatalog(key,'radar',signal);
}
async function singleFieldCatalog(key,field,signal,fine=false){
 const config=CLOUD_SOURCES[key],base=field==='wolkenbasis',radar=field==='radar',total=field==='cloud_total';
 const filePattern=radar?RADAR_FILES[key]:base?CLOUD_BASE_FILES[key]:total?/^ecmwf-native\/\d{10}\/ecmwf_native_data_cloud_total\.bin$/:config?.file;
 if(!config||(radar&&!filePattern))throw Error('Onbekende modelbron');
 const read=async()=>{const r=await fetch('https://harmonie-data.weerlab.nl/'+config.meta,{headers:{Accept:'application/json'},cache:'no-store',signal});if(!r.ok)throw Error('Wolkenindex niet beschikbaar');return r.json();};
 const meta=await read();
 if(key==='icond2ruc'&&meta.model!=='ICON-D2-RUC')throw Error('Geen ICON-RUC-bron');
 const parentRun=Date.parse(meta.run_utc),g=meta.grid;
 let info=meta.parameters?.[field],highResolution=false;
 const hr=meta.parameters?.[field+'_hr'];
 const hrName=field==='bewolking'?CLOUD_HR_FILES[key]:base&&['harmonie','harmonie46'].includes(key)?key+'_native_wolkenbasis.bin':null;
 if(hr&&hrName&&fine&&hr.file===hrName&&hr.components===(base?1:3)&&exactCloudGrid(hr.grid)){
  try{
   const header=await fetch('https://harmonie-data.weerlab.nl/'+hr.file,{method:'HEAD',cache:'no-store',signal});
   if(header.ok&&header.headers.get('ETag')){info=hr;highResolution=true;}
  }catch(error){if(signal?.aborted)throw error;}
 }
 if(radar&&hasRainOutage(meta))throw new RainOutage();
 const run=base&&info?.source_run_utc?Date.parse(info.source_run_utc):parentRun;
 if(!Number.isFinite(run)||!Number.isFinite(parentRun)||!g||g.n_lat<2||g.n_lon<2||g.n_lat*g.n_lon>1000000||!Array.isArray(meta.tijden)||!meta.tijden.length||meta.tijden.length>400)throw Error('Ongeldige wolkenbron');
 const age=Date.now()-parentRun;
 if(config.liveRegional&&(age< -3600000||age>24*3600000))throw Error('Modelrun is verouderd');
 if((!info&&!base)||(info&&(info.components!==(base||radar||total?1:3)||!(highResolution||filePattern?.test(info.file)))))throw Error('Ongeldig modelbestand');
 const radarKind=!radar?undefined:key==='icond2'&&/\bdbz_cmax\b/i.test(info.label)?'column':
   info.source_method==='instantaneous_rain_marshall_palmer_v1'?'instant':undefined;
 if(radar&&!radarKind)throw Error('Onbekende radarbron');
 const id=new Date(run).toISOString().replace(/[-:T]/g,'').slice(0,10),parentId=new Date(parentRun).toISOString().replace(/[-:T]/g,'').slice(0,10);
 if(info?.file.includes('/')&&!info.file.includes('/'+parentId+'/'))throw Error('Wolkenbestand hoort bij andere run');
 let etag;
 if(info&&!info.file.includes('/')){
  const header=await fetch('https://harmonie-data.weerlab.nl/'+info.file,{method:'HEAD',cache:'no-store',signal});
  if(!header.ok){await header.body?.cancel();throw Error('Wolkenbestand niet beschikbaar');}
  etag=header.headers.get('ETag')?.replace(/^W\//,'');if(!etag)throw Error('Wolkenbron mist versie');
  const after=await read();if(JSON.stringify(after)!==JSON.stringify(meta))throw Error('Wolkenrun wijzigt tijdens het ophalen');
 }
 const parameter=info?{file:info.file,components:info.components,grid:info.grid,scale:info.scale,power:info.power,etag,radarKind,kind:info.kind,label:info.label,clearSky:info.clear_sky_value,source:info.source,sourceHours:info.source_interval_hours,highResolution}:null;
 const version=JSON.stringify({id,field,updated:meta.bijgewerkt,etag,times:meta.tijden,parameter});
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(version));
 const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,16);
 let prior=-Infinity;
 const allSteps=meta.tijden.map((valid,index)=>{const t=cloudTime(valid),lead=(t-run)/3600000;if(!Number.isInteger(lead)||lead<0||t<=prior)throw Error('Wolkenuren lopen niet op');prior=t;return {lead,valid:new Date(t).toISOString(),nativeIndex:index,keys:[radar?'radar':base?'cloudBase':total?'tcc':'clouds'],asset:key+'-'+id+'-'+hash+index.toString(16).padStart(4,'0')+'.json'};});
 const end=Date.parse(info?.valid_until),steps=Number.isFinite(end)?allSteps.filter(s=>Date.parse(s.valid)<=end):allSteps;
 const exact=field==='bewolking'||radar||total||base&&info?exactCloudGrid(info?.grid||g):null;
 if(radar&&exact){delete exact.nativeCloud;exact.nativeRain=true;}
 const target=exact||{lon0:.5,lat0:56,dx:.025,dy:-.025,w:433,h:281};
 return {schema:1,key,updated:field+'-'+hash,grid:target,runs:[{id,time:new Date(run).toISOString(),enc:{},regional:true,steps,native:{key,version:hash,singleField:field,wholeFile:!!info&&!info.file.includes('/'),meta:{grid:g,parameters:parameter?{[field]:parameter}:{},times:allSteps.map(s=>s.valid),source:meta.source,attribution:meta.attribution}}}]};
}
