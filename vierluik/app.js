import {createMeteogram} from "./meteogram.js?v=20261231-cloudbars";
import {regionNames,regionHome,validRegion,regionalBestShape} from './regions.js?v=20261231-regio-png';
import {sunTimes,hourLight} from './daylight.js?v=20261220-uren';
import {createFrameCache,preloadPolicy,preloadTimes} from './frame-cache.js?v=20261127-kaartbuffer';
import {sunshineWindow,sunshineTotalLevels,sunshineTotalColors} from './sunshine.js?v=20261226-overige';
import {elevationLabels,freezingLevels,freezingLegend} from './height-levels.js?v=20261230-tvgetallen';
import {readCatalog} from './data-source.js?v=20261231-arome-phase';
import {VISIBLE_REFRESH,refreshAfter,followVersion} from './self-update.js?v=20261230-tvgetallen';
import {avoidPacks} from './pack-check.js?v=20261230-tvgetallen';
import {moveCard,normalizeCardOrder} from './card-order.js';
import {visibilityScale} from './visibility-labels.js?v=20261230-tvgetallen';
import {runStatus} from './run-status.js?v=20261230-tvgetallen';
import {intensityScale,accumulationScale,snowScale,snowfallScaleFor} from './rain-scale.js?v=20261230-tvgetallen';
import {fogSightLegend,windDetailColors,windDetailTicks} from './rain-render.js?v=20261230-tvgetallen';
import {momentExplanation,momentTime,isMoment,isSnowfall,snowfallExplanation} from './rain-moment.js?v=20261230-tvgetallen';
import {radarScale,radarSources,radarExplanation} from './radar-reflectivity.js?v=20261230-tvgetallen';
import {cloudBaseLevels,cloudBaseScale,heightLabels} from './cloud-base.js?v=20261230-tvgetallen';
import {cloudColor,cloudRgbLegend,cloudMixLegend,cloudLowFirstLegend,cloudLowFirstNote,cloudVeilLegend,cloudVeilTicks} from './clouds.js?v=20261230-tvgetallen';
import {HOUR,dayKey,validateFeed,comparisonTimes,hasForecastTime,closestIndex} from './forecast-core.js?v=20261230-tvgetallen';
import {precipitationColors,precipitationShades,precipitationGroups,precipitationTicks} from './precipitation-type.js?v=20261231-frontal-melt';
import {SIZES,videoTimes,videoSeconds,makeVideo,encoderConfig} from './video.js?v=20261230-tvgetallen';
'use strict';
const $ = id => document.getElementById(id);
const iconPaths = {
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
  sliders:'<path d="M4 7h7m4 0h5M4 17h3m4 0h9"/><circle cx="13" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  maximize:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  grip:'<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="3" stroke-linecap="round"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  cloud:'<path d="M6 18a4.5 4.5 0 0 1-.3-9 6.5 6.5 0 0 1 12.2 1.8A3.7 3.7 0 1 1 18 18Z"/>',
  thermometer:'<path d="M9 14.5V5a3 3 0 0 1 6 0v9.5a5 5 0 1 1-6 0ZM12 8v9"/><circle cx="12" cy="18" r="1"/>',
  wind:'<path d="M3 8h12a3 3 0 1 0-3-3M3 12h16a2.5 2.5 0 1 1-2.5 2.5M3 16h6a2.5 2.5 0 1 1-2.5 2.5"/>',
  droplet:'<path d="M12 3C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/>',
  download:'<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>',
  film:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3Z"/>',
  link:'<path d="m10 14 4-4m-5 7-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m-2 10a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-1 1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
  locate:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  play:'<path d="m9 5 10 7-10 7Z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  previous:'<path d="m14 6-6 6 6 6"/>',next:'<path d="m10 6 6 6-6 6"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] || ''}</svg>`;
function paintIcons(root=document){root.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));}
paintIcons();
const cards = [
  {model:'harmonie',short:'H43',name:'HARMONIE 43',resolution:'2 km',color:'#147b86'},
  {model:'icond2',short:'D2',name:'ICON-D2',resolution:'2,2 km',color:'#b18a39'},
  {model:'ecmwf',short:'IFS',name:'ECMWF IFS',resolution:'0,1°',color:'#3f8471'},
  {model:'harmonie46',short:'H46',name:'HARMONIE 46',resolution:'2 km · exp.',color:'#6272b0'},
];
const definitions = {...Object.fromEntries(cards.map(c=>[c.model,{...c}])),
 icond2ruc:{model:'icond2ruc',short:'RUC',name:'ICON-RUC',resolution:'2,2 km · 14 u',color:'#329878'},
 arome:{model:'arome',short:'AROME',name:'AROME HD 1.3',resolution:'1,3 km',color:'#8b6bae'},ukv:{model:'ukv',short:'UKV',name:'UKMO UKV 2 km',resolution:'2 km',color:'#bb9338'},
 gfs:{model:'gfs',short:'GFS',name:'GFS',resolution:'0,25°',color:'#4673a0'},
 iconeu:{model:'iconeu',short:'EU',name:'ICON-EU',resolution:'ca. 7 km',color:'#9d6947'}
};
const cloudRamp=which=>Array.from({length:11},(_,i)=>'rgb('+cloudColor(...[0,1,2].map(n=>n===which?i*10:0)).join(',')+')');
const isCloudLayer=layer=>['clouds','cloudTotal','cloudLowFirst','cloudRgb','cloudHigh','cloudMiddle','cloudLow'].includes(layer);
import {isWindExtra,windExtraExplanation} from './wind-extra.js?v=20261230-tvgetallen';
const isWindLayer=layer=>['ws','windDir','gust'].includes(layer)||isWindExtra(layer);
import {capeLegend,humidityLegend,temperatureLegend,sunColors,sunTicks,scalarLayers} from './scalar-colors.js?v=20261230-tvgetallen';
import {isScalarMode} from './scalar-catalog.js?v=20261230-tvgetallen';
import {significantTicks,significantSwatch,significantShades} from './significant-detail.js?v=20261231-frontal-melt';
const isRainLayer=layer=>['rate','rateQuarter','rainNow','radar','ptot','snow1','snow3','snowSum'].includes(layer);
const rainWindowHours=()=>Number($('rain-window').value);
const catalogModeFor=layer=>layer==='ptot'&&isShortSum(rainWindowHours())?'rain':['weather','ptypeMap'].includes(layer)?'significant':layer==='rate'?'rain':layer==='rateQuarter'?'rainQuarter':isMoment(layer)||isWindExtra(layer)?layer:layer==='ptot'?'rainSum':layer==='gust'?'gust':isWindLayer(layer)?'wind':layer==='radar'?'radar':layer==='cloudBase'?'cloudbase':layer==='cloudTotal'?'cloudtotal':isCloudLayer(layer)?'clouds':isScalarMode(layer)?layer:'standard';
import {meanWindColors,meanWindTicks,gustColors,gustTicks,beaufortColors,jetColors,jetMarks,windForceMarks,meanWindMsTicks,meanWindUnitLabel,meanWindMenuValue,meanWindMenuUnit} from './wind-colors.js?v=20261231-windeenheden';
import {QUARTER,hasQuarters,quarterExplanation,quarterTimes,sourceTime,leadText} from './quarter.js?v=20261230-tvgetallen';
import {isShortSum} from './rain-sum.js?v=20261230-tvgetallen';
const layers={cloudBase:'Wolkenbasis',clouds:'Bewolking H/M/L',cloudTotal:'Totale bewolking',cloudLowFirst:'Bewolking L/M/H',cloudRgb:'Wolkenlagen (RGB)',cloudHigh:'Hoge bewolking',cloudMiddle:'Middelbare bewolking',cloudLow:'Lage bewolking',vis:'Zicht',td2m:'Dauwpunt',rh:'Luchtvochtigheid',cape:'CAPE',windchill:'Gevoelstemperatuur',rate:'Neerslag',rateQuarter:'Neerslag per kwartier',rainNow:'Neerslag, moment',radar:'Gesimuleerde radar',weather:'Significant weer',t2m:'Temperatuur',ws:'Windkracht',windDir:'Windrichting',gust:'Windstoten',gustMax:'Hoogste windstoot sinds modelstart',wind100:'Wind op 100 m',wind300:'Wind op 300 hPa',ptot:'Neerslagsom',ptypeMap:'Neerslagtype',t850:'Temperatuur 850 hPa',t500:'Temperatuur 500 hPa',frz:'0 °C-niveau',sdep:'Sneeuwhoogte',snow1:'Sneeuwval 1 uur',snow3:'Sneeuwval 3 uur',snowSum:'Sneeuwval sinds modelstart',sun:'Zonduur',sunTotal:'Zonuren · dagsom'};
const units={cloudBase:'m / ft',clouds:'%',cloudTotal:'%',cloudLowFirst:'%',cloudRgb:'%',cloudHigh:'%',cloudMiddle:'%',cloudLow:'%',vis:'m / km',td2m:'°C',rh:'%',cape:'J/kg',windchill:'°C',rate:'mm/u',rateQuarter:'mm/u',rainNow:'mm/u',radar:'dBZ',weather:'°C / mm/u',t2m:'°C',t850:'°C',t500:'°C',ws:'Bft',windDir:'10 m',gust:'km/u',gustMax:'km/u',wind100:'km/u',wind300:'kt',ptot:'mm',frz:'m / ft',sdep:'cm',snow1:'cm',snow3:'cm',snowSum:'cm',sun:'min/uur',sunTotal:'uur',ptypeMap:''};
const MODEL_KEYS=Object.keys(definitions);
const state={index:0,layer:'weather',sync:true,playing:false,catalogs:null,times:[],followNow:true,catalogMode:'standard'};
const timeFormatter=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dateFormatter=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'long',day:'numeric',month:'long'});
const shortDateFormatter=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric',month:'short'});
const dayFormatter=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',day:'numeric',month:'short'});
const runFormatter=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const currentTime=()=>new Date(state.times[state.index]??Date.now());
const pointInfoStorage='weerlab.vierluik.point-info.v1';
try{$('point-info').checked=localStorage.getItem(pointInfoStorage)==='1';}catch{}
// AROME has gaps north of 55.08. With that map open, all maps stop there together.
const northLimit=()=>shownModels().includes('arome')?55.05:55.95;
const chosenRegion=()=>validRegion($('region-select').value);
const details=()=>({region:chosenRegion(),northLimit:northLimit(),headerSpace:$('maps').dataset.layout==='4'?42:0,narrowHeader:$('maps').dataset.shape==='grid'&&matchMedia('(min-width: 700px)').matches,pointInfo:$('point-info').checked,values:$('show-values').checked,province:$('provinces').checked,direction:$('arrows').checked,pressure:$('pressure').checked,fog:$('fog').checked,windKmh:$('wind-style').value!=='bft',windMs:$('wind-style').value==='ms',radarCells:$('radar-style').value==='cells',quad:$('maps').dataset.layout==='4'});
const actualLegends = new Map();
let lastLegend;
const policy=()=>preloadPolicy(navigator.connection,navigator.deviceMemory,matchMedia('(max-width: 700px)').matches);
const readAsset=createFrameCache((policy().limited?8:24)*1024**2,200,
 payload=>payload instanceof Uint8Array?payload.byteLength:Object.values(payload).reduce((bytes,frame)=>bytes+2*frame.length,0),
 async (url,signal,priority)=>{
   const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),priority});
   if(!response.ok)throw Error('Live modelbestand niet beschikbaar');
   // Losse uurbestanden (.bin) zijn gzip-bytes; de zesuursblokken JSON met base64.
   return url.endsWith('.bin')?new Uint8Array(await response.arrayBuffer()):response.json();
 });
window.readVierluikAsset=(url,signal,priority)=>readAsset(url,url,signal,priority);
window.hasVierluikAsset=readAsset.has;
const frameReady=[];
let presented=null,selectionVersion=0,activeLoad=null,warmLoad=null,selectionTimer,warmTimer,busyTimer;
let direction=1;
const runDateFormatter=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',day:'numeric',month:'short'});
function cancelWarm(){
 clearTimeout(warmTimer);warmLoad?.controller.abort();warmLoad=null;
}
function markBusy(){
 clearTimeout(busyTimer);
 busyTimer=setTimeout(()=>{$('maps').classList.add('updating');$('map-progress').hidden=false;},180);
}
function clearBusy(){
 clearTimeout(busyTimer);$('maps').classList.remove('updating');$('map-progress').hidden=true;
}
function stopSelection(){
 selectionVersion++;clearTimeout(selectionTimer);activeLoad?.abort();activeLoad=null;cancelWarm();
}
function warmFrames(selections){
 if(warmLoad)return;
 clearTimeout(warmTimer);
 const limit=policy();
 if(document.hidden||!limit.ahead)return;
 // Daily sums may need an entire day's source grids. Only prepare the next
 // sum, and only while playing.
 const times=preloadTimes(state.times,state.index,direction,limit,state.playing);
 const daily=selections[0].layer==='sunTotal'||!!selections[0].rainHours;
 if(!times.length||(daily&&!state.playing))return;
 warmTimer=setTimeout(async ()=>{
   const controller=new AbortController(),start=state.index;
   const load={controller,selections,index:start};warmLoad=load;
   const signal=controller.signal;
   const ordered=selections.map((selection,i)=>({selection,i}));
   const maps=$('maps');
   ordered.sort((a,b)=>Math.abs($(`card-${a.i}`).offsetLeft-maps.scrollLeft-maps.offsetLeft)-
     Math.abs($(`card-${b.i}`).offsetLeft-maps.scrollLeft-maps.offsetLeft));
   try{
     if(!limit.limited&&!daily){
       await Promise.all(ordered.map(({selection,i})=>
         $(`frame-${i}`).contentWindow.preloadVierluikAssets(selection,times.slice(0,3).map(t=>frameTime(selection,t)),signal)));
     }
     for(const [offset,time] of (daily?times.slice(0,1):times).entries()){
       const decode=offset<(state.playing?4:3);
       // Native sources can need multiple range requests for one forecast hour.
       const serial=[], parallel=[];
       for(const {selection,i} of ordered){
         const map=$(`frame-${i}`).contentWindow;
         const warm=()=>map.preloadVierluikMap(selection,frameTime(selection,time),signal,decode);
         if(limit.limited||selection.feed.runs[0].native)serial.push(warm);
         else parallel.push(warm);
       }
       if(signal.aborted||activeLoad)return;
       await Promise.all(parallel.map(warm=>warm()));
       const batchSize=limit.limited?1:2;
       for(let i=0;i<serial.length;i+=batchSize){
         if(signal.aborted||activeLoad)return;
         await Promise.all(serial.slice(i,i+batchSize).map(warm=>warm()));
       }
       await new Promise(resolve=>setTimeout(resolve,25));
     }
   }finally{
     if(warmLoad===load){
       warmLoad=null;
       if(!activeLoad&&presented&&state.index!==start)warmFrames(presented.selections);
     }
   }
 },state.playing?0:limit.delay);
}
function requestSelection(debounce=0){
 const version=++selectionVersion;
 clearTimeout(selectionTimer);clearTimeout(warmTimer);markBusy();
 if(catalogModeFor(state.layer)!==state.catalogMode||!state.catalogs)return;
 const cached=makeSelections().every((selection,i)=>
   $(`frame-${i}`)?.contentWindow?.isVierluikMapCached?.(selection));
 if(debounce&&!cached)selectionTimer=setTimeout(()=>prepareSelection(version),debounce);
 else prepareSelection(version,cached);
}
// The map draws quarters as ordinary intensity; `shown` is the layer the page offers.
const isQuarter=()=>state.layer==='rateQuarter';
const layerTime=(layer,feed,stamp)=>layer==='rateQuarter'?sourceTime(feed,stamp):isMoment(layer)||isWindExtra(layer)?momentTime(feed,stamp):stamp;
const frameTime=(selection,stamp)=>layerTime(selection.shown,selection.feed,stamp);
// The timeline follows the models on screen, without any setting.
function shownCards(){
 const {layout,focus}=$('maps').dataset,n=Number(layout);
 return n===1?[Number(focus)]:cardOrder.slice(0,n);
}
const shownModels=()=>shownCards().map(i=>cards[i].model);
const timesFor=catalogs=>(isQuarter()?quarterTimes:comparisonTimes)(catalogs,shownModels());
function makeSelections(stamp=currentTime().getTime()){
 return cards.map(({model})=>{const selection={model,shown:state.layer,layer:isQuarter()?'rate':state.layer,time:layerTime(state.layer,state.catalogs[model],stamp),feed:state.catalogs[model],sunStart:state.sunStart,rainHours:state.layer==='ptot'?Number($('rain-window').value):0};selection.missingNote=endNote(selection);return selection;});
}
async function prepareSelection(version,cached=false){
 if(version!==selectionVersion||!state.times.length||!state.catalogs||catalogModeFor(state.layer)!==state.catalogMode)return;
 const oldLoad=activeLoad,oldWarm=warmLoad,controller=new AbortController(),signal=controller.signal;
 activeLoad=controller;
 const selections=makeSelections(),stamp=currentTime().getTime();
 const pending=selections.map(async (selection,i)=>{
   const frame=await frameReady[i];
   signal.throwIfAborted();
   return frame.prepareVierluikMap(selection,signal);
 });
 // Let identical forecast assets join the new selection before releasing the
 // preceding one, including assets serving several adjacent hours.
 const sameSource=oldWarm?.selections.every((prior,i)=>prior.feed===selections[i].feed&&prior.layer===selections[i].layer);
 if(oldWarm&&(!sameSource||(!cached&&Math.abs(state.index-oldWarm.index)>3))){
   warmLoad=null;
   setTimeout(()=>oldWarm.controller.abort(),0);
 }
 setTimeout(()=>oldLoad?.abort(),0);
 try{
   const ready=await Promise.all(pending);
   if(version!==selectionVersion)return;
   const results=ready.map((prepared,i)=>$(`frame-${i}`).contentWindow.presentVierluikMap(prepared));
   presented={selections,time:stamp};renderRunStatus();
   for(const [i,result] of results.entries())updatePresentedCard(i,selections[i],result);
   updateMobileTabs();
   const firstReady=results.find(result=>result.ready);
   if(firstReady)actualLegends.set(state.layer,firstReady.legend);
   else actualLegends.delete(state.layer);
   updatePresentedTime();
   const priorLayer=$('legend-title').dataset.layer;
   if(priorLayer!==state.layer||['sunTotal','ptot'].includes(state.layer)||lastLegend!==firstReady?.legend){
     lastLegend=firstReady?.legend;$('legend-title').dataset.layer=state.layer;
     renderLegend();
   }
   clearBusy();
   if(results.some(result=>result.failed)){
     results.forEach((result,i)=>{if(result.failed)avoidPacks(selections[i].feed);});
     scheduleRecovery();
   }
   else{recoveries=0;clearTimeout(recoveryTimer);}
   warmFrames(selections);
   if(state.playing)scheduleNext();
 }catch(error){
   if(version!==selectionVersion)return;
   clearBusy();showToast('De kaarten konden niet worden bijgewerkt. Probeer opnieuw te verversen.');
   console.error(error);
 }finally{if(activeLoad===controller)activeLoad=null;}
}
function updatePresentedTime(){
 const time=new Date(presented.time);
 const date=dateFormatter.format(time),iso=time.toISOString();
 $('valid-clock').textContent=timeFormatter.format(time);$('valid-clock').dateTime=iso;
 $('valid-date').textContent=date[0].toUpperCase()+date.slice(1);
 const count=presented.selections.filter(s=>hasForecastTime(s.feed,frameTime(s,time.getTime()))).length;
 $('time-range-summary').textContent=`${count} van ${presented.selections.length} modellen op dit tijdstip`;
}
function command(index,values){const frame=$(`frame-${index}`);frame?.contentWindow?.postMessage({type:'map-command',sunStart:state.sunStart,...values},location.origin);}
function broadcast(values,except=-1){cards.forEach((c,i)=>{if(i!==except)command(i,values);});}
function showToast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>$('toast').hidden=true,2800);}
function showInfo(title,html){$('info-title').textContent=title;$('info-body').innerHTML=html;$('info-dialog').showModal();}
function updatePresentedCard(index,selection,result){
 const d=definitions[selection.model],layer=selection.shown,run=new Date(selection.feed.runs[0].time);
 const card=$(`card-${index}`),time=card.querySelector('.card-time');
 card.style.setProperty('--model',d.color);card.querySelector('.model-mark').textContent=d.short;
 const resolution=card.querySelector('.resolution'),g=result.significantGrid||selection.feed.grid;
 if(['weather','ptypeMap'].includes(layer)&&result.significantRain){
   const compact=x=>x.toFixed(1).replace('.',',').replace(/,0$/,'');
   resolution.textContent=compact(g.dx*111.2*Math.cos(52*Math.PI/180))+'×'+compact(Math.abs(g.dy)*111.2)+' km'+(selection.model==='harmonie46'?' · exp.':'');
   resolution.title='Werkelijk aangeleverd neerslagrooster; wolken en neerslagtype behouden eigen bronrooster.';
 }else if(['weather','ptypeMap'].includes(layer)&&selection.feed.significant){resolution.textContent='standaardraster';resolution.title='Fijner neerslagveld ontbreekt voor dezelfde run of dit uur.';}else if((isCloudLayer(layer)&&g?.nativeCloud)||(isWindLayer(layer)&&g?.nativeWind)||(isRainLayer(layer)&&g?.nativeRain)){
   const ns=Math.abs(g.dy)*111.2,ew=g.dx*111.2*Math.cos(52*Math.PI/180);
   const compact=x=>x.toFixed(1).replace('.',',').replace(/,0$/,'');
   resolution.textContent=compact(ew)+'×'+compact(ns)+' km'+(selection.model==='harmonie46'?' · exp.':'');
   resolution.title='Aangeleverd '+(isRainLayer(layer)?'neerslagrooster':isWindLayer(layer)?'windrooster':'wolkenrooster')+': '+g.w+' × '+g.h+' punten; afstanden circa op 52° NB. Geen verzonnen detail.';
 }else if((scalarLayers.has(layer)||isMoment(layer)||isWindExtra(layer))&&result.available===false){
   resolution.textContent='geen bronveld';resolution.title='Geen bruikbare modelwaarde voor deze tijd.';
 }else if(scalarLayers.has(layer)&&g){
   const compact=x=>x.toFixed(1).replace('.',',').replace(/,0$/,'');
   resolution.textContent=(g.nativeScalar||g.nativeCloud?'':'standaard · ')+compact(g.dx*111.2*Math.cos(52*Math.PI/180))+'×'+compact(Math.abs(g.dy)*111.2)+' km'+(selection.model==='harmonie46'?' · exp.':'');
   resolution.title=(g.nativeScalar||g.nativeCloud?'Origineel aangeleverd bronrooster':'Standaard weergaverooster (geen hogere modelresolutie)')+'; '+g.w+' × '+g.h+' punten. Geen hogere resolutie gesuggereerd.';
 }else if((isWindLayer(layer)&&g?.windFallback)||(isRainLayer(layer)&&g?.rainFallback)){resolution.textContent='standaardraster';resolution.title='Detailbron tijdelijk niet beschikbaar: bestaande kaartinterpolatie, geen hogere modelresolutie.';}else{resolution.textContent=d.resolution;resolution.removeAttribute('title');}
 const meta=card.querySelector('.model-meta');
 const runClock=runFormatter.format(run);
 meta.querySelector('.run-label').textContent=runClock.replace(/:00$/,'')+'Z';
 meta.title=`Run ${runDateFormatter.format(run)} ${runFormatter.format(run)} UTC`;
 // The trial layer states run, lead time and the nature of the field together.
 const moment=isMoment(layer)||isWindExtra(layer);card.dataset.moment=moment?'yes':'no';
 if(moment)meta.querySelector('.run-label').textContent=dayFormatter.format(run)+' '+runClock.replace(/:00$/,'')+'Z'+(result.available?' · +'+Math.round((selection.time-run)/HOUR)+' u':'');
 card.querySelector('iframe').title=d.name+': '+layers[layer];
 const period=layer==='gust'?result.period:null,baseKind=layer==='cloudBase'?result.cloudBaseKind:null;
 card.querySelector('.map-label-text').textContent=(result.visibilityKind==='estimated'&&layer==='vis'?'Geschat zicht':layer==='rateQuarter'?'Neerslag':layers[layer])+(baseKind==='ceiling'?' · ceiling >50%':
   moment&&result.available?' '+timeFormatter.format(selection.time)+(selection.model==='ecmwf'?' · elke 3 uur':''):
   layer==='rateQuarter'?result.rainSourceHours>1?' · '+result.rainSourceHours+'-uursbron':(selection.feed.quarter?' · kwartier ':' · heel uur ')+timeFormatter.format(selection.time-(selection.feed.quarter?QUARTER:HOUR))+'–'+timeFormatter.format(selection.time):
   layer==='radar'&&result.radarKind?' · '+radarSources[result.radarKind]:
   baseKind==='ukv_cbh'?' · ≥2,5 oktas':['weather','rate'].includes(layer)&&result.rainSourceHours>1?' · '+result.rainSourceHours+'-uursbron':period?` · ${period} uur`:layer==='sun'&&result.sunSourceHours>1?' · uurgemiddelde':layer==='ptot'&&result.rainEstimated?' · tijdvak geschat':'')+(result.rainGaps?' · donker gestreept: geen gegevens':'');
 card.querySelector('.layer-unit').textContent=layer==='ws'?meanWindUnitLabel($('wind-style').value):units[layer];
 card.dataset.sourceLabel=!!result.rainGaps||(layer==='vis'&&result.visibilityKind==='estimated')||(layer==='ptot'&&result.rainEstimated)||layer==='radar'||layer==='rateQuarter'||moment&&result.available||['weather','rate'].includes(layer)&&result.rainSourceHours>1||!!period||!!baseKind||layer==='sun'&&result.sunSourceHours>1?'yes':'no';
 card.querySelector('.lead-time').textContent=result.ready?leadText(selection.time-run):'';
 if(!card.classList.contains('focused'))card.querySelector('.card-expand').setAttribute('aria-label',`${d.name} vergroten`);
 time.classList.remove('loading');
 time.classList.toggle('error',!!result.failed);time.classList.toggle('missing',!!(result.missing||result.incomplete)&&!result.failed);
 time.textContent=result.failed?'Kaart tijdelijk niet beschikbaar':result.incomplete?'Onvolledig tijdvak':result.missing?selection.missingNote:
   `${shortDateFormatter.format(selection.time)} · ${timeFormatter.format(selection.time)} NL`;
 time.title=result.failed||result.incomplete||result.missing?time.textContent:`Geldig: ${dateFormatter.format(selection.time)} om ${timeFormatter.format(selection.time)} Nederlandse tijd`;
}
const orderStorage='weerlab:v4:kaartvolgorde';
function restoreCardOrder(){
 try{return normalizeCardOrder(JSON.parse(localStorage.getItem(orderStorage)),cards.length);}
 catch{return normalizeCardOrder(null,cards.length);}
}
let cardOrder=restoreCardOrder(),cardDrag=null;
function storeCardOrder(){saveTab();try{localStorage.setItem(orderStorage,JSON.stringify(cardOrder));}catch{}}
function updateMobileTabs(){
 const focus=$('focus-model'),selected=focus.value;
 for(const id of cardOrder){
  const d=definitions[cards[id].model],option=focus.querySelector('option[value="'+id+'"]');
  option.textContent=d.name;
 }
 if([...focus.options].some((option,i)=>+option.value!==cardOrder[i])){
  const options=cardOrder.map(id=>focus.querySelector('option[value="'+id+'"]'));
  focus.replaceChildren(...options);focus.value=selected;
 }
 document.querySelectorAll('.mobile-models button').forEach((b,pos)=>{
  const id=cardOrder[pos],d=definitions[cards[id].model];
  b.dataset.card=id;b.textContent=d.short;b.style.setProperty('--model',d.color);
  b.setAttribute('aria-label','Spring naar kaart '+(pos+1)+': '+d.name);
  b.setAttribute('aria-controls','card-'+id);
 });
}
function applyCardOrder(){
 cardOrder.forEach((id,pos)=>{
  const el=$('card-'+id);
  if(!el)return;
  el.style.order=pos;el.dataset.position=pos;
  el.setAttribute('aria-label','Modelkaart '+(pos+1));
  el.querySelector('.model-picker label').textContent='Model voor kaart '+(pos+1);
  el.querySelector('.card-grip').setAttribute('aria-label','Kaart '+(pos+1)+' verplaatsen. Gebruik pijltjes, Home of End.');
 });
 updateMobileTabs();
 resizeNavigation();renderRunStatus();
}
function reorderCard(id,pos){
 const from=cardOrder.indexOf(id);
 if(from===pos||from<0||pos<0||pos>=Number($('maps').dataset.layout))return;
 cardOrder=moveCard(cardOrder,id,pos);
 storeCardOrder();applyCardOrder();followShownModels();
 const el=$('card-'+id);
 el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
 showToast(definitions[cards[id].model].name+' staat nu op plek '+(pos+1)+'.');
}
function cardDropAt(x,y){
 const maps=$('maps'),bounds=maps.getBoundingClientRect();
 if(x<bounds.left||x>bounds.right||y<bounds.top||y>bounds.bottom)return null;
 for(const [pos,id] of cardOrder.entries()){
  if(pos>=Number(maps.dataset.layout))break;
  const r=$('card-'+id).getBoundingClientRect();
  if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)return pos;
 }
 return null;
}
function paintCardDrop(d){
 const pos=cardDropAt(d.x,d.y);
 if(d.target!==pos){
  if(d.target!==null)$('card-'+cardOrder[d.target]).classList.remove('card-drop-target');
  d.target=pos;
  if(pos!==null&&cardOrder[pos]!==d.id)$('card-'+cardOrder[pos]).classList.add('card-drop-target');
 }
}
function scrollDuringCardDrag(){
 const d=cardDrag;
 if(!d?.active)return;
 const maps=$('maps'),r=maps.getBoundingClientRect();
 const vertical=maps.dataset.layout==='2'&&matchMedia('(max-width: 699px)').matches;
 const extent=vertical?r.height:r.width,n=vertical?d.y-r.top:d.x-r.left;
 if(d.x>=r.left&&d.x<=r.right&&d.y>=r.top&&d.y<=r.bottom){
  const velocity=n<35?-(35-n)/4:n>extent-35?(n-extent+35)/4:0;
  if(velocity){if(vertical)maps.scrollTop+=velocity;else maps.scrollLeft+=velocity;}
  paintCardDrop(d);
 }
 d.raf=requestAnimationFrame(scrollDuringCardDrag);
}
function attachCardReordering(header,id){
 const grip=header.querySelector('.card-grip');
 header.addEventListener('pointerdown',e=>{
  const layout=$('maps').dataset.layout;
  if(e.button!==0||!e.isPrimary||cardDrag||layout==='1'||document.querySelector('.map-card.focused'))return;
  if(!grip.contains(e.target)&&(layout!=='4'||e.target.closest('button,select,input,label,a')))return;
  header.setPointerCapture(e.pointerId);
  cardDrag={id,pointer:e.pointerId,x:e.clientX,y:e.clientY,originX:e.clientX,originY:e.clientY,target:null,active:false};
 });
 header.addEventListener('pointermove',e=>{
  const d=cardDrag;if(!d||d.pointer!==e.pointerId)return;
  d.x=e.clientX;d.y=e.clientY;
  if(!d.active&&Math.hypot(d.x-d.originX,d.y-d.originY)>=5){
   d.active=true;$('maps').classList.add('card-order-dragging');$('card-'+id).classList.add('card-order-source');
   scrollDuringCardDrag();
  }
  if(d.active){e.preventDefault();paintCardDrop(d);}
 });
 const finish=(e,commit)=>{
  const d=cardDrag;if(!d||d.pointer!==e.pointerId)return;
  const pos=commit&&d.active?cardDropAt(e.clientX,e.clientY):null;
  cardDrag=null;cancelAnimationFrame(d.raf);
  $('maps').classList.remove('card-order-dragging');$('card-'+id).classList.remove('card-order-source');
  if(d.target!==null)$('card-'+cardOrder[d.target]).classList.remove('card-drop-target');
  if(pos!==null)reorderCard(id,pos);
 };
 header.addEventListener('pointerup',e=>finish(e,true));
 header.addEventListener('pointercancel',e=>finish(e,false));
 header.addEventListener('lostpointercapture',e=>finish(e,false));
 grip.addEventListener('keydown',e=>{
  const current=cardOrder.indexOf(id),last=Number($('maps').dataset.layout)-1;
  const row=last===3&&$('maps').dataset.shape==='grid'&&matchMedia('(min-width: 700px)').matches?2:1;
  const where={ArrowLeft:current-1,ArrowUp:current-row,ArrowRight:current+1,ArrowDown:current+row,Home:0,End:last}[e.key];
  if(where===undefined||last<1)return;
  e.preventDefault();e.stopPropagation();reorderCard(id,where);
 });
}
function setActive(i){
 const maps=$('maps'),card=$('card-'+i);
 if(!card)return;
 const vertical=maps.dataset.layout==='2'&&matchMedia('(max-width: 699px)').matches;
 const behavior=matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
 maps.scrollTo(vertical?{top:card.offsetTop,behavior}:{left:card.offsetLeft,behavior});
}
function resizeNavigation(){
 const maps=$('maps'),narrow=matchMedia('(max-width: 699px)').matches,layout=Number(maps.dataset.layout);
 const nav=document.querySelector('.mobile-models');
 nav.hidden=narrow?layout===1:maps.scrollWidth<=maps.clientWidth+2;
 [...nav.querySelectorAll('button[data-card]')].forEach((b,pos)=>b.hidden=pos>=layout);
}
const MAP_URL='map.html?v=20261231-meteogram';
let sharedMap;
// weerlab.nl levert map.html met max-age=0 en zonder validator: vier iframes zouden
// het elk opnieuw downloaden (4 × 72 KB). Haal het één keer op en geef alle kaarten
// dezelfde blob-kopie; <base> houdt relatieve imports en links gelijk aan het origineel.
function mapSource(){
 sharedMap??=fetch(MAP_URL,{priority:'high'}).then(response=>{
   if(!response.ok)throw Error('map.html niet beschikbaar');
   return response.text();
 }).then(html=>{
   const base=`<base href="${new URL(MAP_URL,location.href).href}">`;
   return URL.createObjectURL(new Blob([html.replace(/<head>/i,'<head>'+base)],{type:'text/html'}));
 }).catch(()=>MAP_URL);
 return sharedMap;
}
mapSource();
function buildCards(){
 $('maps').innerHTML=cards.map((c,i)=>`<article class="map-card" id="card-${i}" style="--model:${c.color}" aria-label="Modelkaart ${i+1}"><header class="card-header"><button type="button" class="icon-button card-grip" title="Sleep deze kaart naar een andere plek">${icon('grip')}</button><span class="model-mark" aria-hidden="true">${c.short}</span><div class="model-picker"><label class="sr" for="model-${i}">Model voor kaart ${i+1}</label><select class="model-select" id="model-${i}">${Object.entries(definitions).map(([key,d])=>`<option value="${key}" ${key===c.model?'selected':''} ${state.catalogs[key]?'':'disabled'}>${d.name}</option>`).join('')}</select><div class="model-meta"><span class="resolution">${c.resolution}</span><span class="run-label"></span></div></div><button type="button" class="card-download" title="Deze kaart opslaan als afbeelding" aria-label="Kaart downloaden als PNG">${icon('download')}<span>Download</span></button><button type="button" class="card-download card-video" title="Animatie van deze kaart opslaan als video (16:9)" aria-label="Animatie maken als video">${icon('film')}<span>Animatie</span></button><button class="icon-button card-expand" aria-label="${c.name} vergroten" title="Deze kaart vergroten">${icon('maximize')}</button></header><div class="map-window"><iframe id="frame-${i}" title="${c.name}: ${layers[state.layer]}" loading="eager"></iframe><div class="map-label"><span class="map-label-text">Significant weer</span><span class="layer-unit"></span></div></div><div class="card-bottom"><span class="card-time loading">Kaart laden…</span><span class="lead-time"></span></div></article>`).join('');
 mapSource().then(src=>cards.forEach((c,i)=>{$(`frame-${i}`).src=`${src}#model=${c.model}&kaart=weather`;}));
 document.querySelector('.mobile-models').innerHTML=cards.map((c,i)=>`<button data-card="${i}">${c.short}</button>`).join('');
 cards.forEach((c,i)=>{
   const frame=$(`frame-${i}`);
   frameReady[i]=new Promise((resolve,reject)=>{
     const timeout=setTimeout(()=>reject(Error('Kaartweergave startte niet')),15000);
     const loaded=()=>{
       if(!frame.contentWindow.prepareVierluikMap)return;
       clearTimeout(timeout);frame.removeEventListener('load',loaded);
       frame.contentWindow.setVierluikOptions(details());
       if(views[i])command(i,{view:views[i]});
       resolve(frame.contentWindow);
     };
     frame.addEventListener('load',loaded);loaded();
   });
   $(`model-${i}`).addEventListener('change',e=>{const prior=currentTime().getTime();const previous=c.model;c.model=e.target.value;
     try{updateComparison(prior,false);if(refreshing){refreshing.controller.abort();refreshing=null;refreshCatalogs();}else if(Date.now()-(checkedAt.get(c.model)||0)>AUTO_REFRESH)refreshCatalogs();}
     catch(error){c.model=previous;e.target.value=previous;showToast(error.message);}});
   $(`card-${i}`).querySelector('.card-expand').addEventListener('click',()=>toggleFocus(i));
   attachCardReordering($('card-'+i).querySelector('.card-header'),i);
 });
 document.querySelectorAll('[data-card]').forEach(b=>b.onclick=()=>setActive(Number(b.dataset.card)));
 applyCardOrder();new ResizeObserver(resizeNavigation).observe($('maps'));
 if(savedPosition){
   $('maps').scrollTo({...savedPosition,behavior:'instant'});
   if(Number.isInteger(savedPosition.expanded)&&cards[savedPosition.expanded]&&!phone.matches)toggleFocus(savedPosition.expanded);
   savedPosition=null;
 }
}
function toggleFocus(index){if(matchMedia('(max-width: 699px)').matches){layout(1,String(index));return;}const card=$(`card-${index}`),active=card.classList.contains('focused');document.querySelectorAll('.map-card.focused').forEach(c=>c.classList.remove('focused'));card.classList.toggle('focused',!active);const b=card.querySelector('.card-expand');b.innerHTML=icon(active?'maximize':'close');b.setAttribute('aria-label',active?`${definitions[cards[index].model].name} vergroten`:'Vergrote kaart sluiten');if(!active){b.focus();showToast('Gebruik de kaart om te zoomen of lokale waarden te bekijken.');}saveTab();}
function renderDays(){
 const days=[...new Set(state.times.map(dayKey))],today=dayKey(Date.now()),tomorrow=dayKey(Date.now()+HOUR*24),selected=dayKey(currentTime());
 document.querySelector('.day-switch').replaceChildren(...days.map(key=>{
  const date=new Date(state.times.find(t=>dayKey(t)===key)),b=document.createElement('button');b.type='button';
  const label=key===today?'Vandaag':key===tomorrow?'Morgen':new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short'}).format(date);
  b.dataset.date=key;b.textContent=label;const small=document.createElement('small');small.textContent=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',day:'numeric',month:'short'}).format(date);b.append(' ',small);
  b.setAttribute('aria-label',shortDateFormatter.format(date));b.classList.toggle('active',key===selected);b.setAttribute('aria-pressed',String(key===selected));b.onclick=()=>{stop();setTime(state.times.findIndex(t=>dayKey(t)===key));};return b;
 }));
}
// Eén kolom per modeltijd, ook als de reeks over middernacht loopt.
function renderHours(){
 const times=state.times,axis=$('time-axis');
 axis.style.setProperty('--count',times.length);
 axis.classList.toggle('quarters',times.some(t=>t%HOUR));
 $('time-slider').disabled=times.length<2;
 const days=new Map();
 const clock=stamp=>timeFormatter.format(Math.round(stamp/60000)*60000);
 $('hours').replaceChildren(...times.map((stamp,i)=>{
   const day=dayKey(stamp);
   if(!days.has(day))days.set(day,sunTimes(day));
   const sun=days.get(day);
   const {start,end,midnight:night}=hourLight(times,i,sun),midnight=night&&stamp%HOUR===0;
   const b=document.createElement('button'),time=timeFormatter.format(stamp);
   b.type='button';b.dataset.hour=i;
   b.dataset.day=day;
   b.style.setProperty('--rise',start+'%');
   b.style.setProperty('--set',end+'%');
   b.classList.toggle('midnight',midnight);
   b.append(time.slice(0,2));
   const minutes=document.createElement('span');
   minutes.textContent=time.slice(2);b.append(minutes);
   const label=shortDateFormatter.format(stamp)+' '+time;
   b.setAttribute('aria-label',label);
   b.title=label+' · De Bilt · Zonsopkomst '+clock(sun.rise)+' · Zonsondergang '+clock(sun.set);
   b.setAttribute('aria-pressed','false');
   b.onclick=()=>{stop();setTime(i);};
   return b;
 }));
}
// Eén strook per zichtbaar model, in dezelfde kolommen als de uren.
const runDay=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',day:'numeric',month:'short'});
const runName=time=>runDay.format(time).replace('.','')+' '+String(new Date(time).getUTCHours()).padStart(2,'0')+'Z';
const ageText=age=>Math.max(0,Math.floor(age))+' uur geleden gestart';
function shownRuns(){
 if(!presented)return [];
 const maps=$('maps'),layout=+maps.dataset.layout,seen=new Set();
 return cards.map((card,i)=>({card,i,selection:presented.selections[i]}))
  .filter(({i})=>layout===1?i===+maps.dataset.focus:layout===2?+$('card-'+i).dataset.position<2:true)
  .sort((a,b)=>$('card-'+a.i).dataset.position-$('card-'+b.i).dataset.position)
  .filter(({selection})=>!seen.has(selection.model)&&seen.add(selection.model))
  .map(({selection})=>({model:definitions[selection.model],feed:selection.feed,status:runStatus(selection.feed,isQuarter()?state.times.map(t=>frameTime(selection,t)):state.times,{rainHours:selection.rainHours})}));
}
function renderRunStatus(){
 const rows=shownRuns();
 $('run-labels').hidden=!rows.length;
 $('run-labels').replaceChildren(...rows.map(({model,status})=>{
   const row=document.createElement('span'),name=document.createElement('b');
   name.textContent=model.short;row.append(name,' '+runName(status.time));
   if(status.late){row.className='late';row.append(' · oud');}
   return row;
 }));
 $('run-labels').title='Runstatus per model. Klik voor uitleg.';
 $('run-labels').setAttribute('aria-label','Runstatus: '+rows.map(({model,status})=>model.name+' run '+runName(status.time)+(status.late?', ouder dan normaal':'')).join('; ')+'. Uitleg openen.');
 $('run-bars').replaceChildren(...rows.map(({status})=>{
   const row=document.createElement('div');row.classList.toggle('late',status.late);
   row.append(...status.segments.map(({state:kind,hours})=>{
     const bar=document.createElement('i');bar.className=kind;bar.style.flexGrow=hours;return bar;
   }));
   return row;
 }));
}
const runExplanation='<div class="run-key"><span><i class="source"></i>Gegevens uit een actuele run</span><span class="late"><i class="source"></i>Gegevens uit een run die ouder is dan normaal</span><span><i class="between"></i>Tussenuur, afgeleid uit de modelstappen ervoor en erna</span><span><i class="gap"></i>Geen gegevens voor deze kaartlaag of dit tijdvak</span><span><i class="beyond"></i>Voorbij het bereik van deze run</span></div><p>Elke strook toont één volledige run; uren uit verschillende runs worden niet gemengd. Een run heet ouder dan normaal als er naar gewone levertijd al een nieuwere had moeten zijn. Z is UTC.</p>';
$('run-labels').onclick=()=>showInfo('Runstatus per model','<ul class="run-list">'+shownRuns().map(({model,feed,status})=>{
 const end=Date.parse(feed.runs[0].steps.at(-1).valid);
 return '<li><b>'+model.name+'</b> run '+runName(status.time)+', '+ageText(status.age)+(status.late?' · <strong>ouder dan normaal</strong>':'')+'<br>Gegevens t/m '+shortDateFormatter.format(end)+' '+timeFormatter.format(end)+'</li>';
}).join('')+'</ul>'+runExplanation);
let dayButtonsFor,activeHour,activeDay;
function revealHour(){
 if(!activeHour)return;
 const strip=$('time-window');
 const left=activeHour.offsetLeft,right=left+activeHour.offsetWidth;
 if(left<strip.scrollLeft||right>strip.scrollLeft+strip.clientWidth){
   strip.scrollLeft=(left+right-strip.clientWidth)/2;
 }
}
new ResizeObserver(revealHour).observe($('time-window'));
function setTime(index,{followNow=false,send=true,debounce=0,move=0}={}){
 if(!state.times.length||!Number.isFinite(Number(index)))return;
 const target=Math.max(0,Math.min(state.times.length-1,Number(index))),previous=state.index;
 state.followNow=followNow;state.index=target;direction=move||Math.sign(target-previous)||direction;
 $('time-slider').max=state.times.length-1;$('time-slider').value=target;
 $('time-slider').style.setProperty('--progress',`${target/Math.max(1,state.times.length-1)*100}%`);
 const time=currentTime(),day=dayKey(time);
 saveTab();
 $('time-slider').setAttribute('aria-valuetext',`${dateFormatter.format(time)} ${timeFormatter.format(time)}`);
 $('prev').disabled=target===0;$('next').disabled=target===state.times.length-1;
 if(dayButtonsFor!==state.times){
   renderDays();renderHours();dayButtonsFor=state.times;
   activeDay=document.querySelector('.day-switch .active');
   activeHour=null;
 }else if(activeDay?.dataset.date!==day){
   const next=document.querySelector(`.day-switch button[data-date="${day}"]`);
   activateTimeButton(activeDay,next);activeDay=next;
 }
 const next=$('hours').children[target];
 activateTimeButton(activeHour,next);activeHour=next;
 revealHour();
 const slider=$('time-slider');
 slider.title=slider.getAttribute('aria-valuetext');
 $('map-progress').textContent='Kaarten laden voor '+shortDateFormatter.format(time)+' '+timeFormatter.format(time)+'…';
 if(send&&(target!==previous||document.querySelector('.card-time.error')))requestSelection(debounce);
}
function activateTimeButton(previous,next){
 if(previous===next)return;
 previous?.classList.remove('active');previous?.setAttribute('aria-pressed','false');
 next?.classList.add('active');next?.setAttribute('aria-pressed','true');
}
function updateComparison(stamp=Date.now(),followNow=state.followNow){
 const times=timesFor(state.catalogs);if(!times.length)throw Error('Geen gezamenlijke actuele geldigheid beschikbaar.');
 state.sunStart=Math.max(...shownModels().map(key=>Date.parse(state.catalogs[key].runs[0].steps[0].valid)));
 state.times=times;if(!$('frame-0'))buildCards();setTime(closestIndex(times,stamp),{followNow,send:false});
 broadcast({details:details()});
 requestSelection();
}

