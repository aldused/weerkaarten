import {nativeCatalog} from './native-catalog.js?v=20261226-regen';
import {cloudCatalog,hasRadarSource,radarCatalog} from './cloud-catalog.js?v=20261226-overige';
import {windCatalog,hasWindRaster,regularWindFeed} from './wind-catalog.js?v=20261226-windfull';
import {rainCatalog,hasRainRaster,regularRainFeed} from './rain-catalog.js?v=20261226-regen';
import {significantCatalog} from './significant-catalog.js?v=20261226-significant';
import {scalarCatalog,isScalarMode,regularScalarFeed} from './scalar-catalog.js?v=20261226-overige';
const nativeModels=new Set(['arome','ukv','gfs','iconeu']);
const models=new Set(['harmonie','harmonie46','icond2','icond2ruc','ecmwf',...nativeModels]);
export async function readCatalog(key,mode='standard',signal){
 if(!models.has(key))throw Error('Onbekend model');
 if(mode==='clouds'||mode==='cloudbase')return cloudCatalog(key,mode==='cloudbase'?'wolkenbasis':'bewolking',signal);
 if(mode==='radar'&&hasRadarSource(key)){
   try{return await radarCatalog(key,signal);}
   catch(error){if(signal?.aborted)throw error;}
 }
 if(nativeModels.has(key))return nativeCatalog(key,signal,mode==='radar'?'rain':mode);
 const response=await fetch('https://data.weerlab.nl/modelkaarten-benelux/'+key+'/runs.json',{cache:'no-store',signal});
 if(!response.ok)throw Error('Modelserver tijdelijk niet bereikbaar');
 const standard=await response.json();
 if(mode==='significant')return significantCatalog(key,standard,signal);
 if(isScalarMode(mode)){try{return await scalarCatalog(key,mode,standard,signal);}catch(error){if(signal?.aborted)throw error;return regularScalarFeed(standard);}}
 if(mode==='wind'||mode==='gust'){
  if(hasWindRaster(key)){
   try{return await windCatalog(key,mode,standard,signal);}
   catch(error){if(signal?.aborted)throw error;}
  }
  return regularWindFeed(standard);
 }
 if(['rain','rainSum','radar'].includes(mode)){
  if(hasRainRaster(key)){try{return await rainCatalog(key,mode,standard,signal);}catch(error){if(signal?.aborted)throw error;}}
  return regularRainFeed(standard);
 }
 return standard;
}
