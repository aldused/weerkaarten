import {DEFAULT_IFS_MODEL,FALLBACK_IFS_MODEL,isDirectIFS,nativeIFSLatest,directIFSFrames} from './native-ifs.mjs';
import {blendIFSFields,hourlyIFSFrames,usesIFSPeriod} from './hourly-ifs.mjs';
import {isTimeNavigationKey} from './time-navigation.mjs';
import {readConvectiveFields} from './convective-fields.mjs';
import {installGestureProfile} from './gesture-profile.mjs';
import {buildSignificantFieldAsync,buildThunderFieldAsync,significantVariables,significantType,thunderVariables,SIGNIFICANT_WEATHER} from './significant-weather.mjs';
import {MAP_REGIONS} from './map-regions.mjs';
import {AccumulationFields,accumulationPlan,isAccumulation} from './accumulation.mjs';
import {totalLegend} from './accumulation-colors.mjs';
import {temperatureTimeline} from './temperature-timeline.mjs';
import {discoverGFS,gfsFieldFile} from './gfs-runs.mjs';
import {firstFrameLayers,firstFrameSamples,loadRefinements} from './frame-refinements.mjs';
import {MovingOverlay} from './moving-overlay.mjs';
import {hasIsobars,drawIsobars,drawIsotherms} from './isobars.mjs';
import {weatherSymbol,drawPrecipitationSymbol} from './weather-symbols.mjs';
import {createProjectedGrid} from './projected-grid.mjs';
import {drawCloudHeightLabels} from './cloud-height-labels.mjs';
import {LAYER_COLORS,BASE_LEVELS,BASE_COLORS} from './cloud-display.mjs';
import {CLOUD_STYLES,cloudIconType,isVeryLowCloud} from './cloud-style.mjs';
import {CLOUD_CONDENSATE_KEYS,CLOUD_KEYS,CLOUD_OPTICAL_VARIABLE,cloudBytes} from './cloud-fields.mjs';
import {captureMap,composePNG,exportLegends,pngFilename} from './png-export.mjs';
import {installAreaSelection} from './area-selection.mjs';
import {beaufort,windLegend,windDirectionText} from './wind-style.mjs';
import {MODELS,MODEL_CONFIG,UPPER_AIR_LEVELS,upperAirFile,viewZoom,modelFor,regionalFrames,preserveModelTime,isBenelux,isRegional,isEuropeanHarmonie,modelView,latestModelURL,discoverEuropeanHarmonie} from './forecast-models.mjs';
import {createRegularGrid} from './regular-grid.mjs';
import {installMovableMenu} from './movable-menu.mjs';
import {visibleTimeout} from './frame-scheduler.mjs';
import {FOG_BANDS,fogBand,visibilityText} from './fog-style.mjs';
import {precipitationLegend,PRECIPITATION_THRESHOLD} from './precipitation-colors.mjs';
import {hasPrecipitation,PRECIPITATION_OUTAGE,PRECIPITATION_GAPS} from './precipitation-gaps.mjs';
import {precipitationPeriod} from './precipitation.mjs';
import { forecastLabel, frameSpacingHours, groupForecastDays, chooseDayEntry, nowFrameIndex } from './timeline.mjs';
import {combinedForecastFrames,discoverCachedForecastRuns,isNewerForecastRun} from './forecast-runs.mjs';
import * as mapEngine from './map.mjs';
import {updateCurrentBounds, domainOptions, getRanges} from '@openmeteo/weather-map-layer';
import {FieldPackets,FIELD_ORIGIN} from './field-packets.mjs';
import {createPackedGrid} from './packed-grid.mjs';
import { createSharedTask, consumeTask } from './shared-task.mjs';
import {fieldWindow} from './field-window.mjs';
import {AdjacentFrames} from './adjacent-frames.mjs';
import {WarmQueue,warmOrder} from './warm-frames.mjs';
import {mayRetainFrame} from './retained-frames.mjs';
import { DATA_ROOT, EUROPE, HOUR, FORECAST_DAYS, nearestIndex, normalizeFieldData, localDateKey, fmt, scales, inEurope, runPath, temperatureLegend } from './core.mjs';