// Another layout or order can bring other models on screen, and so another range.
function followShownModels(){
 if(!presented||!state.catalogs||catalogModeFor(state.layer)!==state.catalogMode)return;
 const times=timesFor(state.catalogs);
 if(times.length&&JSON.stringify(times)!==JSON.stringify(state.times)){stop();updateComparison(currentTime().getTime());}
}
function endNote({model,feed,time}){
 const end=Date.parse(feed.runs[0].steps.at(-1).valid);
 return time>end?definitions[model].name+' loopt tot '+shortDateFormatter.format(end)+' '+timeFormatter.format(end):'Geen gegevens voor dit tijdstip';
}

function syncLayerSelect(){
 const select=$('layer-select');
 select.value=state.layer==='ptot'?'ptot'+$('rain-window').value:state.layer==='ws'?meanWindMenuValue($('wind-style').value):state.layer;
 const cloud=isCloudLayer(state.layer)||state.layer==='cloudBase';
 document.querySelectorAll('button[data-cloud-comparison]').forEach(b=>b.hidden=!cloud);
 const quick=!!document.querySelector(`button[data-quick="${state.layer}"]`);
 const caption=$('layer-caption');
 caption.textContent=select.selectedOptions[0]?.textContent||layers[state.layer];
 caption.parentElement.classList.toggle('quick-selected',quick);
 caption.parentElement.title=caption.textContent;
 const rainHours=$('rain-window').value;
 if(parent===window)window.WeerlabTabIdentity?.apply(state.layer,rainHours);
 else parent.postMessage({type:'weerlab-vierluik-tab',layer:state.layer,rainHours},location.origin);
}
function setRainWindow(hours){
 $('rain-window').value=hours;syncLayerSelect();stop();cancelWarm();loadLayer();
}
function setMeanWindUnit(unit){
 $('wind-style').value=unit;
 // Update each already-loaded map before a new frame can be prepared.
 for(const frame of document.querySelectorAll('.map-card iframe'))frame.contentWindow?.setVierluikOptions?.(details());
 if(state.layer!=='ws'){setLayer('ws');return;}
 syncLayerControls();renderLegend();saveTab();
 for(const card of document.querySelectorAll('.map-card'))card.querySelector('.layer-unit').textContent=meanWindUnitLabel(unit);
}
function selectMenuLayer(value){
 const unit=meanWindMenuUnit(value);if(unit){setMeanWindUnit(unit);return;}
 const match=/^ptot(0|1|3|6|12|24)$/.exec(value);
 if(!match){setLayer(value);return;}
 if(state.layer==='ptot'){setRainWindow(match[1]);return;}
 $('rain-window').value=match[1];setLayer('ptot');
}
function syncLayerControls(){
 const layer=state.layer;
 syncLayerSelect();
 $('radar-style-label').hidden=!['radar','rate','rateQuarter','rainNow','weather','ptot','snow1','snow3','snowSum'].includes(layer);
 $('wind-style-label').hidden=layer!=='ws';
 $('rain-window-label').hidden=layer!=='ptot';
 document.querySelectorAll('button[data-quick]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.quick===layer&&(layer!=='ws'||$('wind-style').value==='bft'))));
 document.querySelectorAll('button[data-wind-choice]').forEach(b=>{b.hidden=layer!=='ws';b.setAttribute('aria-pressed',String(layer==='ws'&&b.dataset.windChoice===$('wind-style').value));});
 $('values-explanation').textContent=['weather','ptypeMap'].includes(layer)?'Temperatuur °C · neerslag mm/u':(layer==='ws'&&$('wind-style').value!=='bft'?'Windsnelheid':layers[layer])+' · '+(layer==='ws'?meanWindUnitLabel($('wind-style').value):units[layer]);
}
function setLayer(layer){
 if(!layers[layer]||layer===state.layer)return;
 stop();state.layer=layer;showQuarterModel();syncLayerControls();saveTab();loadLayer();
}
// Quarters exist for ICON-RUC and ICON-D2. With several maps ICON-RUC comes on
// screen beside ICON-D2; a single map only changes when its model has none. The
// earlier model returns when the layer is left.
let replaced=null;
function putModel(i,model){
 Object.assign(cards[i],definitions[model]);const select=$('model-'+i);if(select)select.value=model;
}
function showQuarterModel(){
 if(!isQuarter()){
   if(replaced&&cards[replaced.i].model==='icond2ruc')putModel(replaced.i,replaced.model);
   replaced=null;return;
 }
 const shown=shownCards();
 if(shown.some(i=>cards[i].model==='icond2ruc')||shown.length===1&&hasQuarters(cards[shown[0]].model))return;
 const i=shown.findLast(i=>!hasQuarters(cards[i].model))??shown.at(-1);replaced={i,model:cards[i].model};putModel(i,'icond2ruc');
 showToast('ICON-RUC staat nu op de plek van '+definitions[replaced.model].name+'. Kwartieren zijn er voor ICON-RUC en ICON-D2.');
}
function loadLayer(){
 const mode=catalogModeFor(state.layer);
 if(mode!==state.catalogMode||!state.catalogs){stopSelection();markBusy();refreshCatalogs();}
 else{
   if(refreshing&&refreshing.mode!==mode){refreshing.controller.abort();refreshing=null;$('refresh-data').disabled=false;}
   requestSelection();
 }
}
function scale(name,colors,ticks,exact=false,marks=[]){return `<div class="scale-group${exact?' exact-scale':''}${marks.length?' marked-scale':''}"><div class="scale-name">${name}</div><div class="scale">${colors.map(c=>`<i style="background:${c}"></i>`).join('')}${marks.map(m=>`<b class="${m.light?'light':''}" style="left:${(m.at*100).toFixed(2)}%">${m.text}</b>`).join('')}</div>${ticks.length?`<div class="ticks${exact?' exact':''}">${ticks.map(t=>`<span>${t}</span>`).join('')}</div>`:''}</div>`;}
function heightScale(name,colors,levels,format,exact=false){
  const ticks=levels.map((level,i)=>{
    const [meters,feet]=format(level);
    const prefix=i===levels.length-1?'≥':'';
    return `<span>${prefix}${meters}<small>${prefix}${feet}</small></span>`;
  });
  return `<div class="scale-group height-legend${exact?' exact-scale':''}"><div class="scale-name">${name}</div>
    <div class="scale">${colors.map(color=>`<i style="background:${color}"></i>`).join('')}</div>
    <div class="height-ticks${exact?' ticks exact':''}" style="--height-tick-count:${ticks.length}">${ticks.join('')}</div></div>`;
}
const css=color=>`rgb(${color.join(',')})`;
const significantTypeLegend=()=>'<div class="type-key">'+precipitationGroups.map(([type,label])=>
  `<span><i class="swatch" style="--swatch:${significantSwatch(type)}"></i>${type===1?'Regen / neerslag zonder type':label}</span>`
).join('')+'</div>';
const precipTypeLegend=()=>precipitationGroups.map(([type,label])=>scale(label,precipitationShades[type].map(css),precipitationTicks.map((t,i)=>[0,3,6,9].includes(i)?t:''))).join('')+
  `<div class="type-key"><span><i class="swatch" style="--swatch:${css(precipitationColors[8])}"></i>Type onbekend</span></div>`;
const rainIntensityColors=significantShades[1].map(color=>`rgb(${color.join(',')})`);

function renderLegend(){
 const layer=presented?.selections[0].shown||state.layer;
 $('legend-title').textContent=layer==='ws'&&$('wind-style').value!=='bft'?'Windsnelheid':layers[layer];let html='';
 switch(layer){
 case 'cloudBase':html=heightScale('Boven de grond · m / ft · wit: geen wolkenbasis',cloudBaseScale.legend,cloudBaseLevels,heightLabels,true);break;
 case 'cloudRgb':
   html='<div class="type-key">'+cloudRgbLegend.map(([label,color])=>
     `<span><i class="swatch" style="--swatch:${color}"></i>${label}</span>`
   ).join('')+'</div>';
   break;
 case 'cloudLowFirst':html=cloudLowFirstLegend.map(([label,colors])=>scale(label,colors,['0%','50%','100%'])).join('')+'<div class="type-key"><span>Van onderaf · laag vóór midden vóór hoog</span></div>';break;
 case 'clouds':html=scale('Hoog · blauw',cloudRamp(0),['0%','50%','100%'])+scale('Midden · geel',cloudRamp(1),['0%','50%','100%'])+scale('Laag · rood',cloudRamp(2),['0%','50%','100%'])+
 '<div class="type-key" title="Voorbeelden van volledige bedekking in de genoemde lagen">'+cloudMixLegend.map(([label,color])=>'<span><i class="swatch" style="--swatch:'+color+'"></i>'+label+'</span>').join('')+'</div>';break;
 case 'cloudTotal':case 'cloudHigh':case 'cloudMiddle':case 'cloudLow':html=scale(layers[layer]+' · boven land / zee',cloudVeilLegend,cloudVeilTicks,true);break;
 case 'weather':
   html=scale('Bewolking · land / zee',cloudVeilLegend,['0%','50%','100%'],true)+
     scale('Neerslagintensiteit · mm/u',rainIntensityColors,significantTicks)+significantTypeLegend()+($('fog').checked?'<div class="type-key fog-key">'+fogSightLegend.map(([label,style])=>'<span><i class="swatch" style="--swatch:'+style+'"></i>'+label+'</span>').join('')+'</div>':'');
   break;
 case 'ptypeMap':html=precipTypeLegend()+'<span>mm/u</span>';break;
 case 'radar':html=scale('dBZ · gearceerd buiten raster',radarScale.legend,radarScale.ticks,true);break;
 case 'vis':html=scale('Zicht',visibilityScale.legend,visibilityScale.ticks,true);break;
 case 'rate':html=scale('Neerslagintensiteit · mm/u · droog is kleurloos',intensityScale.legend,intensityScale.ticks,true);break;
 case 'rateQuarter':html=scale('Neerslagintensiteit per kwartier · mm/u · droog is kleurloos',intensityScale.legend,intensityScale.ticks,true);break;
 case 'rainNow':html=scale('Neerslag op het gekozen moment · mm/u · droog is kleurloos',intensityScale.legend,intensityScale.ticks,true);break;
 case 'td2m':case 'windchill':case 't2m':case 't850':case 't500':{const legend=temperatureLegend(layer);html=scale(layers[layer]+' · °C',legend.colors,legend.ticks,true);break;}
 case 'cape':html=scale('CAPE · J/kg',capeLegend.colors,capeLegend.ticks,true);break;
 case 'rh':html=scale('Relatieve luchtvochtigheid op 2 m · %',humidityLegend.colors,humidityLegend.ticks,true);break;
 case 'ws':if($('wind-style').value!=='bft'){html=scale('Gemiddelde wind op 10 m · '+meanWindUnitLabel($('wind-style').value),meanWindColors,$('wind-style').value==='ms'?meanWindMsTicks:meanWindTicks,true);break;}html=scale('Windkracht · Bft',beaufortColors,Array.from({length:13},(_,i)=>String(i)));break;
 case 'windDir':html='<div class="wind-key">Pijlen wijzen met de wind mee. Plaatswaarde: richting waar de wind vandaan komt, in graden en windstreek.</div>';break;
 case 'gustMax':html=scale('Hoogste windstoot sinds de modelstart · km/u',gustColors,gustTicks,true);break;
 case 'wind100':html=scale('Wind op 100 m · Bft in de balk, km/u eronder',meanWindColors,meanWindTicks,true,windForceMarks);break;
 case 'wind300':html=scale('Wind op 300 hPa · kt · hoogte per 8 dam',jetColors,[],true,jetMarks);break;
 case 'gust':html=scale('Windstoten · km/u',gustColors,gustTicks,true);break;
 case 'ptot':{
   const selection=presented?.selections[0];
   const hours=selection?.rainHours;
   const format=stamp=>shortDateFormatter.format(stamp)+' '+timeFormatter.format(stamp);
   const name=hours?hours+'-uurssom · '+format(selection.time-hours*HOUR)+' – '+format(selection.time)+' · mm':'Neerslagsom sinds de eigen modelstart · mm';
   html=scale(name,accumulationScale.legend,accumulationScale.ticks,true);
   break;
 }
 case 'snow1':case 'snow3':case 'snowSum':{const shades=snowfallScaleFor(layer);html=scale(layers[layer]+' · cm · onder '+shades.ticks[0]+' cm kleurloos',shades.legend,shades.ticks,true);break;}
 case 'sdep':html=scale('Sneeuwhoogte · cm · onder 0,5 cm kleurloos',snowScale.legend,snowScale.ticks,true);break;
 case 'frz':html=heightScale('Boven zeeniveau · m / ft',freezingLegend,freezingLevels,elevationLabels,true);break;
 case 'sunTotal':{
   const window=sunshineWindow(presented?.selections[0].time,presented?.selections[0].sunStart);
   const since=window?' vanaf '+window.clock:'';
   html=scale('Zonuren'+since+' tot gekozen tijd · uur',sunshineTotalColors,sunshineTotalLevels.map(n=>String(n).replace('.',',')));
   break;
 }
 case 'sun':html=scale('Zonduur · minuten per uur',sunColors,sunTicks);break;
 }
 $('legend-content').classList.remove('native-summary');
 if(!scalarLayers.has(layer)&&!['weather','ptypeMap','radar','rate','rateQuarter','rainNow','ptot','windDir','ws','gust','gustMax','wind100','wind300','vis','sun','sunTotal','clouds','cloudTotal','cloudLowFirst','cloudRgb','cloudHigh','cloudMiddle','cloudLow','cloudBase','frz'].includes(layer)&&actualLegends.has(layer)){
   const holder=document.createElement('div');holder.innerHTML=actualLegends.get(layer);
   const bar=holder.querySelector('.scale'),ticks=holder.querySelector('.scale-ticks');
   if(bar&&ticks)html=`<div class="scale-group"><div class="scale-name">${layers[layer]} · ${units[layer]}</div>${bar.outerHTML}${ticks.outerHTML}</div>`;
   else {html=holder.innerHTML;$('legend-content').classList.add('native-summary');}
 }
 $('legend-content').innerHTML=html;
}
let animation,animationStarted=0;
function stop(){clearTimeout(animation);animation=null;animationStarted=0;state.playing=false;$('play').innerHTML=icon('play');$('play').setAttribute('aria-label','Animatie starten');}
function advance(){
 if(!state.playing)return;
 if(state.times.length<2){stop();return;}
 animation=null;animationStarted=performance.now();
 setTime((state.index+1)%state.times.length,{move:1});
}
function scheduleNext(){
 clearTimeout(animation);
 const interval=Number($('speed').value);
 const elapsed=animationStarted?performance.now()-animationStarted:0;
 animation=setTimeout(advance,Math.max(interval/2,interval-elapsed));
}
function togglePlay(){
 if(state.playing){stop();return;}
 if(!presented||state.times.length<2)return;
 state.playing=true;direction=1;$('play').innerHTML=icon('pause');$('play').setAttribute('aria-label','Animatie pauzeren');
 if(!activeLoad&&presented.time===currentTime().getTime()&&presented.selections[0].shown===state.layer){
   warmFrames(presented.selections);scheduleNext();
 }
}
let lastView='',viewTimer,resetViewUntil=0;
function resetAllViews(){
 clearTimeout(viewTimer);lastView='';resetViewUntil=Date.now()+250;
 const home=regionHome(chosenRegion());views.fill(home);
 for(const frame of document.querySelectorAll('.map-card iframe'))frame.contentWindow?.resetVierluikView?.();
 saveTab();
}
const openMeteogram=createMeteogram({dialog:$('meteogram-dialog'),onTime:t=>{const i=state.times.indexOf(t);if(i>=0){stop();setTime(i);}}});
window.addEventListener('message',e=>{
 if(e.origin!==location.origin)return;
 const id=cards.findIndex((_,i)=>$(`frame-${i}`)?.contentWindow===e.source);if(id<0)return;
 const d=e.data;
 if(d.type==='map-meteogram'){
  const sel=presented?.selections[id];if(!sel||!Number.isFinite(d.lat)||!Number.isFinite(d.lon)||!sel.feed?.runs?.[0])return;
  stop();openMeteogram({model:sel.model,label:definitions[sel.model].name,run:Date.parse(sel.feed.runs[0].time),time:sel.time,lat:d.lat,lon:d.lon});
 }else if(d.type==='map-view'){
   if(Date.now()<resetViewUntil||validRegion(d.region)!==chosenRegion())return;
   const view=validView(d.view);
   if(!view)return;
   if(!state.sync){views[id]=view;saveTab();return;}
   views.fill(view);saveTab();
   const k=JSON.stringify(view);if(k===lastView)return;lastView=k;clearTimeout(viewTimer);viewTimer=setTimeout(()=>broadcast({view},id),30);
 }else if(d.type==='map-step'){stop();setTime(state.index+d.delta,{debounce:24});}
 else if(d.type==='map-play')togglePlay();
 else if(d.type==='map-close'){if($(`card-${id}`).classList.contains('focused'))toggleFocus(id);}
});
const compactTools=matchMedia('(max-width: 1330px)');
function positionOptions(){
 const options=$('comparison-options');
 if(compactTools.matches)$('compact-options').append(options);
 else document.querySelector('.comparison-tools .map-tools').before(options);
}
compactTools.addEventListener('change',positionOptions);
positionOptions();
const phone=matchMedia('(max-width: 699px)');
function positionNavigation(){
 const tools=$('navigation-tools');
 tools.toggleAttribute('popover',phone.matches);
 if(phone.matches)tools.prepend($('focus-model-label'));
 else document.querySelector('.layout-switches').append($('focus-model-label'));
}
phone.addEventListener('change',positionNavigation);
positionNavigation();
$('layer-select').onchange=e=>selectMenuLayer(e.target.value);
$('rain-window').onchange=e=>setRainWindow(e.target.value);
 document.querySelectorAll('button[data-quick]').forEach(b=>b.onclick=()=>b.dataset.quick==='ws'?setMeanWindUnit('bft'):setLayer(b.dataset.quick));
 document.querySelectorAll('button[data-wind-choice]').forEach(b=>b.onclick=()=>setMeanWindUnit(b.dataset.windChoice));
 $('radar-style').onchange=()=>broadcast({details:details()});$('show-values').onchange=()=>broadcast({details:details()});
$('prev').onclick=()=>{stop();setTime(state.index-1);};$('next').onclick=()=>{stop();setTime(state.index+1);};$('time-slider').oninput=e=>{stop();setTime(e.target.value,{debounce:33});};$('play').onclick=togglePlay;$('speed').onchange=()=>{if(state.playing&&animation)scheduleNext();};
function zoomAllViews(by){
 if(chosenRegion()==='benelux'){broadcast({zoom:by});return;}
 clearTimeout(viewTimer);lastView='';resetViewUntil=Date.now()+150;
 for(const [i,frame] of [...document.querySelectorAll('.map-card iframe')].entries()){const v=frame.contentWindow?.zoomVierluikView?.(by);if(v)views[Number(frame.id.slice(6))]=v;}
 saveTab();
}
$('zoomout').onclick=()=>zoomAllViews(1/1.25);$('zoomin').onclick=()=>zoomAllViews(1.25);$('reset').onclick=resetAllViews;
function syncLinkButton(){
 $('sync').classList.toggle('active',state.sync);
 $('sync').setAttribute('aria-pressed',String(state.sync));
 $('sync').querySelector('span:last-child').textContent=state.sync?'Gekoppeld':'Los';
}
$('sync').onclick=()=>{
 state.sync=!state.sync;syncLinkButton();
 if(state.sync)resetAllViews();
 saveTab();
 showToast(state.sync?'Zoomen en verschuiven zijn gekoppeld.':'Elke kaart kan nu afzonderlijk worden verschoven.');
};
$('wind-style').onchange=()=>setMeanWindUnit($('wind-style').value);
$('settings').onclick=()=>$('options-dialog').showModal();['provinces','arrows','pressure','fog'].forEach(id=>$(id).onchange=()=>broadcast({details:details()}));
$('point-info').onchange=()=>{
 try{localStorage.setItem(pointInfoStorage,$('point-info').checked?'1':'0');}catch{}
 broadcast({details:details()});
};
$('maps').addEventListener('click',async e=>{
 const button=e.target.closest('.card-download'),card=button?.closest('.map-card'),select=$('layer-select');
 if(!card)return;
 if(button.matches('.card-video')){openVideo(Number(card.id.slice(5)));return;}
 let saved=false;
 try{saved=!card.querySelector('.card-time').classList.contains('loading')&&await card.querySelector('iframe').contentWindow.downloadVierluikMap({title:select.selectedOptions[0].textContent.trim(),name:select.value+(chosenRegion()==='zh'?'-zuid-holland':'')});}catch{}
 showToast(saved?'Kaart opgeslagen als PNG.':'Deze kaart is nu niet beschikbaar om te downloaden.');
});
let video=null;
const videoChoice=()=>{
 const {i}=video,at=state.times.filter(t=>hasForecastTime(makeSelections(t)[i].feed,makeSelections(t)[i].time));
 return {times:videoTimes(at,currentTime().getTime(),Number($('video-hours').value)),perSecond:Number($('video-speed').value),size:SIZES[$('video-size').value]};
};
function describeVideo(){
 const {times,perSecond}=videoChoice(),moment=t=>`${dateFormatter.format(new Date(t))} ${timeFormatter.format(new Date(t))}`;
 $('video-start').disabled=times.length<2;
 $('video-status').textContent=times.length<2?'Kies een eerder tijdstip: vanaf hier zijn er te weinig kaarten.':
  `${moment(times[0])} tot ${moment(times.at(-1))} · ${times.length} kaarten · ${Math.round(videoSeconds(times.length,perSecond))} seconden`;
}
// 4K unless this device cannot make it; a phone starts at Full HD to spare its memory.
const videoSizeReady=encoderConfig(SIZES.uhd).then(config=>{
 const option=$('video-size').querySelector('[value=uhd]');option.disabled=!config;
 if(!config||matchMedia('(max-width: 699px)').matches)$('video-size').value='hd';
});
async function openVideo(i){
 await videoSizeReady;
 if(!state.catalogs||!presented)return;
 stop();video={i};
 $('video-title').textContent=`Animatie ${definitions[cards[i].model].name}`;
 $('video-bar').hidden=true;describeVideo();$('video-dialog').showModal();
}
for(const id of ['video-hours','video-speed','video-size','video-style'])$(id).onchange=describeVideo;
$('video-cancel').onclick=()=>$('video-dialog').close();
$('video-dialog').addEventListener('close',()=>video?.controller?.abort());
$('video-start').onclick=async()=>{
 const job=video,{i}=job,{times,perSecond,size}=videoChoice(),{signal}=job.controller=new AbortController();
 const select=$('layer-select'),title=select.selectedOptions[0].textContent.trim(),name=select.value+(chosenRegion()==='zh'?'-zuid-holland':''),map=$(`frame-${i}`).contentWindow;
 // Fixed at the start, so a newer model run cannot slip in halfway.
 const selections=new Map(times.map(t=>[t,makeSelections(t)[i]])),legend={},canvas=document.createElement('canvas');
 const fields=['video-hours','video-speed','video-size','video-style','video-start'],style=$('video-style').value,tv=style!=='weerlab',tvJob={out:canvas,numbers:style==='tvNumbers'};
 fields.forEach(id=>$(id).disabled=true);$('video-bar').hidden=false;$('video-bar').value=0;$('video-status').textContent='Animatie maken…';
 cancelWarm();
 try{
  const ahead=n=>{for(const next of times.slice(n+1,n+3))map.preloadVierluikMap(selections.get(next),selections.get(next).time,signal,true);};
  const result=await makeVideo({canvas,size,times,perSecond,signal,
   glide:tv&&{prepare:n=>{ahead(n+1);return map.vierluikTv.prepare(selections.get(times[n]),selections.get(times[n+1]),tvJob,signal);},frame:(step,part)=>map.vierluikTv.frame(step,part,tvJob)},
   draw:(t,n)=>{
    ahead(n);
    return map.drawVierluikVideoFrame(selections.get(t),canvas,{title,legend,signal,progress:times.length>1?n/(times.length-1):1});
   },
   onProgress:(n,total)=>{$('video-bar').value=n/total;$('video-status').textContent=`Kaart ${n} van ${total}`;}});
  const {model,feed}=selections.get(times[0]),a=document.createElement('a'),url=URL.createObjectURL(result.blob);
  a.href=url;a.download=[model,name,feed.runs[0].id,tv?tvJob.numbers?'tv-getallen':'tv':'animatie',size.label,'weerlab'].join('-')+'.mp4';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  $('video-dialog').close();showToast('Animatie opgeslagen als MP4.');
 }catch(error){
  if(!signal.aborted){console.error(error);$('video-bar').hidden=true;$('video-status').textContent=/[Bb]rowser|videomodule|periode/.test(error.message)?error.message:'De animatie is niet gelukt. Probeer het opnieuw.';}
 }finally{fields.forEach(id=>$(id).disabled=false);canvas.width=canvas.height=0;}
};
$('fullscreen').onclick=async()=>{if(parent!==window){parent.postMessage({type:'weerlab-fullscreen-toggle'},location.origin);return;}try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{showToast('Gebruik de beeldvullende modus van je browser.');}};
const comparisonInfo='<p>Zonuren telt de zonduur in Nederlandse tijd op tot het gekozen uur. Op een dag met beperkte dekking begint de som op het eerste tijdstip dat alle gekozen runs bestrijken. Een deel van een meeruursvak wordt naar tijdsduur meegerekend op basis van het gemiddelde van dat vak.</p><p>Wolkenbasis wordt getoond in meters en voeten boven de grond. ICON-D2 toont ceiling bij meer dan 50% laagbedekking; UKV de basis vanaf 2,5 oktas. De eigen bronrun staat boven de kaart. Diagnosecodes en de bovengrenswaarde 20.000 m worden zonder hoogte weergegeven. Wit betekent dat het model geen wolkenbasis geeft; mist is daarbij niet uitgesloten. ICON-EU gebruikt de ceiling van DWD. AROME en GFS leveren hier geen wolkenbasis.</p><p>Wolkenlagen (RGB) mengt lage bewolking in rood, middelbare in groen en hoge in blauw. Helder is zwart, drie volledig bewolkte lagen zijn wit. De helderheid van lage en middelhoge percentages is versterkt voor beter zicht op dunne wolkenvelden; de getallen blijven de echte bronpercentages.</p><p>Bewolking H/M/L gebruikt de afzonderlijke bronvelden: hoog in blauw, midden in geel en laag in rood. De drie percentages staan als H/M/L op vaste locaties. Kies Hoge, Middelbare of Lage bewolking om één laag los te bekijken. Deze kaarten gebruiken de nieuwste wolkenrun en het aangeleverde wolkenrooster. Bij HARMONIE wordt de volledige resolutie gebruikt als de verbinding en het geheugen dit toelaten; anders het standaardrooster. Bij overlappende lagen blijft ook hoge en middelbare bewolking zichtbaar. Bewolking L/M/H toont dezelfde bronvelden van onderaf: lage bewolking heeft voorrang in de kleurweergave, dan de middelbare en ten slotte de hoge. De run en werkelijke roosterafstand staan boven iedere kaart. ECMWF-tussenuren zijn geïnterpoleerd.</p><p>Extra modellen: AROME HD 1.3 (Météo-France, Licence Ouverte 2.0) en UKMO UKV 2 km (British Crown copyright, Met Office, CC BY-SA 4.0). Bronvelden worden naar hetzelfde kaartrooster als de overige modellen vertaald. UKV gebruikt schermtemperatuur op 1,5 meter. AROME levert geen zichtveld aan; ook andere ontbrekende bronlagen krijgen een melding.</p><p>GFS gebruikt NOAA-data op 0,25°. ICON-EU gebruikt DWD-data op het Europese rooster van circa 7 km. Voor ICON-EU worden velden met drie-uurlijkse stappen na +78 uur per uur geïnterpoleerd. De neerslag uit een drie-uursvak wordt daarbij gelijk over de uren verdeeld.</p><p>De compacte bediening geeft de kaarten meer ruimte. Bij significant weer staan temperatuur en neerslag als getallen op vaste locaties; bij andere kaartlagen zie je de waarde van die laag. De uurknoppen onder de slider werken zoals in het oude vierluik.</p><p>De kaarten tonen scherpere kustlijnen, water en provinciegrenzen, zonder plaatsnamen. Temperatuur, dauwpunt, gevoelstemperatuur en zicht gebruiken waar mogelijk de originele bronvelden. Ook wolkenbasis, sneeuwhoogte en zonduur zijn verfijnd. De kaartkop vermeldt het aangeleverde rooster; standaard betekent een weergaverooster. Ontbrekende waarden blijven herkenbaar gearceerd. Gevoelstemperatuur blijft beperkt tot het JAG/TI-bereik. Kies bij neerslag tussen vloeiende kleuren en rastercellen. Dit verandert alleen de weergave, niet het modelrooster. Neerslagintensiteit, neerslagsommen en modelradar gebruiken waar beschikbaar het originele fijnere neerslagrooster; de opgegeven roosterafstand is de werkelijke bronafstand. Ook ECMWF gebruikt waar beschikbaar het originele volledige 0,1°-raster, met behoud van dezelfde modelrun, meeruursvakken en bestaande tussenuren. De radarkaart is een modelverwachting, geen waargenomen radar. Neerslagtype behoudt de oorspronkelijke modelcodes, zonder extra verzonnen detail. Bij Wind kies je rechtstreeks tussen Beaufort, m/s en km/u. De twee snelheidskaarten gebruiken dezelfde kleuren voor dezelfde fysieke windsnelheid; m/s-getallen staan op één decimaal. Wind en windstoten gebruiken voor HARMONIE waar beschikbaar de volle modelresolutie; ICON-D2/RUC het aangeleverde windrooster. In de kaartkop staat de werkelijke roosterafstand. ECMWF behoudt de oorspronkelijke 0,1°-gegevens en de bestaande tijdvakberekening van windstoten. De vaste windstootschaal onderscheidt 75 km/u en hogere uitschieters; de kleuren zijn geen officiële waarschuwing.</p><p>Dit vierluik haalt bij openen de nieuwste modelruns op en controleert elke 90 seconden opnieuw zolang de pagina zichtbaar is. De tijdbalk past zich vanzelf aan de modellen in beeld aan: hij loopt door zolang er minstens twee te vergelijken zijn, en bij één kaart zo ver als dat model gaat. Is een model eerder afgelopen, dan blijft die kaart leeg en staat erbij tot wanneer het loopt. Bij een tijdelijke storing blijven reeds geladen kaarten staan en wordt de fout vermeld. ECMWF-velden tussen bronstappen worden volgens de bestaande kaartcode geïnterpoleerd.</p><p>Alle kaarten volgen dezelfde lokale tijd. De modelruns en verwachtingstermijnen kunnen verschillen. Het vierluik houdt alle vier de kaarten op één rij. Op een smal scherm schuif je zijwaarts of spring je met de modelknoppen naar een andere kaart. Dezelfde tijd geldt voor alle kaarten.</p><p>Sleep de greep in een kaartkop om de kaarten te herschikken. Sleep op de kaart zelf om de kaart te verschuiven. Gebruik + en − om te zoomen, of zet Infovenster bij de muis aan in Kaartopties om lokale waarden te zien.</p>';
$('snapshot-info').onclick=()=>showInfo('Jouw live vierluik',comparisonInfo);
$('help').onclick=()=>{$('options-dialog').close();showInfo('Jouw live vierluik',comparisonInfo);};$('close-info').onclick=()=>$('info-dialog').close();
$('legend-info').onclick=()=>{
 const layer=presented?.selections[0].shown||state.layer;
 if(isSnowfall(layer))return showInfo(layers[layer],'<p>'+snowfallExplanation+'</p>');
 if(isWindExtra(layer))return showInfo(layers[layer],'<p>'+windExtraExplanation[layer]+'</p>');
 if(layer==='rainNow')return showInfo('Neerslag op het gekozen moment','<p>'+momentExplanation+'</p>');
 if(layer==='rateQuarter')return showInfo(layers.rateQuarter,'<p>'+quarterExplanation+'</p>');
 if(layer==='radar')return showInfo(layers.radar,'<p>'+radarExplanation+'</p>');
 if(layer==='ptot')return showInfo(layers.ptot,'<p>Kies 1, 3, 6, 12 of 24 uur: alle modellen tonen de verwachte som in hetzelfde tijdvak, eindigend op de geselecteerde tijd. Ontbreekt een deel van het tijdvak, dan blijft die kaart leeg. Bij een tussenstap kan de verdeling binnen het broninterval geschat zijn. Sneeuw telt mee als waterequivalent.</p><p>Bij Sinds modelstart kan de duur per model verschillen.</p>');
 if(layer==='cloudLowFirst')return showInfo(layers[layer],'<p>'+cloudLowFirstNote+'</p><div id="native-legend"></div>');
 if(layer==='windDir')return showInfo('Windrichting','<p>Pijlen tonen waar de lucht naartoe beweegt. Bij aanwijzen staat de meteorologische richting: waar de wind vandaan komt.</p>');
 return showInfo(layers[layer],'<p>Dezelfde kleur betekent op alle modelkaarten dezelfde waarde. Bij significant weer is grijs de bewolking. De neerslag gebruikt waar beschikbaar het originele fijnere rooster uit dezelfde modelrun; de kleur volgt uitsluitend het oorspronkelijke neerslagtype, blauw omvat ook neerslag zonder bekende soort. De tint toont de intensiteit. Buiten het standaard wolkenrooster kan bewolking uit drie lagen zijn benaderd. Bij ECMWF is neerslag uit een meeruursvak een uurgemiddelde; de bronkleur volgt het type van datzelfde vak. Gearceerd is geen volledige bronwaarde. De volledige type- en kleurschaal staat hieronder.</p><div id="native-legend"></div><p>Windstoten hebben de bronperiode van het model. Neerslagsommen beginnen bij de eigen modelstart. Zonduur wordt altijd getoond in minuten per uur (0–60). Bij een bronperiode van 3 of 6 uur staat er een uurgemiddelde; de bron geeft dan geen exacte verdeling per uur. Vergelijk deze sommen en maxima daarom met hun tijdvak in gedachten.</p>');
};
// Neem de legenda en bronuitleg van de eerste kaart over.
$('legend-info').addEventListener('click',()=>{
  try {
    const map = $('frame-0').contentDocument;
    const target = $('native-legend');
    target.innerHTML = map.getElementById('legend').innerHTML;
    target.append(map.getElementById('legend-note').cloneNode(true));
  } catch {}
});
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
document.addEventListener('keydown',e=>{if(['SELECT','INPUT','TEXTAREA'].includes(e.target.tagName)||document.querySelector('dialog[open]'))return;if(e.key==='Escape'){const card=document.querySelector('.map-card.focused');if(card)toggleFocus(Number(card.id.split('-')[1]));}else if(e.key==='ArrowLeft'){e.preventDefault();stop();setTime(state.index-1,{debounce:24});}else if(e.key==='ArrowRight'){e.preventDefault();stop();setTime(state.index+1,{debounce:24});}else if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();togglePlay();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();cancelWarm();}});

