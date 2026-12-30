import {rainCatalog,hasRainRaster} from './rain-catalog.js?v=20261230-windkracht';
import {cloudCatalog} from './cloud-catalog.js?v=20261230-windkracht';
import {validateFeed} from './forecast-core.js?v=20261230-windkracht';
export async function significantCatalog(key,standard,signal,options={}){
 const run=standard.runs[0];
 let rainUnavailable;
 async function exact(p){
  try{const feed=validateFeed(await p,key);return feed.runs[0].id===run.id&&Date.parse(feed.runs[0].time)===Date.parse(run.time)?feed:null;}
  catch(error){if(signal?.aborted)throw error;if(error?.name==='RainOutage')rainUnavailable=error.message;return null;}
 }
 if(!hasRainRaster(key))return standard;
 const rain=options.rain||rainCatalog,cloud=options.cloud||cloudCatalog;
 const [r,c]=await Promise.all([exact(rain(key,'rain',standard,signal)),exact(cloud(key,key==='ecmwf'?'cloud_total':'bewolking',signal))]);
 return {...standard,updated:standard.updated+'-significant-'+(r?.updated||'standard')+'-'+(c?.updated||'standard'),significant:{rain:r,cloud:c,total:key==='ecmwf',...(rainUnavailable?{rainUnavailable}:{})}};
}