const $ = id => document.getElementById(id);
$('app').dataset.moduleReadyMs=Math.round(performance.now());
const paths = {
  search:'M21 21l-6-6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  weather:'M4 6V3M1 9h3M6 5 4 3M10 4V1M14 5l2-2M5 11a5 5 0 0 1 8-5M5 20a5 5 0 1 1 1-10 6 6 0 0 1 12 1 4.5 4.5 0 0 1 0 9Z',
  rain:'M12 2c-2 4-7 9-7 13a7 7 0 0 0 14 0c0-4-5-9-7-13Z',
  temperature:'M9 15V5a3 3 0 0 1 6 0v10a5 5 0 1 1-6 0ZM12 8v10M15 6h3M15 10h3',
  wind:'M4 22V3m0 1 15 4-2 8L4 10m5-5v7m5-5-1 7',
  layers:'m2 8 10-6 10 6-10 6L2 8Zm0 5 10 6 10-6M2 18l10 6 10-6',
  plus:'M12 4v16M4 12h16', minus:'M4 12h16',
  europe:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20Z',
  home:'m3 10 9-7 9 7M5 9v12h14V9M9 21v-7h6v7',
  expand:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5', close:'m6 6 12 12M6 18 18 6',
  down:'m5 9 7 7 7-7', up:'m5 15 7-7 7 7', left:'m15 4-8 8 8 8', right:'m9 4 8 8-8 8', play:'m7 3 14 9-14 9Z', pause:'M8 4v16M16 4v16',
  info:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 10v7M12 6v1',
};
function icon(el, name) {
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="${name === 'play' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${name === 'pause' ? 4 : 1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
document.querySelectorAll('[data-icon]').forEach(el => icon(el, el.dataset.icon));
for(const band of [...FOG_BANDS].reverse()){
  const item=document.createElement('span'),swatch=document.createElement('i');
  swatch.style.setProperty('--fog-color',band.color);swatch.className=band.hatch?'fog-swatch fog-hatched':'fog-swatch';
  item.append(swatch,document.createTextNode(band.label.replace('Zicht ','')));$('fog-bands').append(item);
}
for(const [type,style] of Object.entries(CLOUD_STYLES)){
  const swatch=document.querySelector(`[data-cloud-swatch="${type}"]`);
  swatch.style.setProperty('--cloud-color',`rgba(${style.rgb.join(',')},${style.sample})`);
  swatch.parentElement.addEventListener('click',()=>{
    const input=$(`cloud-${type}`);input.checked=!input.checked;
    input.dispatchEvent(new Event('change'));
  });
}
const cloudDisplay=()=>$('cloud-display').value;
const cloudOptics=()=>$('cloud-optics').checked;
let texturePreference;
const cloudTexture=frame=>texturePreference??true;
const cloudVisibility=()=>($('cloud-low').checked?1:0)|($('cloud-mid').checked?2:0)|($('cloud-high').checked?4:0);
const opticalCloudActive=frame=>frame.mode==='weather'&&$('clouds').checked&&cloudDisplay()==='natural'&&cloudVisibility()===7&&cloudOptics()&&!!frame.samples.cloud_cover?.cloudLiquidWater;
function syncCloudButtons(){
  document.querySelectorAll('[data-cloud-preset]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.cloudPreset)===cloudVisibility())));
  for(const type of ['high','mid','low']){
    const item=document.querySelector(`[data-cloud-swatch="${type}"]`).parentElement,visible=$(`cloud-${type}`).checked;
    item.classList.toggle('cloud-off',!visible);item.setAttribute('aria-pressed',String(visible));
  }
}
if(matchMedia('(max-width:700px)').matches)$('map-legend-panel').open=false;
const modeNames={weather:'Weer',significant:'Significant weer',rain:'Neerslag',temperature:'Temperatuur',wind:'Wind',rain_total:'Cumulatieve neerslag',snow_total:'Cumulatieve sneeuw'};
document.querySelectorAll('[data-mode]').forEach(button=>{const label=document.createElement('span');label.textContent=modeNames[button.dataset.mode];button.append(label);});
const thunderKey=document.createElement('span');thunderKey.id='thunder-key';thunderKey.hidden=true;thunderKey.style.cssText='display:none;font-size:12px;color:#18314c';thunderKey.textContent='● Onweer · modelindicatie';thunderKey.style.color='#b71d70';$('wind-key').after(thunderKey);
for(const item of SIGNIFICANT_WEATHER){const label=document.createElement('span'),swatch=document.createElement('i');swatch.style.background=item.color[3]===0?'transparent':`rgb(${item.color.slice(0,3)})`;label.append(swatch,item.label);$('significant-key').append(label);}
const settingsLabel=document.createElement('span');settingsLabel.textContent='Lagen';$('settings-toggle').append(settingsLabel);

let meta, frames = [], current = null, wanted = 0, revision = 0, rendering = false, refreshing = false;
let checkedAt = Date.now();
let requestedContext = null, startupRevision = 0;
let retryLoad = () => start();
let mode = 'weather', playing = false, playTimer, sourceCounter = 0, cities = [], selectedPoint = null;
let pendingSources = new Map(), cityDrawQueued = false, frameErrors = new Set();
const frameErrorReasons=new Map();
const adjacentFrames=new AdjacentFrames();
// Background byte warm-up of nearby hours: scrubbing and arrow keys then skip the network wait.
const warmQueue=new WarmQueue({concurrency:4,delayMs:300});
let nextFrameReady=false;
const intervalByURL = new Map();
const opticalCloudFiles=new Set();
const hourlyRequests=new Map();
const domain=domainOptions.find(d=>d.value==='ecmwf_ifs');
const fieldPackets=new FieldPackets();
const fieldCache=new Map();
let fieldReads=0;
function trimFieldCache(){
  let bytes=[...fieldCache.values()].reduce((sum,e)=>sum+(e.bytes||0),0);
  while(fieldCache.size>64||(bytes>128*1024*1024&&fieldCache.size>4)){
    const key=[...fieldCache].find(([,e])=>e.task.settled||e.task.controller.signal.aborted)?.[0];
    if(!key)break;bytes-=fieldCache.get(key).bytes||0;fieldCache.delete(key);
  }
}
const accumulationRequests=new Map(),significantRequests=new Map();
// Keep two complete recent frames or modes; their keys include immutable time/run and viewport/settings.
const retainedViews=new Map();
// Time selection requires a click, slider input, or keyboard action.

let modePreparation,modePreparationTimer;
function clearRetainedViews(){for(const view of retainedViews.values())removeLayers(view.ids);retainedViews.clear();}
function cancelModePreparation(){clearTimeout(modePreparationTimer);modePreparation?.abort();modePreparation=null;}
function viewKey(frame,viewMode){
 const b=map.getBounds();
 return JSON.stringify([frame.url,viewMode,tempLevel,cloudDisplay(),cloudVisibility(),cloudOptics(),cloudTexture(frame),$('clouds').checked,$('fog').checked,$('snow').checked,map.getZoom(),b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]);
}
for(const event of ['pointerenter','focus'])document.querySelector('[data-mode="significant"]').addEventListener(event,()=>prepareOtherMode());
function prepareOtherMode(){
 cancelModePreparation();
 if(current?.mode!=='weather'||document.hidden||playing||navigator.connection?.saveData||['slow-2g','2g'].includes(navigator.connection?.effectiveType))return;
 const frame=current;modePreparation=new AbortController();const signal=modePreparation.signal;
 modePreparationTimer=setTimeout(async()=>{
  try{
   await Promise.all([detailsReady,startupDetailsReady]);signal.throwIfAborted();
   const variables=['significant_weather',...($('city-labels').checked?['temperature_2m','wind_u_component_10m']:[])];
   const fields=await Promise.all(variables.map(v=>readField(fieldFile(frame,v),v,signal)));
   signal.throwIfAborted();
   await map.prepareFields(fields.filter(f=>f.variable==='significant_weather').map(f=>({...f,texture:$('texture').checked,cloudVisible:cloudVisibility()})),signal);
  }catch(error){if(error.name!=='AbortError'&&params.get('profile')==='1')console.debug('Significant prefetch',error);}
 },200);
}

const accumulationFields=new AccumulationFields((...args)=>fieldPackets.read(...args));
function packetVariable(file,variable){
  return variable==='cloud_cover'&&opticalCloudFiles.has(file)?CLOUD_OPTICAL_VARIABLE:variable;
}
async function readModelPacket(file,variable,bounds,signal){
  const packet=packetVariable(file,variable);
  try{return await fieldPackets.read(file,packet,bounds,signal);}
  catch(error){
    signal.throwIfAborted();
    if(packet===variable)throw error;
    return fieldPackets.read(file,variable,bounds,signal);
  }
}
function readField(file,variable,signal,fixedWindow){
  signal?.throwIfAborted();
  const b=map.getBounds(),view=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],needed=fieldWindow(view,map.getZoom()).bounds;
  // One surrounding tile is downloaded on a miss; a cache hit only needs to
  // cover the visible window. Small pans then keep the same native fields.
  const window=fixedWindow??fieldWindow(view,map.getZoom(),1280,1);
  const [west,south,east,north]=window.bounds;
  // Reuse an exact native crop only when it covers this complete tile window.
  for(const [cachedKey,entry] of fieldCache){
    const covers=fixedWindow?entry.south===south&&entry.north===north&&entry.west===west&&entry.east===east:
      entry.south<=needed[1]&&entry.north>=needed[3]&&entry.west<=needed[0]&&entry.east>=needed[2];
    if(!entry.task.controller.signal.aborted&&entry.file===file&&entry.variable===variable&&covers){
      fieldCache.delete(cachedKey);fieldCache.set(cachedKey,entry);return consumeTask(entry.task,signal);
    }
  }
  const bounds=window.readBounds;
  const ranges=getRanges(domain.grid,bounds),key=file+'|'+variable+'|'+JSON.stringify(window.bounds);
  $('app').dataset.fieldReads=++fieldReads;
  const task=createSharedTask(async readSignal=>{
    const request=accumulationRequests.get(file);
    const hourly=hourlyRequests.get(file);
    let data;
    if(hourly){
      const {before,after}=hourly.between;
      const fields=await Promise.all([before,after].map(source=>readField(fieldFile(source,variable),variable,readSignal,window)));
      readSignal.throwIfAborted();
      data=blendIFSFields(...fields,hourly,variable).data;
    }else if(['significant_weather','thunderstorm'].includes(variable))data=await (async()=>{
      const frame=significantRequests.get(file),variables=variable==='thunderstorm'?thunderVariables(frame.modelMeta):significantVariables(frame.modelMeta);
      // Read pressure-level data only at times actually published by ECMWF.
      if(thunderVariables(frame.modelMeta).length&&fieldFile(frame,'temperature_500hPa'))variables.push('temperature_500hPa');
      const {fields,unavailable}=await readConvectiveFields(variables,v=>readField(fieldFile(frame,v),v,readSignal),readSignal);
      readSignal.throwIfAborted();const started=performance.now();const build=variable==='thunderstorm'?buildThunderFieldAsync:buildSignificantFieldAsync;const result=await build(fields,window.bounds,MODEL_CONFIG[modelFor(frame.modelMeta)].nativeResolutionKm,readSignal);result.metadata.unavailable=unavailable;$('app').dataset.significantComputeMs=Math.round(performance.now()-started);return result;
    })();
    else if(isAccumulation(variable)&&!file.includes('/ifs-interactive/'))data=await accumulationFields.get(accumulationPlan(request.frame,request.anchor,variable),variable,window.bounds,readSignal,(done,total)=>status(`Totaal berekenen: ${done} van ${total} tijdstappen…`));
    else data=await readModelPacket(file,variable,window.bounds,readSignal);
    if(!['significant_weather','thunderstorm'].includes(variable)&&!isAccumulation(variable)&&(data.metadata.kind!=='regular'||file.includes('/ncep_gfs')))normalizeFieldData(data,variable,intervalByURL.get(file));
    const field={data,grid:data.metadata.kind==='regular'?createRegularGrid(data.metadata.grid):data.metadata.kind==='projected'?createProjectedGrid(data.metadata):createPackedGrid(data.metadata),packed:data.metadata,variable,key,ranges,gridData:domain.grid};
    for(const key of [...CLOUD_KEYS,...CLOUD_CONDENSATE_KEYS])if(data[key])field[key]=data[key];
    if(data.cloudBase)field.cloudBase=data.cloudBase;
    const entry=fieldCache.get(key);
    if(entry)entry.bytes=data.values.byteLength+(data.directions?.byteLength||0)+cloudBytes(field);
    trimFieldCache();
    return field;
  });
  task.promise.catch(()=>{if(fieldCache.get(key)?.task===task)fieldCache.delete(key);});
  fieldCache.set(key,{file,variable,west,south,east,north,task});
  trimFieldCache();
  return consumeTask(task,signal);
}
mapEngine.setWeatherLoader((url,signal)=>{const u=new URL(url.replace(/^om:\/\//,'')),variable=u.searchParams.get('variable');return readField(u.origin+u.pathname,variable,signal).then(field=>({...field,texture:u.searchParams.get('texture')==='1',cloudOptics:u.searchParams.get('cloudOptics')==='1',cloudVisible:Number(u.searchParams.get('clouds')??7),cloudDisplay:u.searchParams.get('cloudDisplay')||'natural'}));});
const params = new URLSearchParams(location.search);
const linkedModel=params.get('model');
let useStartupFallback=!Object.hasOwn(MODELS,linkedModel);
let selectedModel=useStartupFallback?DEFAULT_IFS_MODEL:linkedModel;
// Temperature level: 2 m, 850 hPa or 500 hPa. Pressure levels come from the
// model's own upper-air source (MODEL_CONFIG.upperAir), never from another model.
let tempLevel=Object.hasOwn(UPPER_AIR_LEVELS,params.get('level'))?params.get('level'):'2m';
function tempVariable(modelId){const v=UPPER_AIR_LEVELS[tempLevel];return v!=='temperature_2m'&&!MODEL_CONFIG[modelId]?.upperAir?'temperature_2m':v;}
// Tussenuur: a period field (mean, maximum) belongs to the step that ends
// after it. An instantaneous intensity is taken from the nearest model time.
function periodSource(frame,variable){
 const {before,after,fraction}=frame.between;
 return frame.modelMeta.instantRain&&variable!=='wind_gusts_10m'&&fraction<.5?before:after;
}
// File that holds `variable` for this frame: same model, run and valid time.
function fieldFile(frame,variable){
 if(['significant_weather','thunderstorm'].includes(variable)){const file=frame.url+'/'+variable;significantRequests.set(file,frame);return file;}
 if(frame.between){
  if(usesIFSPeriod(variable))return fieldFile(periodSource(frame,variable),variable);
  hourlyRequests.set(frame.url,frame);
  return frame.url;
 }
 if(isAccumulation(variable)&&isDirectIFS(modelFor(frame.modelMeta)))return frame.url;
 if(isAccumulation(variable)){
  const anchor=frame.accumulationAnchor??frame.time-frame.hours*HOUR,file=frame.url+'/sum/'+anchor+'/'+variable;
  accumulationRequests.set(file,{frame,anchor});return file;
 }
if(modelFor(frame.modelMeta)==='ncep_gfs013')return gfsFieldFile(frame,variable);return variable.endsWith('hPa')?upperAirFile(frame,modelFor(frame.modelMeta),variable):frame.url;}
$('model-select').value=selectedModel;
$('model-select').addEventListener('change',()=>{const next=$('model-select').value,keepView=isDirectIFS(selectedModel)&&isDirectIFS(next);useStartupFallback=false;selectedModel=next;start(undefined,next,!keepView);});
// Optional local diagnostics: no reporting endpoint and no visitor tracking.
if(params.get('profile')==='1'){
  setInterval(()=>{
    $('app').dataset.cacheStats=JSON.stringify({...map.performanceStats(),fieldEntries:fieldCache.size,fieldBytes:[...fieldCache.values()].reduce((n,e)=>n+(e.bytes||0),0)});
  },1000);
  globalThis.weerlabProfile={project:(lon,lat)=>{const p=map.project([lon,lat]);return {x:p.x,y:p.y};},padding:()=>viewPadding(),zoom:()=>map.getZoom(),stats:()=>map.performanceStats(),samples:()=>mapEngine.renderStats.samples,fields:()=>[...fieldCache.values()].map(e=>({variable:e.variable,bounds:[e.west,e.south,e.east,e.north]}))};
}
const coords = (params.get('center') || '5.94,51.96').split(',').map(Number);
const initialCenter = inEurope(coords[0], coords[1]) ? coords : [5.94, 51.96];
const initialZoom = Math.min(10, Math.max(1, Number(params.get('zoom')) || 6.3));

const map = new mapEngine.Map({
  container:'map', center:initialCenter, zoom:initialZoom, maxZoom:11, minZoom:1,
  maxBounds:[[EUROPE[0], EUROPE[1]], [EUROPE[2], EUROPE[3]]],
  renderWorldCopies:false, attributionControl:false, dragRotate:false, pitchWithRotate:false,
  canvasContextAttributes:{antialias:true},
  style:{version:8, sources:{
    countries:{type:'geojson',data:'./assets/countries.geojson'},
  }, layers:[
    {id:'background',type:'background',paint:{'background-color':'#2f6394'}},
    {id:'borders',type:'line',source:'countries',paint:{'line-color':'#233734','line-opacity':.75,'line-width':['interpolate',['linear'],['zoom'],3,.45,7,1.15,10,1.6]}},
  ]},
});
map.touchZoomRotate.disableRotation();
map.addControl(new mapEngine.AttributionControl({compact:true,customAttribution:'<span id="model-attribution">Modeldata · Weerlab</span> · Natural Earth'}),'bottom-right');
map.addControl(new mapEngine.ScaleControl({maxWidth:100,unit:'metric'}),'bottom-left');
const mapReady = new Promise(resolve => map.once('load',resolve));
map.on('error', e => {
  if (e.sourceId && pendingSources.has(e.sourceId)) {
    frameErrors.add(e.sourceId);frameErrorReasons.set(e.sourceId,e.error?.message||'Kaartbron niet bereikbaar');
    pendingSources.get(e.sourceId)?.();
  }
  // A tile request cancelled by fast navigation (pan, zoom, new hour) is not a failure.
  else if(current?.ids.includes(e.sourceId)&&e.error?.name!=='AbortError'&&!/aborted/i.test(e.error?.message??''))status('Kaartdeel kon niet worden opgehaald. Probeer opnieuw.',true);
});
if(params.get('profile')==='1')installGestureProfile(map,$('app'));
const movingOverlay=new MovingOverlay(map,$('places'),queueCityDraw);
map.on('movestart',()=>movingOverlay.start());
map.on('move',()=>movingOverlay.move());
map.on('moveend',()=>movingOverlay.finish());
map.on('movestart',()=>{clearTimeout(sliderTimer);cancelPreparation();cancelModePreparation();clearRetainedViews();});
map.on('resize',()=>{queueCityDraw();clearRetainedViews();cancelModePreparation();});
map.on('moveend', () => {
  const b=map.getBounds(); updateCurrentBounds([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]);
  if (current&&!refreshing) updateViewportSamples();
  // An automatic model view belongs to the screen, not to the link: sharing
  // or reloading on another device must compute its own view again.
  const c=map.getCenter(), u=new URL(location.href);
  if(autoView){u.searchParams.delete('center');u.searchParams.delete('zoom');}
  else{u.searchParams.set('center',`${c.lng.toFixed(4)},${c.lat.toFixed(4)}`);u.searchParams.set('zoom',map.getZoom().toFixed(2));}
  history.replaceState(null,'',u);
});
// ---- Responsive default view -------------------------------------------
// Every model has its own view (MODEL_CONFIG.view). It is recomputed from the
// free map area, i.e. the map minus the brand/toolbars at the top and the
// time dock at the bottom, whenever that area changes: window resize,
// rotation, fullscreen, the dock opening/closing or moving. It stays
// automatic until the visitor pans or zooms; the home button restores it.
let autoView=!params.has('center');
function viewPadding(){
  const area=$('map').getBoundingClientRect(),h=area.height,w=area.width;
  let top=12,bottom=12;
  // Horizontal top bars only; the narrow zoom column at the right edge is
  // part of the side margin, not a band across the map.
  for(const el of document.querySelectorAll('.brand,.top-left,.layer-toolbar')){
    const r=el.getBoundingClientRect();
    if(r.width&&r.height&&r.height<h*.3&&r.bottom<area.top+h*.5)top=Math.max(top,r.bottom-area.top+8);
  }
  const dock=document.querySelector('.bottom-area').getBoundingClientRect();
  if(dock.height&&getComputedStyle(document.querySelector('.bottom-area')).display!=='none'&&dock.top>area.top+h*.3)bottom=Math.max(bottom,area.bottom-dock.top+8);
  // On a very low screen (landscape phone) never let overlays leave less than
  // 45% of the height for the Netherlands; they are translucent/collapsible.
  const free=h-top-bottom,minFree=h*.45;
  if(free<minFree){const k=Math.max(0,(h-minFree))/(top+bottom);top*=k;bottom*=k;}
  const side=w<=700?10:24;
  return {top:Math.round(top),bottom:Math.round(bottom),left:side,right:side};
}
function fitModelView(modelId=selectedModel){
  $('region-select').value='';
  const view=modelView(modelId);
  const padding=viewPadding();let measured;
  map.fitView(view,padding,zoomFor=>{measured=[zoomFor(view.core),zoomFor(view.context)];return viewZoom(view,zoomFor);});
  autoView=true;Object.assign($('app').dataset,{autoView:'true',viewZoom:map.getZoom().toFixed(2),viewPadding:[padding.top,padding.right,padding.bottom,padding.left].join(' '),viewFit:measured.map(z=>z.toFixed(2)).join(' ')});
}
function manualView(){ $('region-select').value='';if(autoView){autoView=false;$('app').dataset.autoView='false';}}
for(const type of ['pointerdown','wheel','touchstart'])$('map').addEventListener(type,manualView,{passive:true});
$('map').addEventListener('keydown',e=>{if(/^(Arrow|\+|-|=)/.test(e.key))manualView();});
let refitTimer;
function scheduleRefit(){clearTimeout(refitTimer);refitTimer=setTimeout(()=>{if(autoView)fitModelView();else map.native.invalidateSize({pan:false});},120);}
addEventListener('resize',scheduleRefit);addEventListener('orientationchange',scheduleRefit);
document.addEventListener('fullscreenchange',scheduleRefit);
new ResizeObserver(scheduleRefit).observe($('map'));
if(autoView)fitModelView();
let viewportRevision=0,viewportController;
async function updateViewportSamples(){
  viewportController?.abort();viewportController=new AbortController();
  const rev=++viewportRevision,frame=current,started=performance.now(),signal=viewportController.signal;
  try{
    // Leaflet extends the existing tile layers by itself; rebuilding all layers
    // here caused avoidable downloads, duplicated rendering and flashing on pan.
    const vars=sampleVariables(variablesForMode(frame.modelMeta,frame),frame.modelMeta);
    const fields=await Promise.all(vars.map(v=>readField(fieldFile(frame,v),v,signal)));
    if(rev!==viewportRevision||current!==frame)return;
    // moveend already repainted the overlay at its new screen position.
    // Only repaint again when a crop or previously missing field changed.
    const changed=vars.some((v,i)=>current.samples[v]!==fields[i]);
    vars.forEach((v,i)=>{current.samples[v]=fields[i];});
    if(changed){queueCityDraw();updatePoint();}
    $('app').dataset.panDataMs=Math.round(performance.now()-started);
    prepareAdjacentFrames();
  }catch(error){if(rev===viewportRevision&&current===frame&&error.name!=='AbortError')status(error.message,true);}
}
  map.on('click',e => {
  if(!inEurope(e.lngLat.lng,e.lngLat.lat))return;
  const near=drawnCities.find(c=>Math.hypot(c.x-e.point.x,c.y-e.point.y)<28);
  showPoint(near ? {lng:near.lon,lat:near.lat,name:near.name} : {...e.lngLat,name:`${e.lngLat.lat.toFixed(2)}° N, ${e.lngLat.lng.toFixed(2)}° E`});
});

function status(text, error=false) {
  $('status-text').textContent=text;$('status').classList.toggle('error',error);$('status').hidden=false;$('retry').hidden=!error;
}
async function json(url, signal) {
  const transport=url.startsWith(DATA_ROOT)&&url.endsWith('.json')?FIELD_ORIGIN+new URL(url).pathname:url;
  const response=await fetch(transport,{signal:signal || AbortSignal.timeout(16000),cache:'no-cache'});
  if(!response.ok) throw new Error(`Bron niet bereikbaar (${response.status})`);
  return response.json();
}
let runCacheTime=0;
// ECMWF publishes four runs a day. Stored metadata of the run that is still
// on screen may open the map without any metadata request; the existing run
// check then verifies it and replaces the whole frame when a newer run exists.
async function discoverRuns(now,prefetchedLatest) {
  let saved;
  try{saved=JSON.parse(localStorage.getItem('weerlab-ecmwf-runs-v2'));}catch{}
  const result=await discoverCachedForecastRuns(json,now,saved,prefetchedLatest);
  runCacheTime=result.savedAt;
  if(result.needsCheck){checkedAt=0;setTimeout(()=>checkForNewRun(),1200);}
  return result.metas;
}

let modelDiscoveryController;
function fallbackFromFineResolution(modelId){
  if(current||!useStartupFallback||modelId!==DEFAULT_IFS_MODEL)return false;
  useStartupFallback=false;
  selectedModel=FALLBACK_IFS_MODEL;
  $('model-select').value=selectedModel;
  start(undefined,selectedModel);
  return true;
}
async function start(prefetchedLatest,modelId=selectedModel,focusRegion=false) {
  modelDiscoveryController?.abort();modelDiscoveryController=new AbortController();
  const signal=modelDiscoveryController.signal;
  if(!current){$('interval-label').textContent=MODELS[modelId].detail;$('model-coverage').textContent=MODELS[modelId].region;}
  $('model-select').setAttribute('aria-busy','true');
  const startup=++startupRevision;
  retryLoad=()=>start(undefined,modelId,focusRegion);
  refreshing=true;stopPlayback();cancelPreparation();cancelModePreparation();clearRetainedViews();clearTimeout(sliderTimer);revision++;renderController?.abort();status(`${MODELS[modelId].label}-verwachting ophalen…`);
  try {
    const now=Date.now();
    let timeline;
    if(isDirectIFS(modelId)){
      const latest=await (prefetchedLatest??json(nativeIFSLatest(modelId),signal));
      const native=directIFSFrames(latest,modelId,Date.parse(latest.reference_time));
      for(const frame of native)if(frame.modelMeta.variables.includes(CLOUD_OPTICAL_VARIABLE))opticalCloudFiles.add(frame.url);
      timeline=hourlyIFSFrames(native,now);
    }else if(modelId==='ecmwf_ifs'){
      const candidateMetas=await discoverRuns(now,prefetchedLatest);
      if(startup!==startupRevision)return;
      timeline=combinedForecastFrames(candidateMetas,now);
      try{localStorage.setItem('weerlab-ecmwf-runs-v2',JSON.stringify({savedAt:runCacheTime,metas:candidateMetas}));}catch{}
    }else if(modelId==='ncep_gfs013')timeline=await discoverGFS(url=>json(url,signal),now);
    else if(isEuropeanHarmonie(modelId))timeline=await discoverEuropeanHarmonie(url=>json(url,signal),modelId,now);
    else timeline=regionalFrames(await json(latestModelURL(modelId),signal),modelId,now);
    if(startup!==startupRevision)return;
    $('app').dataset.metadataReadyMs=Math.round(performance.now());
    timeline.forEach(f=>{
      intervalByURL.set(f.url,f.hours);
      f.accumulationAnchor=isDirectIFS(modelId)?Date.parse(f.modelMeta.reference_time):timeline[0].time-timeline[0].hours*HOUR;
    });
    if(mode==='snow_total'&&!timeline[0].modelMeta.variables.includes('snowfall_water_equivalent'))mode='rain_total';
    await mapReady;
    if(startup!==startupRevision)return;
    // Benelux is intentionally tighter than the full regional export. Explicit
    // model changes use its named region; later hours preserve the user's view.
    // Explicit model change: that model's own default view. First load:
    // unless a link carries its own centre. Later runs keep the user's view.
    if(focusRegion||(!current&&autoView))fitModelView(modelId);
    const b=map.getBounds();updateCurrentBounds([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]);
    // A refresh preserves the chosen forecast time where the new run permits
    // it. The previous run and its controls stay together until a full frame
    // from this candidate has loaded successfully.
    const linkedTime=params.get('time');
    const requestedTime=linkedTime&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/.test(linkedTime)?Date.parse(linkedTime):NaN;
    let selectedTime=requestedContext?.timeline[wanted]?.time??current?.time??(Number.isFinite(requestedTime)?requestedTime:undefined);
    const selection=preserveModelTime(timeline,selectedTime);selectedTime=selection.time;
    $('model-notice').textContent=selection.outside?'De gekozen datum valt buiten deze modelrun. Het eerst beschikbare tijdstip wordt getoond.':'';
    const index=selectedTime===undefined?0:nearestIndex(timeline,selectedTime);
    refreshing=false;requestFrame(index,true,{meta:timeline[index].modelMeta,timeline});
  } catch(error) {
    if(startup!==startupRevision)return;
    if(fallbackFromFineResolution(modelId))return;
    if(current){wanted=current.index;requestedContext={meta:current.modelMeta,timeline:current.timeline,fullTimeline:current.fullTimeline};}
    if(current){selectedModel=modelFor(current.modelMeta);$('model-select').value=selectedModel;}
    refreshing=false;status(`${error.message}. ${current?'Het vorige model blijft zichtbaar. ':''}Probeer opnieuw.`,true);
  }finally{if(startup===startupRevision)$('model-select').setAttribute('aria-busy','false');}
}

let dayGroups=[],timelineDayKey='',hoursDayKey='';
function buildTimeline(timeline){
  dayGroups=groupForecastDays(timeline);timelineDayKey=localDateKey(Date.now());hoursDayKey='';
  const container=$('days');container.replaceChildren();
  for(const day of dayGroups){
    const button=document.createElement('button');button.type='button';button.dataset.day=day.key;
    button.textContent=day.label;const small=document.createElement('small');small.textContent=day.date;button.append(small);
    button.title=day.full;button.setAttribute('aria-label',day.full);button.setAttribute('aria-pressed','false');
    button.addEventListener('click',()=>{stopPlayback();requestFrame(chooseDayEntry(day,requestedContext?.timeline[wanted]?.time??current?.time)?.index??day.target.index);});container.append(button);
  }
  $('time-slider').max=(timeline.at(-1).time-timeline[0].time)/HOUR;const span=Number($('time-slider').max);$('range-end').textContent=span>=240?'+'+Math.ceil(span/24)+' dagen':`+${span} uur`;
  document.querySelector('.timeline').setAttribute('aria-label',`Verwachting tot ${forecastLabel(timeline.at(-1).time).text}`);
  $('time-ticks').replaceChildren();
  const divisions=span>=240?10:Math.min(5,Math.ceil(span/12));
  for(let i=0;i<=divisions;i++){const tick=document.createElement('span'),hours=Math.round(span*i/divisions);tick.textContent=i?(span>=240?`+${Math.round(hours/24)}d`:`+${hours}u`):'nu';$('time-ticks').append(tick);}
}
function showHours(day){
  $('hours-section').hidden=!day?.hoursVisible;
  if(!day?.hoursVisible){hoursDayKey='';return;}
  if(hoursDayKey===day.key)return;
  hoursDayKey=day.key;$('hours').replaceChildren();
  $('hours-day').textContent=`${day.label} · ${day.date}`;
  $('hours').setAttribute('aria-label',`Tijdstip op ${day.full}`);
  for(const entry of day.entries){
    const button=document.createElement('button');button.type='button';button.textContent=entry.label;button.dataset.index=entry.index;button.dataset.utc=entry.iso;
    const time=forecastLabel(entry.time).full+(entry.interpolated?' · berekend tussenuur':'');
    button.setAttribute('aria-label',time);button.title=time;
    button.setAttribute('aria-pressed','false');button.addEventListener('click',()=>{stopPlayback();requestFrame(entry.index);});$('hours').append(button);
  }
}
function syncTimeChoices(frame,pending=false){
  if(!dayGroups.length)return;
  const key=localDateKey(frame.time),day=dayGroups.find(d=>d.key===key);
  showHours(day);
  for(const b of $('days').children){
    const active=b.dataset.day===key;
    b.classList.toggle('is-pending',pending&&active);b.setAttribute('aria-busy',String(pending&&active));
    if(!pending){const changed=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',String(active));if(active&&changed)b.scrollIntoView({block:'nearest',inline:'nearest'});}
  }
  for(const b of $('hours').children){
    const active=Number(b.dataset.index)===frame.index;
    b.classList.toggle('is-pending',pending&&active);b.setAttribute('aria-busy',String(pending&&active));
    const changed=b.getAttribute('aria-pressed')!=='true';
    b.setAttribute('aria-pressed',String(!pending&&active||pending&&Number(b.dataset.index)===current?.index));
    if(active&&!pending&&changed){const rect=b.getBoundingClientRect(),strip=$('hours').getBoundingClientRect();if(rect.left<strip.left||rect.right>strip.right)b.scrollIntoView({block:'nearest',inline:'nearest'});}
  }
}
function setMenuCollapsed(collapsed){
  document.querySelector('.bottom-area').classList.toggle('is-collapsed',collapsed);
  $('menu-details').hidden=collapsed;$('menu-toggle').setAttribute('aria-expanded',String(!collapsed));
  const label=collapsed?'Menu uitklappen':'Menu inklappen';$('menu-toggle').setAttribute('aria-label',label);$('menu-toggle').title=label;icon($('menu-toggle'),collapsed?'up':'down');queueCityDraw();
}
$('menu-toggle').addEventListener('click',()=>setMenuCollapsed($('menu-toggle').getAttribute('aria-expanded')==='true'));
// Low screens and phones start with the compact dock: the expanded menu would
// otherwise cover most of the map (and the Netherlands) on a phone.
const shortViewport=matchMedia('(max-height: 650px), (max-width: 700px)');
setMenuCollapsed(shortViewport.matches);
installMovableMenu(document.querySelector('.bottom-area'),$('menu-drag'),$('menu-reset'),queueCityDraw);
shortViewport.addEventListener('change',event=>{if(event.matches)setMenuCollapsed(true);});
// Only an actual menu size change updates layout; map motion never measures it.
let dockWidth=0,dockHeightSeen=0;
new ResizeObserver(entries=>{
  const {width,height}=entries[0].contentRect;
  document.documentElement.style.setProperty('--dock-height',`${Math.ceil(height)}px`);queueCityDraw();
  // The dock covers the bottom of the map: its height is part of the view.
  if(Math.abs(height-dockHeightSeen)>4){dockHeightSeen=height;scheduleRefit();}
  if(Math.abs(width-dockWidth)>1){dockWidth=width;requestAnimationFrame(()=>{
    for(const id of ['days','hours'])$(id).querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'center'});
  });}
}).observe(document.querySelector('.bottom-area'));
// Refinements of the same frame: they must not delay the first usable map.
const OPTIONAL_LAYERS=['visibility','snowfall_water_equivalent','thunderstorm'];
// 'run': no precipitation at all; 'cells': single gaps in this view; else null.
function precipitationState(frame){
  if(!['weather','significant','rain','rain_total'].includes(frame.mode))return null;
  if(!hasPrecipitation(frame.modelMeta))return 'run';
  return Object.values(frame.samples).some(s=>s?.packed?.missingCells)?'cells':null;
}
function variablesForMode(modelMeta=meta,frame){
  // A run without precipitation keeps its other layers; never request the field.
  const rain=hasPrecipitation(modelMeta);
  if(!rain&&['significant','rain','rain_total'].includes(mode))return [];
  if(mode==='significant')return ['significant_weather'];
  if(mode==='rain_total')return ['precipitation_total'];
  if(mode==='snow_total')return ['snowfall_total'];
  if(mode==='temperature'){const v=tempVariable(modelFor(modelMeta));return !frame||fieldFile(frame,v)?[v]:[];}
  if(mode==='wind') return ['wind_u_component_10m'];
  if(mode==='weather'&&$('clouds').checked&&cloudDisplay()==='base')return ['cloud_cover'];
  return [...(mode==='weather'&&$('clouds').checked?['cloud_cover',...($('fog').checked&&modelMeta.variables.includes('visibility')?['visibility']:[])]:[]),...(rain?['precipitation']:[]),...($('snow').checked&&modelMeta.variables.includes('snowfall_water_equivalent')?['snowfall_water_equivalent']:[]),...(mode==='weather'&&thunderVariables(modelMeta).length?['thunderstorm']:[])];
}
function sampleVariables(layerVariables,modelMeta){
  const labels=$('city-labels').checked?(mode==='wind'?(modelMeta.variables.includes('wind_gusts_10m')?['wind_gusts_10m']:[]):(mode==='temperature'||mode.endsWith('_total'))?[]:['temperature_2m']):[];
  return [...new Set([...layerVariables,...labels,...(mode==='significant'&&$('city-labels').checked?['wind_u_component_10m']:[]),...($('isobars').checked&&hasIsobars(modelMeta)?['pressure_msl']:[])])];
}
function weatherURL(frame,variable){return `om://${fieldFile(frame,variable)}?variable=${variable}&interpolation=monotone&color_blend=true&clouds=${cloudVisibility()}&cloudDisplay=${cloudDisplay()}&texture=${Number(cloudTexture(frame))}&cloudOptics=${Number(cloudOptics())}`;}
function addLayer(frame,variable,prefix,preview=false){
  const id=`${prefix}-${variable}`;
  map.addSource(id,{type:'raster',url:weatherURL(frame,variable),preview,tileSize:256,maxzoom:10});
  map.addLayer({id,type:'raster',source:id,paint:{'raster-opacity':.00001,'raster-fade-duration':0}},'borders');
  return id;
}
function removeLayers(ids){for(const id of ids){pendingSources.delete(id);frameErrors.delete(id);frameErrorReasons.delete(id);if(map.getLayer(id)) map.removeLayer(id);if(map.getSource(id)) map.removeSource(id);}}
function awaitSources(ids,signal){
  return new Promise((resolve,reject)=>{
    const cleanup=()=>{stopTimer();signal?.removeEventListener('abort',abort);map.off('sourcedata',check);ids.forEach(id=>pendingSources.delete(id));};
    const check=()=>{
      if(ids.some(id=>frameErrors.has(id))){cleanup();reject(new Error(frameErrorReasons.get(ids.find(id=>frameErrors.has(id)))||'Een weerlaag kon niet worden geladen'));return;}
      if(ids.every(id=>map.getSource(id)&&map.isSourceLoaded(id))){cleanup();resolve();}
    };
    const abort=()=>{cleanup();reject(signal.reason);};
    // Only visible seconds count: a background tab renders very slowly and
    // must show its finished map on return, not a load error.
    const stopTimer=visibleTimeout(mode.endsWith('_total')?240000:120000,()=>{cleanup();reject(new Error('Het laden van de ECMWF-kaart duurt te lang'));});
    signal?.addEventListener('abort',abort,{once:true});
    ids.forEach(id=>pendingSources.set(id,check));map.on('sourcedata',check);if(signal?.aborted)abort();else check();
  });
}
let loadingNoticeTimer;
// Soft time change. A pending fade is always finished first, so layer
// bookkeeping (retained frames, removal) never sees a half-faded frame.
let pendingFade=null;
const FADE_MS=140;
let lastCommitAt=0;
function flushFade(){if(!pendingFade)return;const f=pendingFade;pendingFade=null;cancelAnimationFrame(f.raf);f.finish();}
function crossfade(ids,finish){
  flushFade();
  const target=()=>Number($('opacity').value)/100;
  // Fast stepping (arrow keys, playback, clicking through) switches instantly:
  // a fade would only add delay there.
  const rapid=performance.now()-lastCommitAt<450;lastCommitAt=performance.now();
  const reduced=rapid||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||document.hidden;
  const set=v=>ids.forEach(id=>map.getLayer(id)&&map.setPaintProperty(id,'raster-opacity',v));
  if(reduced){set(target());finish();return;}
  const t0=performance.now(),f={finish:()=>{set(target());finish();}};
  const step=now=>{
    if(pendingFade!==f)return;
    const p=Math.min(1,(now-t0)/FADE_MS),e=p*p*(3-2*p);
    if(p>=1){pendingFade=null;f.finish();return;}
    set(Math.max(.00001,target()*e));f.raf=requestAnimationFrame(step);
  };
  // Throttled rAF (busy or background page) must never strand the old frame.
  setTimeout(()=>{if(pendingFade===f)flushFade();},FADE_MS+200);
  set(.00001);pendingFade=f;f.raf=requestAnimationFrame(step);
}
async function renderFrame(index,rev,signal,context){
  flushFade();
  const started=performance.now();
  viewportController?.abort();viewportRevision++;pointController?.abort();
  const frame=context.timeline[index], modelMeta=frame.modelMeta??context.meta, layerMode=mode, vars=variablesForMode(modelMeta,frame);
  map.setFrameBudget(vars.length);
  retryLoad=()=>requestFrame(index,true,context);
  const key=viewKey(frame,layerMode),retained=retainedViews.get(key);
  retainedViews.delete(key);
  if(params.get('profile')==='1'){$('app').dataset.retainedFrameHit=String(!!retained);$('app').dataset.retainedFrameCount=String(retainedViews.size);}
  const initialVars=firstFrameLayers(vars,!!current);
  const ids=retained?.ids??initialVars.map(v=>addLayer(frame,v,`frame${sourceCounter}`,!current&&v==='cloud_cover'));sourceCounter++;
  // The first view reveals each layer as soon as its first tile is painted. Later time changes
  // remain atomic, so there is never a mixture of different forecast hours.
  let reveal;
  if(!current){
    updateTimeHeading(frame,modelMeta);
    reveal=event=>{
      if(rev!==revision){map.off('sourcedata',reveal);return;}
      for(const id of ids)if(map.getSource(id)&&(map.isSourceLoaded(id)||(event?.firstTile&&event.sourceId===id))&&!frameErrors.has(id)){
        map.setPaintProperty(id,'raster-opacity',Number($('opacity').value)/100);
        if(!OPTIONAL_LAYERS.some(v=>id.endsWith(v))&&!$('app').dataset.firstVisibleWeatherMs){$('app').dataset.firstVisibleWeatherMs=Math.round(performance.now());$('app').dataset.firstVisibleLayer=id;}
      }
      // Keep listening while the optional layers of this same frame finish.
      if(ids.every(id=>!map.getSource(id)||map.isSourceLoaded(id)))map.off('sourcedata',reveal);
    };
    map.on('sourcedata',reveal);
  }
  // The previous hour stays visible while the next one is prepared, so a
  // loading notice is only useful for the first map or a really slow source.
  clearTimeout(loadingNoticeTimer);
  if(!current)status(`Laden: ${forecastLabel(frame.time).text}…`);
  else loadingNoticeTimer=setTimeout(()=>{if(rev===revision&&$('app').dataset.frameStatus==='loading')status(`Laden: ${forecastLabel(frame.time).text}…`);},1500);
  $('app').dataset.frameStatus='loading';
  try {
    const allSampleVars=sampleVariables(vars,modelMeta);
    const sampleVars=firstFrameSamples(allSampleVars,vars,!!current);
    const deferredVars=allSampleVars.filter(v=>!sampleVars.includes(v));
    // The first map must not wait for mist and snow: both are refinements of
    // the same frame and cost roughly half of all tiles. A later time change
    // still switches every layer together, so no two hours are ever mixed.
    const requiredIds=ids;
    let [,...fields]=await Promise.all([awaitSources(requiredIds.length?requiredIds:ids,signal),...sampleVars.map(v=>retained?.samples[v] ?? readField(fieldFile(frame,v),v,signal))]);
    // A pan during loading may change the crop while the time stays the same.
    // Commit city/point values only once they cover the current tile window.
    for(;;){
      signal.throwIfAborted();
      const b=map.getBounds(),needed=fieldWindow([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],map.getZoom()).bounds;
      if(fields.every(f=>{const a=f.packed.bounds;return a[0]<=needed[0]&&a[1]<=needed[1]&&a[2]>=needed[2]&&a[3]>=needed[3];}))break;
      fields=await Promise.all(sampleVars.map(v=>readField(fieldFile(frame,v),v,signal)));
    }
    if(rev!==revision){removeLayers(ids);return false;}
    const samples={};
    sampleVars.forEach((v,i)=>{samples[v]=fields[i];});
    const old=current;
    meta=modelMeta;frames=context.timeline;
    current={...frame,index,ids,variables:vars,viewKey:key,mode:layerMode,level:layerMode==='temperature'&&!MODEL_CONFIG[modelFor(modelMeta)]?.upperAir?'2m':tempLevel,samples,modelMeta,timeline:context.timeline,fullTimeline:context.fullTimeline};
    const committed=current;
    // City temperatures and optional first-frame fields must not hold up the
    // primary weather. They may only attach to this exact committed frame.
    const refinements=loadRefinements(deferredVars,{
      read:variable=>readField(fieldFile(frame,variable),variable,signal),
      isCurrent:()=>current===committed&&rev===revision,
      apply:(variable,field)=>{committed.samples[variable]=field;syncUI();queueCityDraw();updatePoint();},
    });
    if(!old)startupDetailsReady=Promise.allSettled([refinements,attachStartupLayers(committed,vars.filter(v=>!initialVars.includes(v)),rev,signal)]);
    if(old?.timeline!==current.timeline){
      buildTimeline(current.timeline);
      // Only after the replacement frame is usable may obsolete runs leave
      // persistent storage. Keep both the latest and its long-range fallback.

      // Packet cache keys contain the complete immutable run/file path.
      // Retain recently viewed other models within the same bounded LRU.
      // Every entry already owns its immutable model/run/field/area identity.
      trimFieldCache();
    }
    const retireOld=()=>{
      if(old){
        if(mayRetainFrame(old,viewKey(old,old.mode),id=>map.isSourceLoaded(id)&&!frameErrors.has(id))){
          const previous=retainedViews.get(old.viewKey);if(previous)removeLayers(previous.ids);
          old.ids.forEach(id=>map.getLayer(id)&&map.setPaintProperty(id,'raster-opacity',0));retainedViews.set(old.viewKey,old);
        }else{removeLayers(old.ids);clearRetainedViews();}
      }
      while(retainedViews.size>(navigator.deviceMemory&&navigator.deviceMemory<=4?2:4) || [...retainedViews.values()].reduce((n,v)=>n+map.layerCanvasBytes(v.ids),0)>(navigator.deviceMemory&&navigator.deviceMemory<=4?32:96)*1024*1024){
        const [k,v]=retainedViews.entries().next().value;removeLayers(v.ids);retainedViews.delete(k);
      }
    };
    // Crossfade: the new hour fades in on top of the old one, which only
    // leaves once the fade is done. Both hours are never shown mixed at rest.
    if(old)crossfade(ids,retireOld);
    else{ids.forEach(id=>map.setPaintProperty(id,'raster-opacity',Number($('opacity').value)/100));retireOld();}
    syncUI();queueCityDraw();updatePoint();$('status').hidden=true;
    $('app').dataset.frameStatus='ready';$('app').dataset.validTime=frame.iso;$('app').dataset.intervalHours=frame.hours;
    delete $('app').dataset.lastLoadError;
    $('app').dataset.frameLoadMs=Math.round(performance.now()-started);
    if(!$('app').dataset.firstWeatherMs)$('app').dataset.firstWeatherMs=Math.round(performance.now());
    loadMapDetails();
    return true;
  } catch(error){
    removeLayers(ids);
    if(rev!==revision||error.name==='AbortError')return false;
    $('app').dataset.lastLoadError=error.message;$('status-text').title=error.message;
    if(current){wanted=current.index;requestedContext={meta:current.modelMeta,timeline:current.timeline,fullTimeline:current.fullTimeline};syncUI();}
    stopPlayback();$('app').dataset.frameStatus='error';
    status(`De weergegevens konden niet worden geladen. ${current?'De vorige tijdstap blijft zichtbaar.':'Probeer opnieuw.'}`,true);
    return false;
  }finally{if(reveal&&(rev!==revision||ids.every(id=>!map.getSource(id)||map.isSourceLoaded(id))))map.off('sourcedata',reveal);}
}
// Optional weather tiles do not compete with the first cloud/rain image.
let startupDetailsReady=Promise.resolve();
async function attachStartupLayers(frame,variables,rev,signal){
  const ids=variables.map(v=>addLayer(frame,v,`frame${sourceCounter}`));sourceCounter++;
  frame.ids.push(...ids);
  const reveal=event=>{
    if(current!==frame||rev!==revision)return;
    for(const id of ids)if(map.getSource(id)&&!frameErrors.has(id)&&(map.isSourceLoaded(id)||(event?.firstTile&&event.sourceId===id)))map.setPaintProperty(id,'raster-opacity',Number($('opacity').value)/100);
  };
  map.on('sourcedata',reveal);
  try{await awaitSources(ids,signal);reveal();}
  catch{if(current===frame){removeLayers(ids);frame.ids=frame.ids.filter(id=>!ids.includes(id));}}
  finally{map.off('sourcedata',reveal);}
}
let detailsStarted=false,detailsReady=Promise.resolve();
function loadMapDetails(){
  if(detailsStarted)return;detailsStarted=true;
  const mapDetails=map.loadDetails();
  const cityDetails=fetch('./assets/cities.json').then(r=>{if(!r.ok)throw new Error('Plaatsnamen laden mislukt');return r.json();}).then(places=>{cities=places;queueCityDraw();}).catch(()=>{detailsStarted=false;});
  detailsReady=Promise.allSettled([mapDetails,cityDetails]);
}
let renderController;
async function requestFrame(index,force=false,context={meta,timeline:frames,fullTimeline:current?.fullTimeline}){
  clearTimeout(sliderTimer);
  if(!context.timeline.length)return;
  const fullTimeline=context.fullTimeline||context.timeline;
  const variable=mode==='temperature'?tempVariable(modelFor(context.meta)):null;
  const available=temperatureTimeline(fullTimeline,variable);
  if(!available.length){status('Voor dit temperatuurniveau zijn geen tijdstippen beschikbaar.',true);return;}
  if(available!==context.timeline){
    const time=context.timeline[Math.min(context.timeline.length-1,Math.max(0,index))].time;
    index=nearestIndex(available,time);
  }
  context={...context,timeline:available,fullTimeline};
  const target=Math.min(context.timeline.length-1,Math.max(0,index));
  if(!force&&rendering&&wanted===target&&requestedContext?.timeline===context.timeline)return;
  requestedContext=context;
  cancelPreparation(target);
  if(current?.url!==context.timeline[target].url)cancelModePreparation();
  wanted=target;revision++;
  renderController?.abort();
  syncTimeChoices({...context.timeline[wanted],index:wanted},true);
  if(rendering||refreshing)return;
  if(!force&&current?.url===context.timeline[wanted].url&&current.mode===mode&&current.level===tempLevel){syncUI();$('status').hidden=true;$('app').dataset.frameStatus='ready';prepareAdjacentFrames();return;}
  rendering=true;
  let success=false;
  try {
    let targetRevision;
    do {targetRevision=revision;renderController=new AbortController();success=await renderFrame(wanted,targetRevision,renderController.signal,requestedContext);}while(targetRevision!==revision&&!refreshing);
  } finally {rendering=false;}
  if(success&&!refreshing){
    prepareAdjacentFrames();
  }else if(!refreshing){
    fallbackFromFineResolution(modelFor(requestedContext?.meta));
  }
}
function updateTimeHeading(frame,metadata){
  const label=forecastLabel(frame.time,metadata.reference_time,MODELS[modelFor(metadata)].label);
  $('selected-date').textContent=label.date;
  $('selected-date-mobile').textContent=label.mobileDate;
  $('selected-clock').textContent=`${frame.between?'≈ ':''}${label.displayClock} uur`;
  $('slider-time').setAttribute('aria-label',label.full+(frame.between?' · berekend tussenuur':''));
  $('slider-time').dataset.utc=new Date(frame.time).toISOString();
  $('run-badge').textContent=label.runLabel+(frame.olderRun?' · Aanvullende eerdere run':'');
  $('run-badge').classList.toggle('earlier-run',!!frame.olderRun);
  $('run-badge').title=`Bron bijgewerkt: ${forecastLabel(metadata.last_modified_time).full}`;
  $('forecast-lead').textContent=`${label.leadLabel}${frame.between?' · berekend tussenuur':''}`;
  $('selected-zone').textContent=label.zone;
  document.title=`${label.text} · Weerkaart Europa · Weerlab`;
  return label;
}
function syncUI(){
  if(!current)return;
  const metadata=current.modelMeta,timeline=current.timeline;
  const modelId=modelFor(metadata);selectedModel=modelId;$('model-select').value=modelId;
  $('app').dataset.model=modelId;$('app').dataset.run=metadata.reference_time;
  $('app').dataset.olderRun=String(!!current.olderRun);
  $('app').dataset.interpolated=String(!!current.between);
  $('app').dataset.forecastStart=timeline[0].iso;$('app').dataset.forecastEnd=timeline.at(-1).iso;
  const f=current,label=updateTimeHeading(f,metadata);
  const pageURL=new URL(location.href);pageURL.searchParams.set('time',new Date(f.time).toISOString());pageURL.searchParams.set('model',modelId);history.replaceState(null,'',pageURL);
  $('time-slider').value=(f.time-timeline[0].time)/HOUR;
  $('time-slider').setAttribute('aria-valuetext',label.text+(f.between?' · berekend tussenuur':''));
  $('time-slider').style.setProperty('--progress',`${$('time-slider').value/$('time-slider').max*100}%`);
  if(timelineDayKey!==localDateKey(Date.now()))buildTimeline(timeline);
  syncTimeChoices(f);
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===f.mode)));
  $('play').disabled=!playing&&!nextFrameReady;$('time-slider').disabled=false;$('now').disabled=false;
  $('previous').disabled=f.index===0;$('next').disabled=f.index===timeline.length-1;
  const precipitationMode=f.mode==='weather'||f.mode==='rain',spacing=frameSpacingHours(timeline,f.index);
  $('interval-label').textContent=`${MODELS[modelId].detail} · ${precipitationMode?`${f.hours}u neerslaggem.`:spacing?`${spacing}u tijdstap`:'geldig tijdstip'}`;
  $('model-attribution').textContent=MODELS[modelId].attribution;
  $('model-coverage').textContent=MODELS[modelId].region;
  $('model-resolution').textContent=MODELS[modelId].resolution;
  $('point-model').textContent=MODELS[modelId].label+'-VERWACHTING';
  $('gfs-info').hidden=modelId!=='ncep_gfs013';$('ecmwf-info').hidden=!isDirectIFS(modelId);$('harmonie-info').hidden=!isBenelux(modelId);$('harmonie-europe-info').hidden=!isEuropeanHarmonie(modelId);
  $('icon-d2-info').hidden=modelId!=='icond2';
  $('snow').disabled=!metadata.variables.includes('snowfall_water_equivalent');
  $('isobars').disabled=!hasIsobars(metadata);
  $('isobars-note').textContent=hasIsobars(metadata)?'Luchtdruk op zeeniveau · lijnen om de 4 hPa.':'Isobaren zijn beschikbaar bij ECMWF en GFS.';
  const missingRain=precipitationState(f);
  $('precipitation-notice').textContent=missingRain==='run'?PRECIPITATION_OUTAGE:missingRain?PRECIPITATION_GAPS:'';
  $('precipitation-notice').classList.toggle('outage',missingRain==='run');
  const legend=$('legend');legend.querySelector('.legend-colors').hidden=f.mode==='significant';legend.querySelector('.legend-numbers').hidden=f.mode==='significant';let title,unit,numbers,gradient;
  if(f.mode==='temperature'){const v=tempVariable(modelId),l=temperatureLegend(v);title=v==='temperature_2m'?'Temperatuur':`Temperatuur ${v.slice(12,15)} hPa`;unit='°C';numbers=l.labels;gradient=l.gradient;}
  else if(f.mode==='significant'){title='Significant weer';unit='weertype';numbers=['Helder','Wolken','Mist','Regen','Sneeuw'];gradient='linear-gradient(to right,'+SIGNIFICANT_WEATHER.map(s=>`rgb(${s.color.slice(0,3)})`).join(',')+')';}
  else if(f.mode.endsWith('_total')){const l=totalLegend(f.mode==='snow_total');title=modeNames[f.mode];unit=f.mode==='snow_total'?'mm smeltwater':'mm';numbers=l.labels;gradient=l.gradient;}
  else if(f.mode==='wind'){title='Wind';unit='Bft';numbers=windLegend.labels;gradient=windLegend.gradient;}
  else{const rainLegend=precipitationLegend();title='Neerslag';unit='mm/u';numbers=rainLegend.labels;gradient=rainLegend.gradient;}
  $('layer-title').textContent=f.mode==='weather'?'Weerradar':title;
  $('significant-key').hidden=f.mode!=='significant';
  const hasThunder=thunderVariables(metadata).length>0;thunderKey.hidden=!['weather','significant'].includes(f.mode)||f.mode==='significant'&&hasThunder;thunderKey.textContent=hasThunder?'● Onweer · modelindicatie':'Onweer: brongegevens ontbreken bij dit model';const missingThunder=f.samples[f.mode==='significant'?'significant_weather':'thunderstorm']?.packed.unavailable;if(missingThunder?.length){thunderKey.hidden=false;thunderKey.textContent='Onweerindicatie tijdelijk onvolledig';thunderKey.title='Niet beschikbaar: '+missingThunder.join(', ');}else thunderKey.removeAttribute('title');thunderKey.style.display=thunderKey.hidden?'none':'block';
  $('wind-key').hidden=!['wind','significant'].includes(f.mode);
  syncTempLevels(f,modelId);
  $('temperature-select').classList.toggle('selected',f.mode==='temperature');$('precipitation-select').classList.toggle('selected',['rain','rain_total','snow_total'].includes(f.mode));
  $('precipitation-select').value=f.mode==='snow_total'?'snow_total':f.mode==='rain_total'?'rain_total':f.mode==='rain'?'rain':'';
  const snowOption=$('precipitation-select').querySelector('[value="snow_total"]');snowOption.disabled=!metadata.variables.includes('snowfall_water_equivalent');snowOption.textContent=snowOption.disabled?'Sneeuw totaal · niet beschikbaar':'Sneeuw totaal';
  const total=f.samples[f.mode==='snow_total'?'snowfall_total':'precipitation_total']?.data;
  $('accumulation-note').hidden=!f.mode.endsWith('_total');
  $('accumulation-note').textContent=total?`Totaal van ${forecastLabel(total.start).text} tot ${forecastLabel(total.end).full}.${f.mode==='snow_total'?' Sneeuw uitgedrukt als smeltwater, geen sneeuwdekhoogte.':''}`:'';
  if(total)$('interval-label').textContent=`${MODELS[modelId].detail} · totaal ${(total.end-total.start)/HOUR} uur`;

  $('wind-key').textContent='Windkracht in Bft · pijl: richting waarin de wind waait'+(f.mode==='significant'?'':metadata.variables.includes('wind_gusts_10m')?' · stoten in km/u':' · windstoten niet beschikbaar');
  legend.querySelector('span').firstChild.textContent=title+' ';legend.querySelector('small').textContent=unit;legend.setAttribute('aria-label',`Legenda ${title.toLowerCase()} in ${unit}`);
  legend.querySelector('.legend-colors').style.background=gradient;
  legend.querySelectorAll('.legend-numbers span').forEach((el,i)=>el.textContent=numbers[i]);
  $('fog-legend').hidden=!f.ids.some(id=>id.endsWith('-visibility'));
  $('cloud-legend').hidden=!f.ids.some(id=>id.endsWith('-cloud_cover'));
  syncCloudButtons();
  const hasBase=!!f.samples.cloud_cover?.cloudBase;
  $('cloud-legend-fog').classList.toggle('cloud-off',!f.ids.some(id=>id.endsWith('-visibility'))&&!(hasBase&&$('cloud-low').checked));
  const display=cloudDisplay(),baseView=display==='base';
  $('cloud-height-labels-control').hidden=!baseView;
  $('cloud-legend').hidden||=baseView;
  legend.hidden=baseView&&f.mode==='weather'&&$('clouds').checked;
  if(legend.hidden){thunderKey.hidden=true;thunderKey.style.display='none';$('layer-title').textContent='Wolkenbasis';}
  $('cloud-display').querySelector('[value=base]').disabled=!hasBase;
  $('cloud-display-note').textContent=baseView?(hasBase?'Onderkant van de bewolking in meters boven de grond. Klik op de kaart voor de hoogte.':'Wolkenbasis is niet beschikbaar bij dit model. Kies een HARMONIE Benelux-model of een andere bewolkingsweergave.'):(display==='layers'?'Vierluik: blauw = hoog, geel/oranje = midden, rood = laag.':'Wit/grijs: ijle hoge sluier, lichtgrijs midden en compacter laag dek.')+' Isoleer een laag met de knoppen hieronder. Klik op de kaart voor het verticale profiel.'+(hasBase?'':' Wolkenbasis ontbreekt bij dit model.');
  $('cloud-base-legend').hidden=!(baseView&&f.mode==='weather'&&$('clouds').checked&&hasBase);
  $('cloud-base-legend').textContent='Wolkenbasis · m boven grond';
  if(!$('cloud-base-legend').hidden)BASE_LEVELS.forEach((v,i)=>{const s=document.createElement('span');s.style.cssText=`display:inline-block;padding:4px;background:rgb(${BASE_COLORS[i]});color:#111`;s.textContent=`${v}+`; $('cloud-base-legend').append(s);});
  if(!$('cloud-base-legend').hidden){const s=document.createElement('span');s.style.cssText='display:inline-block;padding:4px;background:#ecf4f7;color:#111';s.textContent='Wolkenvrij';$('cloud-base-legend').append(s);}
  for(const type of ['high','mid','low']){const swatch=document.querySelector(`[data-cloud-swatch="${type}"]`),natural=display==='natural',style=CLOUD_STYLES[type];swatch.style.setProperty('--cloud-color',natural?`rgba(${style.rgb},${style.sample})`:`rgb(${LAYER_COLORS[type]})`);swatch.parentElement.title=natural?CLOUD_STYLES[type].label+' aan/uit':CLOUD_STYLES[type].label+' aan/uit · vierluikkleur';swatch.parentElement.querySelector('small').textContent=natural?({high:'IJle witte sluier',mid:'Lichtgrijs wolkendek',low:'Dicht lichtgrijs'})[type]:({high:'Blauw',mid:'Geel / oranje',low:'Rood'})[type];}
  $('cloud-legend-fog').hidden=display!=='natural';
  $('texture').checked=cloudTexture(f);
  $('texture').disabled=display!=='natural';
  const hasOptics=!!f.samples.cloud_cover?.cloudLiquidWater;
  const opticsActive=opticalCloudActive(f);
  $('cloud-optics').disabled=!hasOptics||display!=='natural'||cloudVisibility()!==7;
  $('cloud-optics-key').hidden=!opticsActive||$('cloud-legend').hidden;
  $('cloud-optics-note').textContent=!hasOptics?'Wolkenwater en wolkenijs zijn voor dit kaartbeeld niet geladen.':$('cloud-optics').disabled?'De kolomvelden gelden voor alle lagen samen. Kies Wit / grijs en zet alle lagen aan.':'Vloeibaar wolkenwater en wolkenijs uit dezelfde IFS-tijdstap sturen de helderheid.';
  $('app').dataset.cloudOptics=String(opticsActive);
  $('very-low-key').hidden=$('cloud-legend').hidden||display!=='natural';
  $('very-low-key').textContent=hasBase?'Mistkleur: ook zeer lage bewolking · wolkenbasis <150 m.':'Zeer lage bewolking: geen afzonderlijke wolkenbasis in deze bron.';
  $('very-low-key').title=$('very-low-key').textContent;
  $('fog-unavailable').hidden=!(f.mode==='weather'&&$('clouds').checked&&$('fog').checked&&!f.modelMeta.variables.includes('visibility'));
  const snowLegend=$('snow-legend');
  snowLegend.hidden=!f.ids.some(id=>id.endsWith('snowfall_water_equivalent'));
  if(!snowLegend.hidden){
    const snow=precipitationLegend('snowfall_water_equivalent');
    snowLegend.querySelector('.legend-colors').style.background=snow.gradient;
    snowLegend.querySelectorAll('.legend-numbers span').forEach((el,i)=>el.textContent=snow.labels[i]);
  }
}
function cancelPreparation(preserveIndex){
  adjacentFrames.cancel(preserveIndex);warmQueue.clear();clearTimeout(playTimer);nextFrameReady=false;
  $('play').disabled=!playing;$('app').dataset.nextFrameReady='false';
  $('play').title=playing?'Animatie pauzeren':'Volgende beeld wordt voorbereid…';
}
function prepareAdjacentFrames(){
  if(!current||rendering||refreshing||document.hidden)return;
  if(current.mode.endsWith('_total')){nextFrameReady=true;$('play').disabled=false;if(playing)scheduleNext();return;}
  cancelPreparation();const frame=current,texture=cloudTexture(frame),cloudVisible=cloudVisibility(),useCloudOptics=cloudOptics();
  const connection=navigator.connection;
  const limited=connection?.saveData||['slow-2g','2g','3g'].includes(connection?.effectiveType)||matchMedia('(max-width:700px), (pointer:coarse)').matches;
  adjacentFrames.start(frame.index,frame.timeline.length,async(index,signal)=>{
    // The selected map is already ready. Optional city/border downloads must
    // not delay weather preparation for the next requested hour.
    signal.throwIfAborted();
    const next=frame.timeline[index],vars=variablesForMode(next.modelMeta,next);
    const sampleVars=sampleVariables(vars,next.modelMeta);
    const fields=await Promise.all(sampleVars.map(v=>readField(fieldFile(next,v),v,signal)));
    signal.throwIfAborted();
    await map.prepareFields(fields.filter(f=>vars.includes(f.variable)).map(f=>({...f,texture,cloudVisible,cloudDisplay:cloudDisplay(),cloudOptics:useCloudOptics})),signal);
  },{previous:!limited,delayMs:limited?1200:150,ready:()=>{
    if(current!==frame)return;
    nextFrameReady=true;$('app').dataset.nextFrameReady='true';$('play').disabled=false;$('play').title='Afspelen / pauzeren';
    if(playing)scheduleNext();
  },error:()=>{
    if(current!==frame)return;
    stopPlayback();$('play').title='Volgende beeld nog niet beschikbaar; kies Volgende tijdstap om opnieuw te laden';
  }});
  warmNearbyFrames(frame,limited);
}
// Field variables whose packets a later hour of this view will request.
function warmVariables(frame){
  const metadata=frame.modelMeta,out=new Set();
  for(const v of sampleVariables(variablesForMode(metadata,frame),metadata)){
    if(isAccumulation(v))continue;
    if(v==='significant_weather'||v==='thunderstorm'){
      for(const s of v==='thunderstorm'?thunderVariables(metadata):significantVariables(metadata))out.add(s);
      if(thunderVariables(metadata).length)out.add('temperature_500hPa');
      continue;
    }
    out.add(v);
  }
  return [...out].filter(v=>fieldFile(frame,v));
}
function warmNearbyFrames(frame,limited){
  const connection=navigator.connection;
  if(document.hidden||connection?.saveData||['slow-2g','2g'].includes(connection?.effectiveType))return;
  const timeline=frame.timeline,b=map.getBounds();
  // Exactly the crop readField() requests for this view, so the cache key matches.
  const bounds=fieldWindow([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],map.getZoom(),1280,1).bounds;
  const extra=limited?[]:dayGroups.map(day=>chooseDayEntry(day,frame.time)).filter(e=>e&&timeline[e.index]?.time===e.time).map(e=>e.index);
  const order=warmOrder(frame.index,timeline.length,limited?{ahead:8,behind:2}:{ahead:36,behind:12,extra});
  const jobs=[],queued=new Set();
  for(const index of order){
    const next=timeline[index];let vars;
    try{vars=warmVariables(next);}catch{continue;}
    for(const v of vars){
      const sources=next.between?(usesIFSPeriod(v)?[periodSource(next,v)]:[next.between.before,next.between.after]):[next];
      for(const source of sources){
        const file=fieldFile(source,v),packet=packetVariable(file,v),key=file+'|'+packet;
        if(queued.has(key))continue;
        queued.add(key);
        jobs.push(()=>current?.timeline===timeline?fieldPackets.warm(file,packet,bounds):undefined);
      }
    }
  }
  warmQueue.schedule(jobs,{delayMs:limited?1500:300});
  $('app').dataset.warmQueued=String(jobs.length);
}
function stopPlayback(){playing=false;clearTimeout(playTimer);icon($('play'),'play');$('play').setAttribute('aria-label','Animatie afspelen');$('play').disabled=!nextFrameReady;}
function scheduleNext(){clearTimeout(playTimer);playTimer=setTimeout(()=>{if(playing)requestFrame((wanted+1)%frames.length);},Number($('speed').value));}
$('play').addEventListener('click',()=>{
  if(playing){stopPlayback();return;}playing=true;icon($('play'),'pause');$('play').setAttribute('aria-label','Animatie pauzeren');if(!rendering)requestFrame((wanted+1)%frames.length);
});
$('now').addEventListener('click',()=>{stopPlayback();const index=nowFrameIndex(frames);if(index>=0)requestFrame(index);});
$('previous').addEventListener('click',()=>{stopPlayback();requestFrame(wanted-1);});
$('next').addEventListener('click',()=>{stopPlayback();requestFrame(wanted+1);});
let sliderTimer;
$('time-slider').addEventListener('input',()=>{stopPlayback();clearTimeout(sliderTimer);const target=nearestIndex(frames,frames[0].time+Number($('time-slider').value)*HOUR);$('time-slider').setAttribute('aria-valuetext',`Laden: ${forecastLabel(frames[target].time).text}`);if(retainedViews.has(viewKey(frames[target],mode)))requestFrame(target);else sliderTimer=setTimeout(()=>requestFrame(target),65);});
let isobarsBeforeSignificant=false;
function setMode(nextMode){
  if(mode===nextMode)return;
  if(mode==='significant')$('isobars').checked=isobarsBeforeSignificant;
  if(nextMode==='significant'){
    isobarsBeforeSignificant=$('isobars').checked;
    $('isobars').checked=true;
  }
  mode=nextMode;
}
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{
  stopPlayback();if(mode===b.dataset.mode)return;setMode(b.dataset.mode);
  document.querySelectorAll('[data-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mode===mode)));
  requestFrame(wanted,true);
}));
function syncTempLevels(frame,modelId){
 const upper=MODEL_CONFIG[modelId]?.upperAir,select=$('temperature-select');
 for(const option of select.options)option.disabled=!!option.value&&option.value!=='2m'&&!upper;
 select.value=frame.mode==='temperature'?(upper?tempLevel:'2m'):'';
 const u=new URL(location.href);if(frame.mode==='temperature'&&tempLevel!=='2m')u.searchParams.set('level',tempLevel);else u.searchParams.delete('level');history.replaceState(null,'',u);
}
$('temperature-select').addEventListener('change',()=>{
 const value=$('temperature-select').value;if(!value)return;stopPlayback();setMode('temperature');tempLevel=value;requestFrame(wanted,true);
});
$('precipitation-select').addEventListener('change',()=>{
 const value=$('precipitation-select').value;if(!value)return;stopPlayback();setMode(value);requestFrame(wanted,true);
});