// The page follows new model runs by itself, also in a background tab. File names stay the same between runs,
// so a map that fails right after a new run only needs the current run index.
const AUTO_REFRESH=VISIBLE_REFRESH,RECOVERY_DELAYS=[1000,5000,15000,30000,60000];
const checkedAt=new Map();
let recoveries=0,recoveryTimer,lastRefresh=Date.now();
function autoRefresh(){
 if(refreshing||document.hidden&&navigator.connection?.saveData)return;
 if(activeLoad||cardDrag){clearTimeout(recoveryTimer);recoveryTimer=setTimeout(autoRefresh,2000);return;}
 refreshCatalogs();
}
function scheduleRecovery(){
 clearTimeout(recoveryTimer);
 if(document.hidden)return;
 recoveryTimer=setTimeout(autoRefresh,RECOVERY_DELAYS[Math.min(recoveries++,RECOVERY_DELAYS.length-1)]);
}
setInterval(()=>{if(Date.now()-lastRefresh>=refreshAfter(document.hidden))autoRefresh();},30000);
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&(Date.now()-lastRefresh>=60000||!state.catalogs||document.querySelector('.card-time.error')))autoRefresh();
});

let refreshing=null,lastSignature='',optionalLoad=null,optionalTimer;
function fetchFeeds(keys,mode,signal){
 return Promise.allSettled(keys.map(async key=>{
   const input=AbortSignal.any([signal,AbortSignal.timeout(15000)]);
   return [key,validateFeed(await readCatalog(key,mode,input),key)];
 }));
}
function refreshOptions(mode,selected,controller){
 clearTimeout(optionalTimer);
 const load=async ()=>{
   if(controller.signal.aborted||state.catalogMode!==mode)return;
   if(activeLoad||!presented){optionalTimer=setTimeout(load,350);return;}
   const results=await fetchFeeds(MODEL_KEYS.filter(key=>!selected.includes(key)),mode,controller.signal);
   if(controller.signal.aborted||state.catalogMode!==mode||optionalLoad!==controller)return;
   const feeds=Object.fromEntries(results.filter(r=>r.status==='fulfilled').map(r=>r.value));
   for(const key of Object.keys(feeds))checkedAt.set(key,Date.now());
   const chosen=[...new Set(cards.map(c=>c.model))];
   state.catalogs={...feeds,...Object.fromEntries(chosen.map(key=>[key,state.catalogs[key]]))};
   document.querySelectorAll('.model-select option').forEach(option=>{option.disabled=!state.catalogs[option.value];});
 };
 optionalTimer=setTimeout(load,350);
}
async function refreshCatalogs(){
 const mode=catalogModeFor(state.layer);
 if(refreshing?.mode===mode)return refreshing.promise;
 refreshing?.controller.abort();optionalLoad?.abort();clearTimeout(optionalTimer);
 const controller=new AbortController();lastRefresh=Date.now();
 const selected=[...new Set(cards.map(c=>c.model))];
 $('refresh-data').disabled=true;
 const promise=(async()=>{
  try{
   const results=await fetchFeeds(selected,mode,controller.signal);
   if(controller.signal.aborted||mode!==catalogModeFor(state.layer))return;
   const unavailable=results.findIndex(r=>r.status==='rejected');
   if(unavailable>=0)throw Error(definitions[selected[unavailable]].name+': '+results[unavailable].reason?.message);
   const catalogs=Object.fromEntries(results.map(r=>r.value));
   for(const key of selected)checkedAt.set(key,Date.now());
   const signature=mode+JSON.stringify(selected.map(k=>[k,catalogs[k].updated,catalogs[k].runs[0].id]));
   const step=isQuarter()?QUARTER:HOUR;
   const stamp=state.followNow?Math.floor(Date.now()/step)*step:(state.times[state.index]??savedTime);
   const nextTimes=timesFor(catalogs);
   if(!nextTimes.length)throw Error('Geen gezamenlijke actuele geldigheid beschikbaar.');
   if(signature!==lastSignature||JSON.stringify(nextTimes)!==JSON.stringify(state.times)
     ||presented?.selections[0].shown!==state.layer||document.querySelector('.card-time.error')){
    const previous=state.catalogMode===mode?state.catalogs:null;
    state.catalogMode=mode;state.catalogs={...previous,...catalogs};lastSignature=signature;
    updateComparison(stamp,state.followNow);
    document.querySelectorAll('.model-select option').forEach(option=>{option.disabled=!state.catalogs[option.value];});
   }
   renderRunStatus();
   optionalLoad=controller;
   refreshOptions(mode,selected,controller);
   $('snapshot-info').dataset.checkedAt=new Date().toISOString();$('snapshot-info').textContent='Live · gecontroleerd '+timeFormatter.format(new Date());$('snapshot-info').classList.remove('error');$('snapshot-info').title='Handmatig verversen; modelruns staan boven de kaarten.';
  }catch(error){
   if(controller.signal.aborted)return;
   clearBusy();scheduleRecovery();
   $('snapshot-info').textContent='Verversen mislukt · probeer opnieuw';$('snapshot-info').classList.add('error');$('snapshot-info').title=error.message;
   if(!state.catalogs){
     $('maps').innerHTML='<p class="feed-error">De actuele modelgegevens zijn tijdelijk niet bereikbaar. Gebruik de verversknop om opnieuw te proberen. <button id="reset-tab">Standaardkaarten herstellen</button></p>';
     $('reset-tab').onclick=()=>{
       try{sessionStorage.removeItem(tabKey);}catch{}
       resetRequested=true;location.reload();
     };
   }
  }finally{
   if(refreshing?.controller===controller){$('refresh-data').disabled=false;refreshing=null;}
  }
 })();
 refreshing={mode,controller,promise};return promise;
}
$('refresh-data').onclick=()=>refreshCatalogs();
$('fog').addEventListener('change',renderLegend);
$('reset-card-order').onclick=()=>{
 cardOrder=normalizeCardOrder(null,cards.length);storeCardOrder();
 if($('card-0'))applyCardOrder();$('options-dialog').close();
 showToast('De standaardvolgorde is hersteld.');
};
const focusSelect=$('focus-model');
function syncRegion(){
 const regional=chosenRegion()!=='benelux';
 $('region-caption').textContent=regional?regionNames[chosenRegion()]:'Regio';
 $('maps').dataset.region=chosenRegion();
 $('region-footer').textContent='Modelkaarten '+regionNames[chosenRegion()]+(regional?' · Water: Kadaster BRT TOP10NL (CC BY 4.0)':'');
 $('region-select').parentElement.dataset.active=String(regional);
 $('reset').title=regional?'Hele regio Zuid-Holland tonen':'Hele Benelux tonen';$('reset').setAttribute('aria-label',$('reset').title);
}
let autoRegionalLayout=false;
function changeRegion(){
 const maps=$('maps'),prior=maps.dataset.region||'benelux';
 // The regional shape is nearly square: 2×2 makes better use of laptop height.
 if(prior==='benelux'&&chosenRegion()==='zh'&&maps.dataset.layout==='4'&&maps.dataset.shape==='row'){
   const preferred=regionalBestShape(maps.clientWidth,maps.clientHeight);
   autoRegionalLayout=preferred==='grid';if(autoRegionalLayout)layout(4,focusSelect.value,preferred);
 }else if(chosenRegion()==='benelux'&&autoRegionalLayout){
   autoRegionalLayout=false;if(maps.dataset.layout==='4'&&maps.dataset.shape==='grid')layout(4,focusSelect.value,'row');
 }
 clearTimeout(viewTimer);lastView='';resetViewUntil=Date.now()+250;views.fill(null);
 for(const frame of maps.querySelectorAll('iframe'))frame.contentWindow?.setVierluikOptions?.(details());
 broadcast({details:details()});syncRegion();saveTab();
}
$('region-select').onchange=changeRegion;
function layout(n,focus=focusSelect.value,shape=$('maps').dataset.shape){
 const maps=$('maps');maps.dataset.layout=n;maps.dataset.focus=focus;maps.dataset.shape=shape==='grid'?'grid':'row';
 focusSelect.value=focus;$('focus-model-label').hidden=n!==1;
 for(const b of document.querySelectorAll('[data-layout]:is(button)'))b.setAttribute('aria-pressed',String(+b.dataset.layout===n&&(n!==4||b.dataset.shape===maps.dataset.shape)));
 maps.scrollLeft=0;maps.scrollTop=0;resizeNavigation();
 broadcast({details:details()});saveTab();followShownModels();renderRunStatus();
}
for(const b of document.querySelectorAll('button[data-layout]'))b.onclick=()=>{autoRegionalLayout=false;layout(+b.dataset.layout,focusSelect.value,b.dataset.shape);};
focusSelect.onchange=()=>layout(1);

