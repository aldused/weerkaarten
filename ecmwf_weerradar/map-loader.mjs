import {DEFAULT_IFS_MODEL,isDirectIFS,nativeIFSLatest} from './native-ifs.mjs';
// Prefetch only the selected native ECMWF manifest, alongside the main bundle.
const model=new URLSearchParams(location.search).get('model')||DEFAULT_IFS_MODEL;
if(isDirectIFS(model)){
 window.weerlabLatest=fetch(nativeIFSLatest(model),{cache:'no-cache',signal:AbortSignal.timeout(10000)}).then(r=>{if(!r.ok)throw Error('ECMWF-modelinformatie niet bereikbaar');return r.json();});
 window.weerlabLatest.catch(()=>{});
}
await import(document.getElementById('app-loader').dataset.appSrc);
