import {nativeCatalog} from './native-catalog.js?v=20261231-arome-phase';
import {cloudCatalog,hasRadarSource,radarCatalog} from './cloud-catalog.js?v=20261230-tvgetallen';
import {windCatalog,hasWindRaster,regularWindFeed} from './wind-catalog.js?v=20261230-tvgetallen';
import {rainCatalog,hasRainRaster,regularRainFeed} from './rain-catalog.js?v=20261230-tvgetallen';
import {significantCatalog} from './significant-catalog.js?v=20261230-tvgetallen';
import {scalarCatalog,isScalarMode,regularScalarFeed} from './scalar-catalog.js?v=20261230-tvgetallen';
import {hasQuarters,quarterCatalog} from './quarter.js?v=20261230-tvgetallen';
import {hasMomentFile,momentCatalog,momentModels,momentMissing,momentFailed,isSnowfall,snowfallMissing,snowfallFailed} from './rain-moment.js?v=20261230-tvgetallen';
import {hasWindExtra,isWindExtra,windExtraCatalog,windExtraMissing,windExtraFailed} from './wind-extra.js?v=20261230-tvgetallen';
import {hasStandard,packsReady} from './pack-check.js?v=20261230-tvgetallen';
const nativeModels=new Set(['arome','ukv','gfs','iconeu']);
const models=new Set(['harmonie','harmonie46','icond2','icond2ruc','ecmwf',...nativeModels]);
export async function readCatalog(key,mode='standard',signal){
 if(!models.has(key))throw Error('Onbekend model');
 if(['clouds','cloudtotal','cloudbase'].includes(mode)){
   const field=mode==='cloudbase'?'wolkenbasis':mode==='cloudtotal'&&key==='ecmwf'?'cloud_total':'bewolking',feed=await cloudCatalog(key,field,signal);
   const fine=Object.values(feed.runs[0].native.meta.parameters).some(p=>p.highResolution);
   return fine&&!await packsReady(feed,signal)?cloudCatalog(key,field,signal,false):feed;
 }
 // Never fall back to an hourly sum here: an empty, labelled panel is honest.
 if(isSnowfall(mode)){
   let momentUnavailable=snowfallMissing(key,mode);
   if(hasMomentFile(key)&&!(key==='ecmwf'&&mode==='snow1')){
     try{return await momentCatalog(key,signal,mode);}
     catch(error){if(signal?.aborted)throw error;}
     momentUnavailable=snowfallFailed;
   }
   return {...await readCatalog(key,'standard',signal),momentUnavailable};
 }
 if(isWindExtra(mode)){
   let momentUnavailable=windExtraMissing;
   if(hasWindExtra(key)){
     try{return await windExtraCatalog(key,mode,signal);}
     catch(error){if(signal?.aborted)throw error;}
     momentUnavailable=windExtraFailed;
   }
   return {...await readCatalog(key,'standard',signal),momentUnavailable};
 }
 if(mode==='rainNow'){
   let momentUnavailable=momentMissing,outage;
   if(momentModels.has(key)){
     try{
       if(hasMomentFile(key)){try{return await momentCatalog(key,signal);}catch(error){if(signal?.aborted||!key.startsWith('harmonie'))throw error;}}
       const feed=await radarCatalog(key,signal);
       if(feed.runs[0].native.meta.parameters.radar?.radarKind==='instant')return feed;
     }catch(error){if(signal?.aborted)throw error;if(error?.name==='RainOutage')outage=error.message;}
     momentUnavailable=outage||momentFailed;
   }
   return {...await readCatalog(key,'standard',signal),momentUnavailable};
 }
 // Without quarters the hourly amount is shown, and labelled as a whole hour.
 if(mode==='rainQuarter'){
   if(hasQuarters(key)){
     try{return await quarterCatalog(key,signal);}
     catch(error){if(signal?.aborted)throw error;}
   }
   return readCatalog(key,'rain',signal);
 }
 // Radar and rain rate come from one index, so they never show two different runs.
 if(mode==='radar'&&(key.startsWith('harmonie')||key==='icond2')){
   try{return await momentCatalog(key,signal,'radar');}
   catch(error){if(signal?.aborted)throw error;}
 }
 if(mode==='radar'&&hasRadarSource(key)){
   try{return await radarCatalog(key,signal);}
   catch(error){if(signal?.aborted)throw error;}
 }
 if(nativeModels.has(key))return nativeCatalog(key,signal,mode==='radar'?'rain':mode);
 const response=await fetch('https://data.weerlab.nl/modelkaarten-benelux/'+key+'/runs.json',{cache:'no-store',signal});
 if(!response.ok)throw Error('Modelserver tijdelijk niet bereikbaar');
 const standard=await response.json();
 // Any error here selects the standard map, so a missing pack may simply throw.
 const withPacks=async feed=>{
  if(hasStandard(standard,mode)&&!await packsReady(feed,signal))throw Error('Uurpakket nog niet beschikbaar');
  return feed;
 };
 if(mode==='significant'){
  const ready=async pending=>{const feed=await pending;if(!await packsReady(feed,signal))throw Error('Uurpakket nog niet beschikbaar');return feed;};
  return significantCatalog(key,standard,signal,{rain:(...a)=>ready(rainCatalog(...a)),cloud:(...a)=>ready(cloudCatalog(...a))});
 }
 if(isScalarMode(mode)){try{return await withPacks(await scalarCatalog(key,mode,standard,signal));}catch(error){if(signal?.aborted)throw error;return regularScalarFeed(standard);}}
 if(mode==='wind'||mode==='gust'){
  if(hasWindRaster(key)){
   try{return await withPacks(await windCatalog(key,mode,standard,signal));}
   catch(error){if(signal?.aborted)throw error;}
  }
  return regularWindFeed(standard);
 }
 if(['rain','rainSum','radar'].includes(mode)){
  if(hasRainRaster(key)){try{return await withPacks(await rainCatalog(key,mode,standard,signal));}catch(error){
   if(signal?.aborted)throw error;
   if(error?.name==='RainOutage')return {...regularRainFeed(standard),rainUnavailable:error.message};
  }}
  return regularRainFeed(standard);
 }
 return standard;
}