document.querySelectorAll('[data-cloud-preset]').forEach(button=>button.addEventListener('click',()=>{
  const mask=Number(button.dataset.cloudPreset);
  for(const [type,bit] of [['high',4],['mid',2],['low',1]])$(`cloud-${type}`).checked=!!(mask&bit);
  $('clouds').checked=true;
  if(cloudDisplay()==='base')$('cloud-display').value='layers';
  syncCloudButtons();requestFrame(wanted,true);
}));
$('texture').addEventListener('change',()=>{texturePreference=$('texture').checked;requestFrame(wanted,true);});
['cloud-display','clouds','snow','cloud-optics','fog','cloud-high','cloud-mid','cloud-low'].forEach(id=>$(id).addEventListener('change',()=>{syncCloudButtons();requestFrame(wanted,true);}));
$('isobars').addEventListener('change',()=>{stopPlayback();queueCityDraw();requestFrame(wanted,true);});
$('cloud-height-labels').addEventListener('change',queueCityDraw);
$('map-legend-panel').addEventListener('toggle',queueCityDraw);
const exportMenu=document.querySelector('.export-tools');
exportMenu.addEventListener('toggle',queueCityDraw);
$('city-labels').addEventListener('change',()=>{queueCityDraw();if(current)updateViewportSamples();});
$('borders').addEventListener('change',()=>map.setLayoutProperty('borders','visibility',$('borders').checked?'visible':'none'));
$('opacity').addEventListener('input',()=>current?.ids.forEach(id=>map.setPaintProperty(id,'raster-opacity',Number($('opacity').value)/100)));
$('speed').addEventListener('change',()=>{if(playing&&!rendering&&nextFrameReady)scheduleNext();});
$('zoom-in').addEventListener('click',()=>{manualView();map.zoomIn();});$('zoom-out').addEventListener('click',()=>{manualView();map.zoomOut();});
for(const [id,label] of MAP_REGIONS){const option=document.createElement('option');option.value=id;option.textContent=label;$('region-select').append(option);}
function selectRegion(id){
 const region=MAP_REGIONS.find(r=>r[0]===id);if(!region)return;
 manualView();map.fitBounds(region[2],{padding:viewPadding(),zoomSnap:.1,duration:600});$('region-select').value=id;
}
$('region-select').addEventListener('change',()=>selectRegion($('region-select').value));
$('europe').addEventListener('click',()=>selectRegion('europe'));
$('home').addEventListener('click',()=>fitModelView());
$('fullscreen').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('app').requestFullscreen();}catch{status('Volledig scherm is niet beschikbaar in deze browser.',true);}});
let pngURL=null;
$('png-close').addEventListener('click',()=>$('png-dialog').close());
$('png-dialog').addEventListener('close',()=>{if(pngURL)URL.revokeObjectURL(pngURL);pngURL=null;$('png-preview').removeAttribute('src');prepareAdjacentFrames();});
$('export-png').addEventListener('click',()=>exportPNG());
const areaSelection=installAreaSelection({app:$('app'),overlay:$('area-overlay'),box:$('area-box'),hint:$('area-hint'),save:$('area-save'),cancel:$('area-cancel'),onSave:rect=>exportPNG(rect),onClose:()=>{$('select-area').focus();prepareAdjacentFrames();}});
$('select-area').addEventListener('click',()=>{
  if(!current||rendering||refreshing){status('Wacht tot de kaart geladen is om een gebied te selecteren.');return;}
  stopPlayback();cancelPreparation();areaSelection.open();
});
map.on('movestart',()=>{if(!$('area-overlay').hidden)areaSelection.close();});
async function exportPNG(crop=null){
  stopPlayback();cancelPreparation();
  $('png-preview').hidden=true;$('png-save').hidden=true;$('png-status').textContent='De kaart wordt samengesteld…';$('png-dialog').showModal();$('export-png').disabled=true;
  try{
    if(!current||rendering||refreshing||movingOverlay.moving||$('app').dataset.frameStatus!=='ready')throw Error('Wacht tot de gekozen kaart geladen is en klik daarna opnieuw op PNG.');
    const frame=current,rev=revision,center=map.getCenter(),view=[center.lng,center.lat,map.getZoom()].join();
    await document.fonts.ready;
    const nextCenter=map.getCenter();
    if(current!==frame||revision!==rev||[nextCenter.lng,nextCenter.lat,map.getZoom()].join()!==view)throw Error('De kaart is gewijzigd. Klik opnieuw op PNG voor de nieuwe uitsnede.');
    if(frame.ids.some(id=>!map.isSourceLoaded(id)||frameErrors.has(id)))throw Error('De kaarttegels worden nog geladen. Probeer het zo opnieuw.');
    const exportPlaces=document.createElement('canvas');
    paintCities({canvas:exportPlaces,exporting:true});
    const modelId=modelFor(frame.modelMeta),label=forecastLabel(frame.time,frame.modelMeta.reference_time,MODELS[modelId].label);
    const canvas=composePNG(captureMap($('map'),exportPlaces,crop),{
      title:`${MODELS[modelId].label} · ${frame.mode==='temperature'?'Temperatuur '+(frame.level==='2m'?'2 m':frame.level+' hPa'):modeNames[frame.mode]}${$('isobars').checked&&hasIsobars(frame.modelMeta)?' · Isobaren (4 hPa)':''}`,
      time:frame.mode.endsWith('_total')?$('accumulation-note').textContent:label.full,run:label.runLabel,lead:label.leadLabel+(frame.between?' · berekend tussenuur':''),source:MODELS[modelId].attribution,opacity:$('opacity').value,
      legends:exportLegends({mode:frame.mode,variables:variablesForMode(frame.modelMeta,frame),cloudVisible:cloudVisibility(),cloudDisplay:cloudDisplay(),hasBase:!!frame.samples.cloud_cover?.cloudBase,cloudOptics:opticalCloudActive(frame),missingRain:precipitationState(frame)}),
    });
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('PNG maken is niet gelukt.')),'image/png'));
    if(!$('png-dialog').open)return;
    if(pngURL)URL.revokeObjectURL(pngURL);pngURL=URL.createObjectURL(blob);
    $('png-preview').src=pngURL;$('png-preview').hidden=false;$('png-save').href=pngURL;$('png-save').download=pngFilename(modelId,frame.iso,frame.mode);$('png-save').hidden=false;
    $('png-status').textContent=`${canvas.width} × ${canvas.height} pixels · ${crop?'geselecteerd gebied':'huidige uitsnede'} · Ed Aldus · Weerlab`;
  }catch(error){$('png-status').textContent=error.name==='SecurityError'?'De achtergrondbron blokkeert PNG-export. Vernieuw de pagina en probeer opnieuw.':error.message;}
  finally{$('export-png').disabled=false;}
}
$('settings-toggle').addEventListener('click',()=>{const open=$('settings').hidden;if(open)closePoint();if(open&&innerHeight<650)setMenuCollapsed(true);$('settings').hidden=!open;$('settings-toggle').setAttribute('aria-expanded',String(open));queueCityDraw();});
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>{$(b.dataset.close).hidden=true;$('settings-toggle').setAttribute('aria-expanded','false');queueCityDraw();}));
$('info-toggle').addEventListener('click',()=>$('info').showModal());$('info-close').addEventListener('click',()=>$('info').close());
$('info').addEventListener('click',e=>{if(e.target===$('info')){const r=$('info').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('info').close();}});
$('retry').addEventListener('click',()=>retryLoad());
// Capture before Leaflet consumes arrow keys for panning. Time navigation
// also works after a map click, while native editors and dialogs keep their keys.
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented)return;
  if(!$('area-overlay').hidden||document.querySelector('dialog[open]'))return;
  if(isTimeNavigationKey(e)&&frames.length&&!refreshing){
    e.preventDefault();e.stopPropagation();clearTimeout(sliderTimer);stopPlayback();
    requestFrame(e.key==='Home'?0:e.key==='End'?frames.length-1:wanted+(e.key==='ArrowRight'?1:-1));
    return;
  }
  if(e.defaultPrevented)return;
  if(e.key==='Escape'){$('settings').hidden=true;$('settings-toggle').setAttribute('aria-expanded','false');$('search-form').hidden=true;closePoint();}
  if(e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,select,textarea,dialog,#map,[contenteditable=true]'))return;
  if(e.code==='Space'&&!e.target.closest('button,summary')){e.preventDefault();$('play').click();}
},{capture:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(sliderTimer);stopPlayback();cancelPreparation();cancelModePreparation();}else prepareAdjacentFrames();});

