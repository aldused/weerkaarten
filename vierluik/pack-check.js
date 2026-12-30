// Hourly packs are published a few minutes after a model run. Without them one hour
// costs the whole source file, up to 100 MB. Until the packs of exactly this source
// version are there, the page uses the standard map of the same run instead.
import {cleanPackEtag,packSlot,packSourcePattern} from './hour-pack.js?v=20261227-uurblokken';
const known=new Set(),avoid=new Map();
const sources=feed=>{const native=feed?.runs?.[0]?.native;return native?.wholeFile?Object.values(native.meta.parameters).filter(p=>p.etag&&!p.optional&&packSourcePattern.test(p.file)):[];};
// A map that could not be drawn from these packs gets the standard map for two minutes.
export function avoidPacks(feed,now=Date.now()){
 for(const {file,etag} of sources(feed)){known.delete(file+'|'+etag);avoid.set(file+'|'+etag,now+120000);}
 if(avoid.size>200)avoid.delete(avoid.keys().next().value);
}
async function packReady({file,etag},signal,fetcher){
 const key=file+'|'+etag;
 if((avoid.get(key)||0)>Date.now())return false;
 if(known.has(key))return true;
 try{
  const limit=AbortSignal.timeout(4000);
  const r=await fetcher('https://harmonie-data.weerlab.nl/vierluik-uren/'+packSlot(file)+'.json?etag='+encodeURIComponent(etag),
   {cache:'no-store',signal:signal?AbortSignal.any([signal,limit]):limit});
  if(!r.ok){await r.body?.cancel();return false;}
  const index=await r.json();
  if(index.file!==file||cleanPackEtag(index.sourceEtag)!==cleanPackEtag(etag))return false;
 }catch(error){if(signal?.aborted)throw error;return false;}
 if(known.size>200)known.clear();
 known.add(key);
 return true;
}
export async function packsReady(feed,signal,fetcher=fetch){
 const files=sources(feed);
 // The standard map cannot mark missing precipitation cells, so keep the source then.
 if(files.some(p=>p.gaps))return true;
 return (await Promise.all(files.map(p=>packReady(p,signal,fetcher)))).every(Boolean);
}
const standardFields={wind:['ws','u','v'],gust:['gustNative','ws','u','v'],rain:['rain'],rainSum:['ptot'],t2m:['t2m'],td2m:['td2m'],rh:['t2m','td2m'],
 windchill:['t2m','ws'],vis:['vis'],t850:['t850'],sdep:['sdep'],sun:['sun'],sunTotal:['sun']};
// Only fall back when the standard map really has this layer for every hour.
export const hasStandard=(standard,mode)=>!!standardFields[mode]&&standard.runs[0].steps.length>0&&
 standard.runs[0].steps.every(s=>standardFields[mode].every(k=>s.keys.includes(k)));
