// Open tabs follow new model runs and new versions of the page by themselves.
export const VISIBLE_REFRESH=3*60*1000,HIDDEN_REFRESH=5*60*1000,VERSION_CHECK=5*60*1000,IDLE=2*60*1000,RETRY=30*60*1000;
export const refreshAfter=hidden=>hidden?HIDDEN_REFRESH:VISIBLE_REFRESH;
export const pageVersion=text=>/\bapp\.js\?v=([\w.-]+)/.exec(text||'')?.[1]??null;
// Never reload while somebody is using the page. A version that did not arrive after one
// reload (an old copy in a cache) is not tried again for half an hour.
export function mayReload({own,online,hidden,busy,lastInput,tried,now}){
 if(!own||!online||own===online)return false;
 if(tried?.version===online&&now-tried.at<RETRY)return false;
 return !busy&&(hidden||now-lastInput>=IDLE);
}
const key='weerlab.vierluik.update.v1';
export function followVersion({own,busy,save}){
 let lastInput=Date.now(),lastCheck=Date.now(),online=null,checking=false;
 const watch=target=>{for(const type of ['pointerdown','pointermove','wheel','keydown','touchstart'])
   target.addEventListener(type,()=>{lastInput=Date.now();},{passive:true,capture:true});};
 watch(window);
 // The maps are frames of their own; use inside them does not reach this window.
 document.addEventListener('load',e=>{if(e.target.tagName==='IFRAME')watch(e.target.contentWindow);},true);
 const tried=()=>{try{return JSON.parse(sessionStorage.getItem(key));}catch{return null;}};
 const ready=()=>mayReload({own,online,hidden:document.hidden,busy:busy(),lastInput,tried:tried(),now:Date.now()});
 async function check(){
   if(checking)return;
   checking=true;
   try{
     if(Date.now()-lastCheck>=VERSION_CHECK){
       lastCheck=Date.now();
       const r=await fetch(location.pathname,{cache:'no-store',signal:AbortSignal.timeout(15000)});
       if(r.ok)online=pageVersion(await r.text())??online;
     }
     if(!ready())return;
     // Replace the cached copy first, otherwise the reload may show the old page again.
     const fresh=await fetch(location.href,{cache:'reload',signal:AbortSignal.timeout(15000)});
     if(!fresh.ok||pageVersion(await fresh.text())!==online||!ready())return;
     // Without this note a stale cache could cause a reload loop, so no note means no reload.
     sessionStorage.setItem(key,JSON.stringify({version:online,at:Date.now()}));
     save();location.reload();
   }catch{/* offline or signed out: the next check tries again */}
   finally{checking=false;}
 }
 setInterval(check,30000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
}