function sample(sampleData,lat,lon){
  if(!sampleData?.data?.values)return NaN;
  return sampleData.grid.getInterpolatedValue(sampleData.data.values,lat,lon,'monotone');
}
let drawnCities=[];
function queueCityDraw(){if(!cityDrawQueued){cityDrawQueued=true;requestAnimationFrame(()=>{cityDrawQueued=false;drawCities();});}}
function sun(ctx,x,y,size){ctx.strokeStyle='#ffee38';ctx.fillStyle='#ffee38';ctx.lineWidth=1;for(let i=0;i<8;i++){const a=i*Math.PI/4;ctx.beginPath();ctx.moveTo(x+Math.cos(a)*size*1.25,y+Math.sin(a)*size*1.25);ctx.lineTo(x+Math.cos(a)*size*1.7,y+Math.sin(a)*size*1.7);ctx.stroke();}ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fill();}
function daylight(lat,lon,time){const d=new Date(time),day=(time-Date.UTC(d.getUTCFullYear(),0,0))/86400000,decl=23.44*Math.PI/180*Math.sin(2*Math.PI*(284+day)/365.25),h=(d.getUTCHours()+d.getUTCMinutes()/60+lon/15-12)*Math.PI/12,phi=lat*Math.PI/180;return Math.sin(phi)*Math.sin(decl)+Math.cos(phi)*Math.cos(decl)*Math.cos(h)>0;}
function skyIcon(ctx,x,y,city){if(daylight(city.lat,city.lon,current.time)){sun(ctx,x,y,4.3);return;}ctx.fillStyle='#ffee38';ctx.beginPath();ctx.arc(x,y,6,-Math.PI/2,Math.PI/2);ctx.quadraticCurveTo(x+3,y,x,y-6);ctx.fill();}
function drawCities(){
  if(movingOverlay.moving)return;
  const started=performance.now();
  paintCities();
  if(params.get('profile')==='1'){
    const d=$('places').dataset;d.drawCount=String(Number(d.drawCount||0)+1);d.drawMs=String(Math.round(performance.now()-started));
  }
}
function mapControlBounds(){
  const mapRect=$('map').getBoundingClientRect();
  return [...document.querySelectorAll('.bottom-area,.layer-toolbar,.map-actions,.export-tools[open] .export-options,.zoom-controls,.top-left,.brand,#map-legend-panel,#settings,#point')]
    .filter(el=>el.getClientRects().length).map(el=>{
      const r=el.getBoundingClientRect();
      return [r.left-mapRect.left,r.top-mapRect.top,r.right-mapRect.left,r.bottom-mapRect.top];
    });
}
const overlaps=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
function paintCities({canvas=$('places'),exporting=false}={}){
  const ctx=canvas.getContext('2d'),width=map.getCanvas().clientWidth,height=map.getCanvas().clientHeight,dpr=exporting?2:Math.min(2,devicePixelRatio||1);
  if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);if(!exporting)drawnCities=[];
  if(current?.mode==='temperature'){
    const variable=UPPER_AIR_LEVELS[current.level]||'temperature_2m',field=current.samples[variable];
    if(field)canvas.dataset.isotherms=JSON.stringify(drawIsotherms(ctx,field,p=>map.project(p),width,height));
  }else delete canvas.dataset.isotherms;
  if(current&&$('isobars').checked&&hasIsobars(current.modelMeta)&&current.samples.pressure_msl){
    const audit=drawIsobars(ctx,current.samples.pressure_msl,p=>map.project(p),width,height);
    canvas.dataset.isobars=JSON.stringify({...audit,time:current.iso,run:current.modelMeta.reference_time});
  }else delete canvas.dataset.isobars;
  if(current?.mode==='weather'&&cloudDisplay()==='base'&&$('clouds').checked){
    const exclude=exporting?[]:mapControlBounds();
    canvas.dataset.cloudHeightLabels=String($('cloud-height-labels').checked?drawCloudHeightLabels(ctx,current.samples.cloud_cover,p=>map.unproject(p),width,height,{exclude}):0);
    return;
  }
  delete canvas.dataset.cloudHeightLabels;
  if(!$('city-labels').checked||!current)return;
  const symbolAudit=params.get('profile')==='1'?[]:null;
  const zoom=map.getZoom(),boxes=exporting?[]:mapControlBounds(),font=exporting?Math.max(17,17*width/1920):zoom<5?11:12,valueFont=exporting?font+2:font,windMode=current.mode==='wind',significantWind=current.mode==='significant';
  for(const city of cities){
    if(city.minZoom>zoom)continue;
    const p=map.project([city.lon,city.lat]);
    if(p.x<25||p.x>width-25||p.y<20||p.y>height-25)continue;
    const name=city.name;
    ctx.font=`${city.minZoom<5?650:500} ${font}px system-ui`;
    const w=Math.max(windMode||significantWind?76:52,ctx.measureText(name).width);
    const rect=[p.x-w/2-7,p.y-(significantWind?60:windMode?44:exporting?42:32),p.x+w/2+7,p.y+18];
    if(boxes.some(box=>overlaps(rect,box)))continue;
    boxes.push(rect);
    const temp=sample(current.samples.temperature_2m,city.lat,city.lon),rain=sample(current.samples.precipitation,city.lat,city.lon);
    const cloudField=current.samples.cloud_cover;
    const cloud=cloudIconType(...CLOUD_KEYS.map(key=>cloudField?.[key]?cloudField.grid.getInterpolatedValue(cloudField[key],city.lat,city.lon,'monotone'):NaN));
    ctx.textAlign='center';ctx.lineJoin='round';ctx.lineWidth=exporting?4:2.7;ctx.strokeStyle=exporting?'rgba(15,30,45,.95)':'rgba(18,35,48,.88)';ctx.fillStyle='#f9fbfc';
    ctx.strokeText(name,p.x,p.y+12);ctx.fillText(name,p.x,p.y+12);
    if(!windMode){ctx.fillStyle='#f5f8e9';ctx.fillRect(p.x-1.3,p.y-4,2.6,2.6);}
    const levelVar=current.mode==='temperature'?current.ids.map(id=>id.split('-').slice(1).join('-')).find(v=>v.startsWith('temperature_')):null;
    const totalVariable=current.mode==='rain_total'?'precipitation_total':current.mode==='snow_total'?'snowfall_total':null;
    const displayedValue=totalVariable?sample(current.samples[totalVariable],city.lat,city.lon):current.mode==='wind'?sample(current.samples.wind_u_component_10m,city.lat,city.lon):levelVar?sample(current.samples[levelVar],city.lat,city.lon):current.mode==='temperature'?NaN:temp;
    if(Number.isFinite(displayedValue)){
      const temperature=!windMode&&!totalVariable;
      const value=Math.round(windMode?beaufort(displayedValue):displayedValue);
      const text=temperature?`${value}°`:String(value);
      const y=p.y-(windMode?23:12);
      ctx.font=`700 ${valueFont}px system-ui`;
      ctx.strokeText(text,p.x+8,y);
      ctx.fillStyle=exporting||!temperature?'#f9fbfc':value<=0?'#83cdf5':value>=20?'#ffce86':value>=10?'#f7e36a':'#ace685';
      ctx.fillText(text,p.x+8,y);
    }
    const fog=current.ids.some(id=>id.endsWith('-visibility'))?fogBand(sample(current.samples.visibility,city.lat,city.lon)):null;
    const snowfall=sample(current.samples.snowfall_water_equivalent,city.lat,city.lon);
    const significantField=current.samples.significant_weather;
    const thunder=current.samples.thunderstorm;
    const symbol=thunder?.grid.getNearestNeighborValue(thunder.data.values,city.lat,city.lon)===9?'thunderstorm':totalVariable||(exporting&&current.mode==='temperature')?null:current.mode==='significant'?significantType(significantField?.grid.getNearestNeighborValue(significantField.data.values,city.lat,city.lon)):weatherSymbol({precipitation:rain,snowfall,cloud,fog});
    if(symbolAudit)symbolAudit.push({name,lat:city.lat,lon:city.lon,precipitation:rain,snowfall,cloud,symbol});
    // Weerbeeld: de neerslagkleuren en het wolkendek tonen het weer al; alleen
    // zon/maan, mist en onweer krijgen daar een pictogram bij de plaats.
    const plain=current.mode==='weather';
    if(symbol==='thunderstorm'||!plain&&['rain','snow','mixed'].includes(symbol))drawPrecipitationSymbol(ctx,p.x-13,p.y-17,symbol);
    else if(symbol==='fog'){
      ctx.fillStyle=fog?.color||'#dad096';ctx.strokeStyle='#4b401d';ctx.lineWidth=1.5;ctx.fillRect(p.x-23,p.y-25,20,18);ctx.strokeRect(p.x-23,p.y-25,20,18);
      for(let line=0;line<3;line++){ctx.beginPath();ctx.moveTo(p.x-20+(line%2)*2,p.y-21+line*5);ctx.lineTo(p.x-6,p.y-21+line*5);ctx.stroke();}
    }
    else if(symbol==='overcast'&&!plain){ctx.fillStyle='#e4e8ec';ctx.strokeStyle='#30485b';ctx.lineWidth=1.2;ctx.beginPath();ctx.ellipse(p.x-13,p.y-16,9,5,0,0,Math.PI*2);ctx.fill();ctx.stroke();}
    else if(symbol==='clear')skyIcon(ctx,p.x-13,p.y-16,city);
    else if(symbol==='filtered'||symbol==='cirrus'){skyIcon(ctx,p.x-15,p.y-17,city);ctx.fillStyle='#ebeded';ctx.beginPath();ctx.ellipse(p.x-11,p.y-14,6,3,0,0,Math.PI*2);ctx.fill();}
    if(windMode||significantWind){
      const wind=current.samples.wind_u_component_10m;
      const windSpeed=sample(wind,city.lat,city.lon);
      if(significantWind&&Number.isFinite(windSpeed)&&windSpeed>=0){const text=`${beaufort(windSpeed)} Bft`;ctx.font=`600 ${font}px Arial`;ctx.strokeStyle='rgba(28,42,42,.8)';ctx.lineWidth=2.7;ctx.strokeText(text,p.x+8,p.y-38);ctx.fillStyle='#fff';ctx.fillText(text,p.x+8,p.y-38);}
      if(wind?.data.directions&&Number.isFinite(windSpeed)&&windSpeed>0){const a=wind.grid.getLinearInterpolatedDirection(wind.data.directions,city.lat,city.lon)*Math.PI/180;ctx.save();ctx.translate(p.x-(significantWind?24:16),p.y-(significantWind?42:27));ctx.rotate(a+Math.PI);ctx.beginPath();ctx.moveTo(0,9);ctx.lineTo(0,-9);ctx.lineTo(-4,-4);ctx.moveTo(0,-9);ctx.lineTo(4,-4);ctx.strokeStyle='#243846';ctx.lineWidth=4;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();ctx.restore();}
      const gust=sample(current.samples.wind_gusts_10m,city.lat,city.lon);
      if(windMode&&Number.isFinite(gust)&&gust>=0){const text=`stoten ${Math.round(gust)}`;ctx.font=`600 ${font}px Arial`;ctx.strokeText(text,p.x,p.y-4);ctx.fillStyle='#fff';ctx.fillText(text,p.x,p.y-4);}
    }
    if(!exporting)drawnCities.push({...city,x:p.x,y:p.y});
  }
  if(symbolAudit)canvas.dataset.weatherSymbols=JSON.stringify({model:modelFor(current.modelMeta),run:current.modelMeta.reference_time,time:current.iso,places:symbolAudit});
}