// sessionStorage hoort bij dit browsertabblad, ook wanneer de browser het uit geheugen haalt.
const tabKey='weerlab.vierluik.tab.v1';
const tabControls=['rain-window','radar-style','wind-style','region-select','speed','show-values',
 'point-info','provinces','arrows','pressure','fog'];
let savedTime=null,savedPosition=null,resetRequested=false;
const views=cards.map(()=>null);
function validView(view){
 if(!view)return null;
 const {lon,lat,zoom}=view;
 return [lon,lat,zoom].every(Number.isFinite)&&zoom>=1&&zoom<=5&&Math.abs(lat)<=90&&Math.abs(lon)<=180
   ?{lon,lat,zoom}:null;
}
function saveTab(){
 if(resetRequested)return;
 const maps=$('maps'),{layout,focus,shape}=maps.dataset;
 const expanded=maps.querySelector('.map-card.focused');
 const position=savedPosition??{left:maps.scrollLeft,top:maps.scrollTop,expanded:expanded?Number(expanded.id.slice(5)):null};
 const controls=Object.fromEntries(tabControls.map(id=>{
   const el=$(id);
   return [id,el.type==='checkbox'?el.checked:el.value];
 }));
 try{
   sessionStorage.setItem(tabKey,JSON.stringify({
     layer:state.layer,layout,focus,shape,viewVersion:2,position,models:cards.map(c=>c.model),order:cardOrder,views,
     sync:state.sync,controls,time:state.followNow?null:(state.times[state.index]??savedTime)
   }));
 }catch{}
}
function restoreTab(){
 let tab;
 try{tab=JSON.parse(sessionStorage.getItem(tabKey));}catch{}
 if(!tab||!Object.hasOwn(layers,tab.layer))return;
 state.layer=tab.layer;
 if(Number.isFinite(tab.position?.left)&&Number.isFinite(tab.position?.top)){
   const {left,top,expanded}=tab.position;
   savedPosition={left,top,expanded};
 }
 if(Number.isFinite(tab.time)){savedTime=tab.time;state.followNow=false;}
 for(const id of tabControls){
   const el=$(id),value=tab.controls?.[id];
   if(el.type==='checkbox'){if(typeof value==='boolean')el.checked=value;}
   else if([...el.options].some(o=>o.value===value))el.value=value;
 }
 state.sync=tab.sync!==false;
 cardOrder=normalizeCardOrder(tab.order);
 cards.forEach((card,i)=>{
   const model=tab.models?.[i];
   if(MODEL_KEYS.includes(model))Object.assign(card,definitions[model]);
   // Older tabs stored a centre that the shape of a pane had shifted.
   views[i]=tab.viewVersion===2?validView(tab.views?.[i]):null;
 });
 layout(['1','2','4'].includes(tab.layout)?Number(tab.layout):4,/^[0-3]$/.test(tab.focus)?String(tab.focus):'0',tab.shape);
}
restoreTab();
syncRegion();
syncLinkButton();syncLayerControls();
document.addEventListener('change',saveTab);
$('maps').addEventListener('scrollend',saveTab);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveTab();});
window.addEventListener('pagehide',saveTab);
followVersion({own:new URL(import.meta.url).searchParams.get('v'),save:saveTab,
 busy:()=>state.playing||!!cardDrag||!!activeLoad||!!refreshing||!!document.fullscreenElement||!!document.querySelector('dialog[open]')});
renderLegend();
$('maps').innerHTML='<p class="feed-error">Nieuwste modelruns ophalen…</p>';
refreshCatalogs();