function renderCloudProfile(cloud,point){
  const panel=$('cloud-profile');panel.replaceChildren();panel.hidden=!cloud;
  if(!cloud)return;
  const title=document.createElement('h3');title.textContent='Bewolking per niveau';panel.append(title);
  for(const [key,type,name] of [['cloudHigh','high','Hoog'],['cloudMid','mid','Midden'],['cloudLow','low','Laag']]){
    const raw=cloud[key]?cloud.grid.getInterpolatedValue(cloud[key],point.lat,point.lng,'monotone'):NaN;
    const row=document.createElement('div'),label=document.createElement('span'),meter=document.createElement('meter'),value=document.createElement('b');
    row.className='cloud-profile-row';row.dataset.level=type;label.textContent=name;
    meter.min=0;meter.max=100;meter.value=Number.isFinite(raw)?Math.max(0,Math.min(100,raw)):0;
    meter.setAttribute('aria-label',`${name}: ${Number.isFinite(raw)?Math.round(raw)+' procent':'brondata ontbreken'}`);
    meter.hidden=!Number.isFinite(raw);value.textContent=Number.isFinite(raw)?Math.round(raw)+'%':'—';
    row.append(label,meter,value);panel.append(row);
  }
  if(cloud.cloudLiquidWater){
    const amounts=CLOUD_CONDENSATE_KEYS.map(key=>cloud.grid.getInterpolatedValue(cloud[key],point.lat,point.lng,'monotone'));
    if(amounts.every(Number.isFinite)){
      const detail=document.createElement('p');
      const grams=amount=>Math.round(amount*1000).toLocaleString('nl-NL');
      detail.textContent=`Kolom boven deze plaats · vloeibaar wolkenwater ${grams(amounts[0])} g/m² · wolkenijs ${grams(amounts[1])} g/m².`;
      panel.append(detail);
    }
  }
  const note=document.createElement('p');note.textContent='Bedekking per laag; lagen kunnen overlappen en tellen niet op. Alle lagen blijven hier zichtbaar, ook als ze op de kaart uitstaan.';panel.append(note);
}

let pointMarker,pointController;
function showPoint(point){pointController?.abort();$('settings').hidden=true;$('settings-toggle').setAttribute('aria-expanded','false');if(innerHeight<650)setMenuCollapsed(true);selectedPoint=point;if(pointMarker)pointMarker.remove();pointMarker=new mapEngine.Marker({color:'#2ec4e8',scale:.7}).setLngLat([point.lng,point.lat]).addTo(map);$('point').hidden=false;$('search-form').hidden=true;updatePoint();queueCityDraw();}
function closePoint(){pointController?.abort();selectedPoint=null;$('point').hidden=true;pointMarker?.remove();pointMarker=null;queueCityDraw();}
$('point-close').addEventListener('click',closePoint);
function updatePoint(fetchMissing=true){
  if(!selectedPoint||!current)return;
  const p=selectedPoint;$('point-title').textContent=p.name;$('point-time').textContent=forecastLabel(current.time).full;
  const values=$('point-values');values.replaceChildren();
  const entries=[['temperature_2m','Temperatuur','°C',1],['precipitation',current.modelMeta.instantRain?'Neerslag · intensiteit':`Neerslag · ${current.hours}u-gemiddelde`,'mm/u',2],['cloud_cover',isRegional(modelFor(current.modelMeta))?'Bewolking · maximum lagen':'Bewolking totaal','%',0],['wind_u_component_10m','Wind','Bft',0]];
  if(current.mode.endsWith('_total'))entries.unshift([current.mode==='snow_total'?'snowfall_total':'precipitation_total',modeNames[current.mode],current.mode==='snow_total'?'mm smeltwater':'mm',2]);
  if(current.modelMeta.variables.includes('snowfall_water_equivalent'))entries.push(['snowfall_water_equivalent','Sneeuw · smeltwater','mm/u',2]);
  if(current.modelMeta.variables.includes('wind_gusts_10m'))entries.push(['wind_gusts_10m',current.between?`Windstoten · maximum ${current.hours} u`:'Windstoten','km/u',0]);
  if(current.modelMeta.variables.includes('visibility'))entries.push(['visibility','Berekend zicht','m',1]);
  // Pressure-level temperature only for the chosen level, from the same run.
  if(current.mode==='temperature'){const v=tempVariable(modelFor(current.modelMeta));if(v!=='temperature_2m'&&fieldFile(current,v))entries.splice(1,0,[v,`Temperatuur ${v.slice(12,15)} hPa`,'°C',1]);}
  for(const [variable,label,unit,digits] of entries){
    const rawValue=sample(current.samples[variable],p.lat,p.lng),value=variable==='wind_u_component_10m'?beaufort(rawValue):rawValue,el=document.createElement('div'),strong=document.createElement('strong'),small=document.createElement('small');
    strong.textContent=Number.isFinite(value)?`${variable==='precipitation'&&value>0&&value<PRECIPITATION_THRESHOLD?'<'+PRECIPITATION_THRESHOLD.toLocaleString('nl-NL'):value.toLocaleString('nl-NL',{maximumFractionDigits:digits})} ${unit}`:'—';small.textContent=label;
    if(variable==='visibility'){
      const band=fogBand(value);strong.textContent=visibilityText(value);el.classList.add('visibility-value');
      if(band){el.classList.add('fog-value');el.style.setProperty('--fog-color',band.color);el.classList.toggle('fog-hatched',band.hatch);small.textContent=`≋ Mist · ${band.label} · berekend`; }
      el.title=`${p.name} · ${forecastLabel(current.time).full} · berekend zicht: ${visibilityText(value)}${band?' · '+band.label:''}`;
    }
    el.append(strong,small);values.append(el);
    if(variable==='cloud_cover'){
      const cloud=current.samples.cloud_cover;
      if(cloud?.cloudBase){
        const base=cloud.grid.getNearestNeighborValue(cloud.cloudBase,p.lat,p.lng);
        const item=document.createElement('div'),amount=document.createElement('strong'),label=document.createElement('small');
        item.className='cloud-point-value';amount.textContent=!Number.isFinite(base)||base<0?'—':base===9999?'Wolkenvrij':`${Math.round(base)} m`;
        label.textContent=isVeryLowCloud(base)?'Wolkenbasis · zeer laag':'Wolkenbasis';
        item.title='Oorspronkelijke modelhoogte van het dichtstbijzijnde bronpunt; <150 m is de weergavegrens voor zeer lage bewolking.';
        item.append(amount,label);values.append(item);
      }
    }
    if(variable==='wind_u_component_10m'){
      const wind=current.samples[variable],direction=wind?.data.directions?wind.grid.getLinearInterpolatedDirection(wind.data.directions,p.lat,p.lng):NaN;
      const item=document.createElement('div'),heading=document.createElement('strong'),label=document.createElement('small');
      item.className='wind-direction-value';heading.textContent=windDirectionText(direction);label.textContent='Windrichting (uit)';item.append(heading,label);values.append(item);
    }
  }
  renderCloudProfile(current.samples.cloud_cover,p);
  const period=precipitationPeriod(current.modelMeta.reference_time,new Date(current.between?.after.time??current.time).toISOString(),current.hours);
  const rain=sample(current.samples.precipitation,p.lat,p.lng),total=rain*period.hours;
  $('point-note').textContent=`Tijdvak: ${forecastLabel(period.start).text} – ${forecastLabel(period.end).full}. ${Number.isFinite(total)?`Totaal ${total>0&&total<.01?'<0,01':total.toLocaleString('nl-NL',{maximumFractionDigits:2})} mm (regen + sneeuw). `:''}${forecastLabel(current.time,period.run,MODELS[modelFor(current.modelMeta)].label).runLabel}. ${MODELS[modelFor(current.modelMeta)].resolution}`;
  if(current.modelMeta.instantRain){
    const moment=current.between?periodSource(current,'precipitation'):current;
    $('point-note').textContent=`Neerslagintensiteit op het modeltijdstip ${forecastLabel(moment.time).full}, geen gemiddelde over een tijdvak. ${forecastLabel(current.time,period.run,MODELS[modelFor(current.modelMeta)].label).runLabel}. ${MODELS[modelFor(current.modelMeta)].resolution}`;
  }
  if(current.mode.endsWith('_total'))$('point-note').textContent=$('accumulation-note').textContent+' '+MODELS[modelFor(current.modelMeta)].resolution;
  Object.assign($('point').dataset,{precipitationRate:String(rain),precipitationAmount:String(total),periodStart:period.start,periodEnd:period.end,run:period.run});
  if(fetchMissing){
    const frame=current,missing=entries.map(e=>e[0]).filter(v=>!frame.samples[v]&&(hasPrecipitation(frame.modelMeta)||!['precipitation','precipitation_total'].includes(v)));
    if(missing.length){pointController?.abort();pointController=new AbortController();const pointSignal=pointController.signal;Promise.allSettled(missing.map(async v=>{const file=fieldFile(frame,v);if(!file)return;const field=await readField(file,v,pointSignal);if(current===frame)frame.samples[v]=field;})).then(()=>{if(current===frame&&selectedPoint===p)updatePoint(false);});}
  }
}

$('search-toggle').addEventListener('click',()=>{$('search-form').hidden=!$('search-form').hidden;if(!$('search-form').hidden)$('search').focus();});
let searchController;
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function searchButtons(results){
  $('search-results').replaceChildren();
  for(const result of results){const b=document.createElement('button');b.type='button';b.textContent=result.name;const small=document.createElement('small');small.textContent=result.detail||'Europa';b.append(small);b.addEventListener('click',()=>{showPoint({lng:result.lon,lat:result.lat,name:result.name});manualView();map.flyTo({center:[result.lon,result.lat],zoom:8,duration:700});});$('search-results').append(b);}
}
$('search').addEventListener('input',()=>{searchController?.abort();const q=normalize($('search').value.trim());searchButtons(q.length<2?[]:cities.filter(c=>normalize(c.name).includes(q)).slice(0,7));});
$('search-form').addEventListener('submit',async e=>{
  e.preventDefault();const q=$('search').value.trim();if(q.length<2)return;
  searchController?.abort();searchController=new AbortController();const controller=searchController;
  const ll=q.match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/);
  if(ll){const lat=Number(ll[1]),lon=Number(ll[2]);if(inEurope(lon,lat)){showPoint({lat,lng:lon,name:`${lat}° N, ${lon}° E`});manualView();map.flyTo({center:[lon,lat],zoom:8});return;}}
  const local=cities.filter(c=>normalize(c.name).includes(normalize(q))).slice(0,7);searchButtons(local);
  try{
    const data=await json(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({name:q,count:'10',language:'nl',format:'json'})}`,controller.signal);
    if(controller!==searchController)return;
    const results=(data.results||[]).filter(r=>inEurope(r.longitude,r.latitude)).map(r=>({name:r.name,lon:r.longitude,lat:r.latitude,detail:[r.admin1,r.country].filter(Boolean).join(' · ')}));
    if(results.length)searchButtons(results);else if(!local.length)$('search-results').textContent='Geen plaats in Europa gevonden.';
  }catch(error){if(error.name!=='AbortError'&&!local.length)$('search-results').textContent='Zoeken is tijdelijk niet beschikbaar. Probeer een andere plaats.';}
});

// A tiny metadata check picks up all four runs, only when visible and idle.
// Unchanged metadata never reloads fields. Never switch runs during playback.
let checkingRun=false;
async function checkForNewRun(){
  if(!current||!$('area-overlay').hidden||document.hidden||playing||rendering||refreshing||checkingRun||Date.now()-checkedAt<10*60*1000)return;
  checkedAt=Date.now();checkingRun=true;const polledModel=selectedModel,polledFrame=current;
  try {
    if(isDirectIFS(selectedModel)){
      const latest=await json(nativeIFSLatest(selectedModel));
      if(selectedModel===polledModel&&current===polledFrame&&!playing&&!rendering&&!refreshing&&(Date.parse(latest.reference_time)>Date.parse(current.modelMeta.reference_time)||latest.reference_time===current.modelMeta.reference_time&&latest.version!==current.modelMeta.version))await start(undefined,polledModel);
      return;
    }
    if(selectedModel!=='ecmwf_ifs'){
      const latest=await json(latestModelURL(selectedModel));
      if(selectedModel===polledModel&&current===polledFrame&&!playing&&!rendering&&!refreshing&&(Date.parse(latest.reference_time)>Date.parse(current.modelMeta.reference_time)||(isRegional(selectedModel)&&latest.reference_time===current.modelMeta.reference_time&&latest.version!==current.modelMeta.version)))await start(undefined,polledModel);
      return;
    }
    const latest=await json(`${DATA_ROOT}/latest.json`);
    if(selectedModel===polledModel&&current===polledFrame&&!playing&&!rendering&&!refreshing&&!document.hidden&&isNewerForecastRun(latest,current.timeline,Date.now()))await start(latest);
  } catch { /* Keep the current forecast when the metadata check fails. */ }
  finally {checkingRun=false;}
}
window.addEventListener('focus',checkForNewRun);
document.addEventListener('visibilitychange',checkForNewRun);
setInterval(checkForNewRun,60*1000);
start(window.weerlabLatest);
