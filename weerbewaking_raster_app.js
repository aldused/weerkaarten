/* Weekraster (web): UI-logica. GEGENEREERD door MeteobewakingWin/scripts/sync_web.py uit src/app.js; data via R2 (weatherpro_raster.json, knmi_warnings.json) en Open-Meteo. */
(function () {
  'use strict';
  const { prefs, savePrefs } = WP;
  document.getElementById('defs').innerHTML = Icons.defs();
  const $ = (s) => document.querySelector(s);

  // ---------- staat ----------
  const DEFAULT_CITIES = [];
  let cities = null, ALL = [], stationCities = [], wpCities = [], customCities = [];
  let stationObservations = new Map(), stationAt = 0;
  let selected = +localStorage.getItem('raster.knmi.selected') || null;
  let searchingRequest;
  const rosterKey='raster.knmi.places.v1';
  const forecasts = {}, errors = {}, loading = new Set(), ensembles = {}, ensLoading = new Set();
  let knmiList = [], knmiFetched = 0, editing = false;
  const models = {}, modelErr = {}, modelLoading = new Set();
  const clean=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
  const norm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
  const coordDistance=(a,b)=>111.2*Math.hypot(a.lat-b.lat,(a.lon-b.lon)*Math.cos(a.lat*Math.PI/180));
  function forecastPlace(c){
    const alias={'rotterdamairport':'rotterdam','twenthe':'enschede','denhelder':'denhelder'};
    const n=norm(c.name), exact=wpCities.find(w=>w.id===c.id||norm(w.name)===(alias[n]||n));
    if(exact)return exact;
    const nearest=wpCities.reduce((best,w)=>!best||coordDistance(c,w)<coordDistance(c,best)?w:best,null);
    return nearest&&coordDistance(c,nearest)<=30?nearest:null;
  }
  const wpPlaceLabel=c=>{
    const f=forecasts[c.id];return f?.wpPlace&&norm(f.wpPlace)!==norm(c.name)?'WeatherPro · '+clean(f.wpPlace):'WeatherPro';
  };
  const src = () => prefs.source || 'weatherpro';
  const wpMix = {};   // cache: herberekende WeatherPro-symbolen per plaats (sleutel: ophaalmoment van de feed)
  const active = (c, s = src()) => {
    if (s !== 'weatherpro') return models[c.id + '|' + s];
    const f = forecasts[c.id]; if (!f || !prefs.wpSunMix) return f;
    if (!wpMix[c.id] || wpMix[c.id].at !== f.fetched) wpMix[c.id] = { at: f.fetched, fc: WP.SymbolLogic.recomputeWP(f, c) };
    return wpMix[c.id].fc;
  };
  async function ensureModel(c, force, s = src(), draw = true) { if (!c || s === 'weatherpro') return; const key = c.id + '|' + s;
    if (!force && models[key] && Date.now() - models[key].fetched < 1800e3) return; if (modelLoading.has(key)) return; modelLoading.add(key);
    try { models[key] = await WP.loadModel(c, s, forecasts[c.id], force); delete modelErr[key]; } catch (e) { modelErr[key] = e.message || String(e); }
    modelLoading.delete(key); if(draw)renderAll();
  }
  const mosDetail=new Map();
  function getMOSDetail(c,force=false){
    const old=mosDetail.get(c.id);
    if(old?.loading||(!force&&old&&Date.now()-old.at<300000))return old;
    const record={at:Date.now(),loading:true,data:old?.data??null};
    mosDetail.set(c.id,record);
    WP.loadMOSDetail(c,force).then(d=>{record.data=d;},()=>{}).finally(()=>{
      record.loading=false;
      if(city()?.id===c.id&&WeerlabAppView.mode==='hours'&&src()==='specialeMOS')renderGrid();
    });
    return record;
  }
  let dayOffset = 0, popFor = null;

  // ---------- web-adapter: data komt uit R2-bestanden (de WeatherPro-feed heeft geen CORS) ----------
  const LOCAL = ['localhost', '127.0.0.1', ''].includes(location.hostname);
  const DATA = LOCAL ? '' : 'https://data.weerlab.nl/';
  let stationRequest=null;
  async function stations(force=false){
    if(!force&&stationCities.length&&Date.now()-stationAt<240000)return stationCities;
    if(stationRequest)return stationRequest;
    stationRequest=(async()=>{
      const res=await fetch(DATA+'actueel.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});
      if(!res.ok)throw Error('KNMI-stations tijdelijk niet bereikbaar.');
      const j=await res.json(), items=[], obs=new Map();
      for(const [name,v] of Object.entries(j.stations||{})){
        const suffix=String(v.wigos||'').match(/-06(\d{3})$/),id=suffix?Number(suffix[1]):NaN;
        if(!Number.isFinite(id)||!Number.isFinite(v.lat)||!Number.isFinite(v.lon)||obs.has(id))continue;
        items.push({id,name,lat:v.lat,lon:v.lon,tz:'Europe/Amsterdam',region:'KNMI-station',country:'Netherlands',station:true});
        const pointTime=v.historie?.at(-1)?.t;
        if(pointTime&&Number.isFinite(Date.parse(pointTime)))obs.set(id,{date:new Date(pointTime),temp:v.ta??null,dew:v.td??null,ww:v.ww??null,cloud:v.n??null,kn:v.ff==null?null:v.ff/0.514444,dir:v.dd??null,gust:v.fx==null?null:v.fx/0.514444,p:v.p0??null,rain:null,symbol:null});
      }
      if(!items.length)throw Error('Geen KNMI-stations ontvangen.');
      stationAt=Date.now();stationObservations=obs;stationCities=items.sort((a,b)=>a.name.localeCompare(b.name,'nl-NL'));return stationCities;
    })().finally(()=>{stationRequest=null;});
    return stationRequest;
  }
  function allPlaces(){ALL=[...stationCities,...wpCities,...customCities];}
  window.api = { fetchText: (u) => fetch(u).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }), trayTooltip() {} };
  let rasterJson = null, rasterAt = 0;
  async function rasterData(force) {
    if (!force && rasterJson && Date.now() - rasterAt < 240e3) return rasterJson;
    const r = await fetch(DATA + 'weatherpro_raster.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('weatherpro_raster.json niet beschikbaar (HTTP ' + r.status + ')');
    rasterJson = await r.json(); rasterAt = Date.now();
    wpCities = rasterJson.cities.map(c => ({ id: c.lid, name: c.name, region: c.region, country: 'Netherlands', lat: c.lat, lon: c.lon, tz: 'Europe/Amsterdam' }));
    allPlaces();
    return rasterJson;
  }
  WP.loadFeed = async (id) => {
    const d=await rasterData(), c=ALL.find(x=>x.id===id), w=c&&forecastPlace(c);
    const raw=w&&d.cities.find(x=>x.lid===w.id);
    if(!raw)throw Error('Geen WeatherPro-plaats binnen 30 km. Kies in Bron een ander model.');
    const f=WP.parseFeed(raw.xml);f.wpPlace=w.name;return f;
  };
  WP.loadKnmi = async () => { const r = await fetch(DATA + 'knmi_warnings.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('KNMI-bestand niet beschikbaar'); const d = await r.json();
    return WP.publicKnmiWarnings(d.warnings).map(w => ({ id: w.id, level: w.level, type: w.type, area: w.area, onset: new Date(w.onset), expires: new Date(w.expires), text: w.text, typeName: (WP.TYPE[w.type] || ['Weer'])[0], icon: (WP.TYPE[w.type] || ['', '⚠️'])[1] }))
      .filter(w => w.expires > new Date()).sort((a, b) => b.level - a.level || a.onset - b.onset); };
  WP.search = async (q,signal) => {
    const key=norm(q);if(!key)return [];
    const local=ALL.filter(c=>norm(c.name).includes(key));
    if(key.length<3||local.some(c=>norm(c.name)===key))return local.slice(0,20);
    const u=new URL('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free');
    u.search=new URLSearchParams({q,fq:'type:woonplaats',fl:'weergavenaam,woonplaatsnaam,centroide_ll',rows:'8'});
    try{
      const r=await fetch(u,{signal});if(!r.ok)return local.slice(0,20);
      const data=await r.json(), parsed=[];
      for(const item of data.response?.docs||[]){
        const m=String(item.centroide_ll||'').match(/^POINT\(([-.0-9]+) ([-.0-9]+)\)$/),name=item.weergavenaam||item.woonplaatsnaam;
        if(!m||typeof name!=='string'||local.some(c=>norm(c.name)===norm(name)))continue;
        const lon=Number(m[1]),lat=Number(m[2]);if(!Number.isFinite(lon)||!Number.isFinite(lat))continue;
        let hash=0;for(const ch of name+'|'+lon+'|'+lat)hash=(Math.imul(31,hash)+ch.charCodeAt(0))|0;
        parsed.push({id:-1-(hash>>>0),name,lat,lon,tz:'Europe/Amsterdam',region:'Woonplaats',country:'Netherlands'});
      }
      return [...local,...parsed].slice(0,20);
    }catch{ return local.slice(0,20); }
  };
  WP.notify = () => {}; WP.notifyKnmi = () => {};   // geen meldingen op een website

  async function init() {
    try { await stations(); } catch (e) { document.getElementById('grid').textContent=e.message; return; }
    await rasterData(true).catch(()=>null);
    const saved=WP.safeJSON(localStorage.getItem(rosterKey),null);
    customCities=Array.isArray(saved?.custom)?saved.custom.filter(c=>Number.isSafeInteger(c?.id)&&c.id<0&&typeof c.name==='string'&&Number.isFinite(c.lat)&&Number.isFinite(c.lon)):[];
    allPlaces();
    cities=Array.isArray(saved?.ids)?saved.ids.map(id=>ALL.find(c=>c.id===id)).filter(Boolean):[...stationCities];
    if(!cities.some(c=>c.id===selected))selected=cities.find(c=>c.name==='Rotterdam Airport')?.id??cities[0]?.id??null;
    bindUI();renderAll();await refreshAll();
    setInterval(() => refreshAll(), 5 * 60e3);
  }
  const city = () => cities?.find(c => c.id === selected);
  const saveCities = () => {
    localStorage.setItem(rosterKey,JSON.stringify({ids:cities.map(c=>c.id),custom:customCities}));
    if(selected!=null)localStorage.setItem('raster.knmi.selected',String(selected));else localStorage.removeItem('raster.knmi.selected');
  };
  function addCity(c){
    if(!cities.some(x=>x.id===c.id)){
      cities.push(c);cities.sort((a,b)=>a.name.localeCompare(b.name,'nl-NL'));
      if(c.id<0&&!customCities.some(x=>x.id===c.id)){customCities.push(c);allPlaces();}
    }
    selected=c.id;dayOffset=0;saveCities();$('#q').value='';searchActive=false;renderAll();
    refresh(c.id);ensureEnsemble(c);ensureModel(c);loadComparison();
  }

  async function refresh(id, force) {
    if (loading.has(id)) return;
    const f = forecasts[id];
    if (!force && f && f.expires && f.expires > Date.now() && Date.now() - f.fetched < 900e3) return;
    loading.add(id);
    try {
      forecasts[id] = await WP.loadFeed(id); delete errors[id];
      const c = cities.find(x => x.id === id); if (c) WP.notify(c, WP.alerts(c, forecasts[id]));
    } catch (e) { errors[id] = e.message || String(e); }
    loading.delete(id); renderAll();
  }
  async function refreshAll(force) { await stations(force).catch(()=>null); if(force)await rasterData(true).catch(()=>null); if(city())await refresh(city().id,force); await refreshKnmi(force); await ensureEnsemble(city(), force); await ensureModel(city(), force); await loadComparison(force); updateTray(); renderAll(); }

  async function ensureEnsemble(c, force) {
    if (!c || prefs.showSpread === false) return;
    const e = ensembles[c.id]; if (!force && e && Date.now() - e.fetched < 3600e3) return;
    if (ensLoading.has(c.id)) return; ensLoading.add(c.id);
    try { ensembles[c.id] = await WP.loadEnsemble(c.lat, c.lon); renderGrid(); } catch (err) { /* ensemble optioneel */ }
    ensLoading.delete(c.id);
  }
  async function refreshKnmi(force) {
    if (prefs.showKnmi === false) { knmiList = []; return; }
    if (!force && Date.now() - knmiFetched < 600e3) return;
    try { knmiList = await WP.loadKnmi(); knmiFetched = Date.now(); for (const c of cities) WP.notifyKnmi(c, WP.knmiFor(c, knmiList)); } catch (err) { /* optioneel */ }
  }

  // ---------- weergave ----------
  function renderAll() { renderLeft(); renderGrid(); renderList(); fitAll(); }
  async function loadComparison(force=false) {
    const c=city();if(!c||WeerlabAppView.mode!=='compare')return;
    if(force&&WeerlabAppView.sources().includes('weatherpro'))await refresh(c.id,true);
    await Promise.all(WeerlabAppView.sources().filter(s=>s!=='weatherpro').map(s=>ensureModel(c,force,s,false)));
    if(city()?.id===c.id&&WeerlabAppView.mode==='compare')renderGrid();
  }

  function starts() {
    const c = city(), n = [5,7,10,14].includes(prefs.days) ? prefs.days : 7, s0 = WP.addDays(WP.todayStart(c.tz), dayOffset, c.tz), out = [s0];
    for (let i = 1; i <= n; i++) out.push(WP.addDays(s0, i, c.tz));
    return out;
  }

  function renderGrid() {
    const c = city(), el = $('#grid'); if (!c) { el.innerHTML = '<div class="empty">Geen plaatsen gekozen. Gebruik <strong>＋ Plaats</strong> om een KNMI-station of plaats toe te voegen.</div>'; return; }
    const fc = active(c), s = src();
    if(WeerlabAppView.mode!=='week'){
      const detail=s==='specialeMOS'&&WeerlabAppView.mode==='hours'?getMOSDetail(c):null;
      WeerlabAppView.render(el,{c,f:fc,source:s,detail,wpSource:wpPlaceLabel(c),forecast:id=>active(c,id),error:id=>id==='weatherpro'?errors[c.id]:modelErr[c.id+'|'+id],draw:renderGrid,load:loadComparison});return;
    }
    if (!fc) { el.innerHTML = `<div class="empty">${s !== 'weatherpro' && modelErr[c.id + '|' + s] ? `${WP.SHORT[s]}: geen gegevens. ${modelErr[c.id + '|' + s]} Kies een andere bron.` : errors[c.id] ? 'Kan gegevens niet ophalen: ' + errors[c.id] : 'Laden…'}</div>`; return; }
    Grid.render(el, { city: c, fc, symbolForecast: s==="specialeMOS"?forecasts[c.id]:null, starts: starts(), alertsList: WP.alerts(c, fc), onDay: (i) => {const d=starts()[i];if(d){WeerlabAppView.forDate(d,c);renderGrid();}}, sourceLabel: s === 'weatherpro' ? wpPlaceLabel(c) : `${WP.SHORT[s]} · t/m ${WP.wdShort(fc.hours[fc.hours.length - 1].date, c.tz)} ${WP.ddmm(fc.hours[fc.hours.length - 1].date, c.tz)}`, ens: prefs.showSpread === false ? null : ensembles[c.id], knmi: WP.knmiFor(c, knmiList) });
  }

  function renderLeft() {
    const c = city(), el = $('#left'); if (!c) {el.innerHTML='';return;}
    const meting=c.station?stationObservations.get(c.id):null;
    const fc = (src()==="specialeMOS"?forecasts[c.id]:active(c)) || forecasts[c.id]; if (!fc && !meting) { el.innerHTML = `<div class="empty">${clean(errors[c.id] || 'Laden…')}</div>`; return; }
    const o = meting || fc?.obs, night = WP.isNight(new Date(), c.lat, c.lon), tz = c.tz;
    const weather = observationWeather(o, Boolean(meting));
    const out = fc?WP.rainOutlook(fc.hours, tz):null, rh = o ? WP.humidity(o.temp, o.dew) : null;
    // kortetermijn: blokken 02-08, 08-14, 14-20
    const base = new Date(Math.floor(Date.now() / 3600e3) * 3600e3);   // blokken van 6 uur vanaf het huidige uur (zoals de originele app)
    const blocks = [0, 1, 2].map(i => new Date(base.getTime() + i * 6 * 3600e3)).map(b0 => {
      const b1 = new Date(b0.getTime() + 6 * 3600e3), inB = (fc?.hours||[]).filter(h => h.start >= b0 && h.start < b1), mid = inB[3] || inB[0], rain = inB.reduce((s, h) => s + (h.rain || 0), 0);
      return `<div>${WP.hh(b0, tz)}:00<br>${mid ? Icons.icon(WP.decode(mid.symbol, mid.ww, mid.cloud), WP.isNight(new Date(+b0 + 3 * 3600e3), c.lat, c.lon), 46) : ''}<div class="t">${WP.fTC(mid?.temp)}</div><small>${rain < 0.1 ? '<0,1mm' : WP.num(WP.rconv(rain)) + WP.ru()}</small></div>`;
    }).join('');
    const kw = WP.knmiFor(c, knmiList), al = fc?WP.alerts(c, fc):[], rs = WP.riseSet(WP.todayStart(tz), c.lat, c.lon), dayToday = fc?.days.find(d => d.date.toISOString().slice(0, 10) === WP.ymd(new Date(), tz));
    el.innerHTML = `
      <div class="cur-top"><div><b>Huidig · ${meting?'KNMI':wpPlaceLabel(c)}</b><br>${o ? WP.ddmm(o.date, tz) + '-' + o.date.getFullYear() + ', ' + WP.hm(o.date, tz) : ''}</div><div>${clean(c.name)}</div></div>
      <div class="cur-ic">${weather.icon ? Icons.icon(weather.icon, night, 120) : ''}</div>
      <div class="cur-t">${WP.fTC(o?.temp)}</div><div>${weather.text}</div>
      ${o ? `<div class="cur-list">
        ${[['💧', 'Neerslag', o.rain==null?'–':WP.num(WP.rconv(o.rain)/Math.max(o.rainH||1,1))+' '+WP.ru()+'/u'], ...(prefs.showFeels !== false ? [['🌡', 'Voelt als', WP.fTC(WP.feelsLike(o.temp, o.dew, o.kn))]] : []), ['🚩', 'Wind', WP.compass(o.dir) + ' ' + (WP.isBft() ? WP.half(WP.bft(o.kn || 0)) + ' Bft' : WP.fW(o.kn))], ['💨', 'Windstoten', WP.fG(o.gust)], ['〰', 'Vochtigheid', rh == null ? '–' : Math.round(rh) + '%'], ['◌', 'Dauwpunt', WP.fTC(o.dew)], ['🧭', 'Luchtdruk', WP.fP(o.p)]].map(([ic, k, v]) => `<div><span class="ic">${ic}</span><span class="k">${k}</span><span class="v">${v}</span></div>`).join('')}</div>` : ''}
      <div class="sunline">${prefs.showSunTimes !== false ? `${Icons.horizon(true)} ${rs.rise ? WP.hm(rs.rise, tz) : '–'} &nbsp; ${Icons.horizon(false)} ${rs.set ? WP.hm(rs.set, tz) : '–'} &nbsp;` : ''} ☀ ${dayToday?.sun != null ? WP.num(dayToday.sun) + 'h' : '–'}</div>
      <div class="outlook">${out?(out.wetNow?'🌧 ':'☂ ')+out.long:''}</div>
      ${fc?'<div>Kortetermijnverwachting</div><div class="short">'+blocks+'</div>':''}
      ${kw.length ? `<div class="alerts"><h4>🛡 KNMI-waarschuwingen</h4>${kw.map(w => `<div class="kbox" style="background:${WP.levelColor(w.level)}"><b>${w.icon} Code ${WP.levelName(w.level)}: ${w.typeName}</b><small>${WP.wdShort(w.onset, tz)} ${WP.hh(w.onset, tz)}:00 – ${WP.wdShort(w.expires, tz)} ${WP.hh(w.expires, tz)}:00 · ${w.area}</small></div>`).join('')}</div>` : ''}
      ${al.length ? `<div class="alerts"><h4>⚠ Lokale modelmeldingen</h4>${al.map(a => `<div class="alert">${WP.alertIcon[a.kind]} ${WP.alertText(a, tz)}</div>`).join('')}</div>` : ''}`;
  }

  function observationWeather(o, isStation) {
    if (!o) return {icon:null,text:''};
    if (isStation) return WP.knmiWeather(o.ww, o.cloud);
    return {
      icon: o.symbol || o.ww != null || o.cloud != null ? WP.decode(o.symbol,o.ww,o.cloud) : null,
      text: o.ww != null || o.cloud != null ? WP.describe(o.ww,o.cloud) : ''
    };
  }
  const fitAll = () => { Icons.fit($('#left')); Icons.fit($('#list')); };
  function renderList() {
    const el = $('#list'); if (searchActive) return;
    el.innerHTML = `<div class="listhead"><span>Plaatsen</span><button id="editBtn">${editing ? 'Klaar' : 'Bewerk'}</button></div>` + cities.map(c => {
      const f = forecasts[c.id], o=c.station?stationObservations.get(c.id):f?.obs, night = WP.isNight(new Date(), c.lat, c.lon), warn = f && WP.alerts(c, f).length, kmax = WP.knmiFor(c, knmiList).sort((a, b) => b.level - a.level)[0];
      const weather = observationWeather(o, c.station);
      return `<div class="city${c.id === selected ? ' sel' : ''}" data-id="${c.id}">${editing ? `<button class="minus" data-del="${c.id}" title="Verwijder ${c.name}">−</button>` : ''}<div class="nm"><b>${clean(c.name)}</b><small>${c.station?'KNMI-station':clean(dutch(c.country))}</small></div>${kmax ? `<span class="kn" style="background:${WP.levelColor(kmax.level)}">${kmax.icon}</span>` : warn ? '<span class="warn" title="Lokale modelmelding, geen KNMI-code">⚠</span>' : ''}${o? `<span class="t">${WP.fTC(o.temp)}</span>${weather.icon ? Icons.icon(weather.icon,night,36) : ''}` : ''}</div>`;
    }).join('');
    el.querySelector('#editBtn').onclick = () => { editing = !editing; renderList(); };
    el.querySelectorAll('.minus').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); removeCity(+b.dataset.del); }));
    el.querySelectorAll('.city').forEach(d => {
      d.addEventListener('click', () => { if (editing) { removeCity(+d.dataset.id); return; } selected = +d.dataset.id; dayOffset = 0; saveCities(); renderAll(); refresh(selected); ensureEnsemble(city()); ensureModel(city()); loadComparison(); });
      d.addEventListener('contextmenu', (e) => { e.preventDefault(); ctxMenu(e.clientX, e.clientY, +d.dataset.id); });
    });
  }
  function removeCity(id) { cities = cities.filter(c => c.id !== id); delete forecasts[id]; if(selected===id)selected=cities[0]?.id??null; saveCities(); renderAll(); if(city()){refresh(city().id);ensureModel(city());loadComparison();} }
  const NL = { Netherlands: 'Nederland', Belgium: 'België', Germany: 'Duitsland', France: 'Frankrijk', 'United Kingdom': 'Verenigd Koninkrijk', Spain: 'Spanje', Italy: 'Italië', Switzerland: 'Zwitserland', Austria: 'Oostenrijk', Luxembourg: 'Luxemburg' };
  const dutch = (s) => NL[s] || s;

  function ctxMenu(x, y, id) {
    const m = $('#ctx'), off = WP.alertOff(id);
    m.innerHTML = `<div data-a="alert">${off ? 'Waarschuwingen aan' : 'Waarschuwingen uit'}</div><div data-a="del">Verwijderen</div>`; m.style.left = x + 'px'; m.style.top = y + 'px'; m.hidden = false;
    m.onclick = (e) => { const a = e.target.dataset.a; m.hidden = true;
      if (a === 'alert') { prefs.alertsOff = off ? prefs.alertsOff.filter(i => i !== id) : [...prefs.alertsOff, id]; savePrefs(); }
      if (a === 'del') { cities = cities.filter(c => c.id !== id); delete forecasts[id]; if (selected === id) selected = cities[0]?.id; saveCities(); }
      renderAll(); };
  }

  // ---------- zoeken ----------
  let searchActive = false, searchTimer;
  function bindSearch() {
    const q = $('#q');
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(searchTimer); const v = q.value.trim(); const first = $('#list .city[data-i]'); if (first) first.click(); else if (v.length >= 2) runSearch(v); } if (e.key === 'Escape') { q.value = ''; searchActive = false; renderList(); } });
    q.addEventListener('input', () => { clearTimeout(searchTimer); const v = q.value.trim(); if (v.length < 2) { searchActive = false; renderList(); return; } searchTimer = setTimeout(() => runSearch(v), 350); });
  }
  async function runSearch(q) {
    if(q.length<2)return;
    searchingRequest?.abort();const req=new AbortController();searchingRequest=req;searchActive=true;
    const el=$('#list');el.textContent='Zoeken…';
    const results=await WP.search(q,req.signal);
    if(req.signal.aborted||$('#q').value.trim()!==q)return;
    if(!results.length){el.textContent='Geen KNMI-station of Nederlandse plaats gevonden.';return;}
    el.innerHTML=results.map((c,i)=>`<button type="button" class="city app-add-result" data-i="${i}"><span class="nm"><b>${clean(c.name)}</b><small>${c.station?'KNMI-station':'Woonplaats'}</small></span><span aria-hidden="true">${cities.some(x=>x.id===c.id)?'✓':'+'}</span></button>`).join('');
    for(const btn of el.querySelectorAll('[data-i]'))btn.onclick=()=>addCity(results[+btn.dataset.i]);
  }

  // ---------- popover per datum ----------
  function showPopover(i, anchor) {
    const c = city(), fc = active(c); if (!fc) return; popFor = { i, perHour: false, anchor };
    drawPop(); const p = $('#pop'), r = anchor.getBoundingClientRect(); p.hidden = false;
    p.style.left = Math.max(8, Math.min(innerWidth - 470, r.left + r.width / 2 - 230)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  }
  function drawPop() {
    const c = city(), fc = active(c), tz = c.tz, day0 = starts()[popFor.i], step = popFor.perHour ? 3600e3 : 3 * 3600e3, origin = popFor.perHour ? +day0 : +day0 - 3600e3, rows = [];
    for (let k = 0; k < 86400e3 / step; k++) {
      const b0 = new Date(origin + k * step), b1 = new Date(+b0 + step), hs = fc.hours.filter(h => h.start >= b0 && h.start < b1);
      const mid = hs.length > 1 ? hs[Math.floor(hs.length / 2)] : hs[0], rain = hs.reduce((s, h) => s + (h.rain || 0), 0);
      const sym = rain >= 0.1 ? hs.reduce((a, b) => (b.rain || 0) > (a.rain || 0) ? b : a, hs[0]) : mid;
      const prob = Math.max(0, ...hs.map(h => h.prob ?? 0)), sun = hs.reduce((s, h) => s + (h.sun || 0), 0), kn = Math.max(0, ...hs.map(h => h.kn ?? 0)), gu = Math.max(0, ...hs.map(h => h.gust ?? 0));
      const night = WP.isNight(new Date((+b0 + +b1) / 2), c.lat, c.lon);
      rows.push(`<div class="prow"><div class="tm">${WP.hh(b0, tz)}:00 -<b>${WP.hh(b1, tz)}:00</b></div><div>${sym ? Icons.icon(WP.decode(sym.symbol, sym.ww, sym.cloud), night, 48) : ''}</div><div class="tp">${WP.fTC(mid?.temp)}<small class="feel">${mid && prefs.showFeels !== false ? 'voelt ' + WP.fT(WP.feelsLike(mid.temp, mid.dew, mid.kn)) : ''}</small></div>
        <div class="c">💧 ${WP.fPct(prob)}<br>💧 ${WP.fR(rain)}</div><div class="c"><span class="sn">☀ ${Math.round(sun)}min</span><div class="w">${Icons.compass(mid?.dir, 18)}${WP.fW(kn)}${prefs.wind === 'bftkmh' ? ' · ' + WP.fG(gu) : ''}</div></div></div>`);
    }
    const rs = WP.riseSet(day0, c.lat, c.lon);
    $('#pop').innerHTML = `<h3>${WP.wdLong(day0, tz)} ${WP.dmon(day0, tz)}</h3>${prefs.showSunTimes !== false ? `<div class="popsun">${Icons.horizon(true)} ${rs.rise ? WP.hm(rs.rise, tz) : '–'} &nbsp; ${Icons.horizon(false)} ${rs.set ? WP.hm(rs.set, tz) : '–'}</div>` : ''}<div class="seg"><button data-h="0" class="${popFor.perHour ? '' : 'on'}">Per 3 uur</button><button data-h="1" class="${popFor.perHour ? 'on' : ''}">Per uur</button></div>${rows.join('')}`;
    $('#pop').hidden = false; Icons.fit($('#pop'));
    $('#pop').querySelectorAll('.seg button').forEach(b => b.onclick = (e) => { e.stopPropagation(); popFor.perHour = b.dataset.h === '1'; drawPop(); });
  }
  document.addEventListener('click', (e) => { if (!$('#pop').hidden && !e.target.closest('#pop') && !e.target.closest('.dayhead')) $('#pop').hidden = true; $('#ctx').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#pop').hidden = true; $('#modal').hidden = true; } if ((e.ctrlKey || e.metaKey) && e.key === 'r') { e.preventDefault(); refreshAll(true); } });

  // ---------- voorkeuren ----------
  function openPrefs() {
    const sel = (id, opts, val) => `<select id="${id}">${opts.map(([v, t]) => `<option value="${v}"${v == val ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    $('#prefs').innerHTML = `<h3>Voorkeuren</h3>
      <h4>Weereenheden</h4>
      <label>Temperatuur ${sel('pTemp', [['c', 'Celsius'], ['f', 'Fahrenheit']], prefs.temp)}</label>
      <label>Wind ${sel('pWind', WIND_OPTS, prefs.wind)}</label>
      <label>Luchtdruk ${sel('pPres', [['hpa', 'hPa'], ['inhg', 'inHg'], ['mmhg', 'mmHg']], prefs.pressure)}</label>
      <label>Neerslag ${sel('pRain', [['mm', 'mm'], ['in', 'inch']], prefs.rain)}</label>
      <label>Aantal dagen ${sel('pDays', [[5, '5 dagen'], [7, '7 dagen'], [10, '10 dagen'], [14, '14 dagen']], prefs.days)}</label>
      <h4>Weergave in het raster</h4>
      <label>Gevoelstemperatuur <input type="checkbox" id="pFeels" ${prefs.showFeels === false ? '' : 'checked'}></label>
      <label>Zonsopkomst en -ondergang <input type="checkbox" id="pSunT" ${prefs.showSunTimes === false ? '' : 'checked'}></label>
      <label>Ensemble-maximum ('ens. max') <input type="checkbox" id="pEnsMax" ${prefs.showEnsMax === false ? '' : 'checked'}></label>
      <label>Onzekerheidsband (P10–P90) <input type="checkbox" id="pEnsBand" ${prefs.showEnsBand === false ? '' : 'checked'}></label>
      <h4>Weersymbolen</h4>
      <label>WeatherPro-symbolen herberekenen met zonfractie <input type="checkbox" id="pWpMix" ${prefs.wpSunMix ? 'checked' : ''}></label>
      <p class="hint" style="margin:0 0 6px;font-size:12px;opacity:.75">Uit = exact zoals WeatherPro/Weather24. Aan = bewolking gemengd met het percentage van de maximaal mogelijke zonneschijn (zoals bij de modellen); verandert ongeveer 1% van de uren en 5% van de dagen.</p>
      <h4>Gegevens</h4>
      <label>Onzekerheid tonen (ECMWF-ensemble, P10–P90) <input type="checkbox" id="pSpread" ${prefs.showSpread === false ? '' : 'checked'}></label>
      <label>KNMI-waarschuwingen tonen (Nederland) <input type="checkbox" id="pKnmi" ${prefs.showKnmi === false ? '' : 'checked'}></label>
      <h4>Lokale modelmeldingen</h4>
      <label>Meldingen en markering aan <input type="checkbox" id="pAon" ${prefs.alertsOn ? 'checked' : ''}></label>
      <label>Windstoot vanaf (km/u) <input type="number" id="pAg" value="${prefs.alertGust}" min="85" max="200" step="5"></label>
      <label>Neerslag vanaf (mm/u) <input type="number" id="pAr" value="${prefs.alertRain}" min="0.5" max="50" step="0.5"></label>
      <label>Hitte: max-temp vanaf (°) <input type="number" id="pAh" value="${prefs.alertHeat}" min="20" max="45"></label>
      <label>Vorst: min-temp t/m (°) <input type="number" id="pAf" value="${prefs.alertFrost}" min="-20" max="5"></label>
      <div class="btns"><button id="pTest">Testmelding</button><button id="pOk">Sluiten</button></div>`;
    $('#prefs').classList.remove('wide'); $('#modal').hidden = false;
    const apply = () => { prefs.temp = $('#pTemp').value; prefs.wind = $('#pWind').value; prefs.pressure = $('#pPres').value; prefs.rain = $('#pRain').value; prefs.days = +$('#pDays').value;
      prefs.wpSunMix = $('#pWpMix').checked; prefs.showFeels = $('#pFeels').checked; prefs.showSunTimes = $('#pSunT').checked; prefs.showEnsMax = $('#pEnsMax').checked; prefs.showEnsBand = $('#pEnsBand').checked; prefs.showSpread = $('#pSpread').checked; prefs.showKnmi = $('#pKnmi').checked; prefs.alertsOn = $('#pAon').checked; prefs.alertGust = Math.min(200,Math.max(85,+$('#pAg').value || 90)); prefs.alertRain = +$('#pAr').value; prefs.alertHeat = +$('#pAh').value; prefs.alertFrost = +$('#pAf').value; savePrefs(); syncBar(); renderAll(); };
    $('#prefs').querySelectorAll('select,input').forEach(e => e.addEventListener('change', apply));
    $('#pOk').onclick = () => { $('#modal').hidden = true; };
    $('#pTest').onclick = () => { Notification.requestPermission().then(p => { if (p === 'granted') new Notification('Meteobewaking', { body: 'Testmelding: waarschuwingen staan aan.' }); }); };
  }
  const WIND_OPTS = [['bftkmh', 'Bft + stoten km/u'], ['bft', 'Beaufort'], ['kmh', 'km/u'], ['kn', 'knopen'], ['ms', 'm/s'], ['mph', 'mph']];

  // ---------- weerbericht + export ----------
  const esc = (t) => t.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
  function reportText(c) { return WP.weerbericht(c, active(c), ensembles[c.id], WP.knmiFor(c, knmiList), new Date(), WP.SOURCES.find(x => x[0] === src())[1]); }
  function openReport() {
    const c = city(); if (!c || !active(c)) return; const text = reportText(c);
    $('#prefs').classList.add('wide');
    $('#prefs').innerHTML = `<h3>Weerbericht</h3><pre id="rtext">${esc(text)}</pre><div class="btns"><span id="rbusy"></span><button id="rCopy">Kopieer tekst</button><button id="rOk">Sluiten</button></div>`;
    $('#modal').hidden = false;
    $('#rCopy').onclick = async () => { await navigator.clipboard.writeText(text); $('#rCopy').textContent = 'Gekopieerd ✓'; };
    $('#rOk').onclick = () => { $('#modal').hidden = true; $('#prefs').classList.remove('wide'); };
  }

  const VIEW_OPTS = [['showFeels', 'Gevoelstemperatuur'], ['showSunTimes', 'Zonsopkomst/-ondergang'], ['showEnsMax', 'Ens. max'], ['showEnsBand', 'Onzekerheidsband'], ['wpSunMix', 'WeatherPro-symbolen met zonfractie', false]];
  function drawViewMenu() {
    $('#viewMenu').innerHTML = VIEW_OPTS.map(([k, t, def = true]) => `<label><input type="checkbox" data-k="${k}" ${(prefs[k] ?? def) ? 'checked' : ''}> ${t}</label>`).join('');
    $('#viewMenu').querySelectorAll('input').forEach(i => i.addEventListener('change', () => { prefs[i.dataset.k] = i.checked; savePrefs(); renderAll(); }));
  }

  function syncBar() {
    $('#selSrc').innerHTML = WP.SOURCES.map(([v, t]) => `<option value="${v}"${v === src() ? ' selected' : ''}>${t}</option>`).join('');
    $('#selDays').innerHTML = [5, 7, 10, 14].map(n => `<option value="${n}"${n === prefs.days ? ' selected' : ''}>${n} dagen</option>`).join('');
    $('#selWind').innerHTML = WIND_OPTS.map(([v, t]) => `<option value="${v}"${v === prefs.wind ? ' selected' : ''}>${t}</option>`).join('');
    $('#selTemp').value = prefs.temp;
  }
  function bindUI() {
    syncBar(); bindSearch();
    $('#selSrc').onchange = (e) => { prefs.source = e.target.value; savePrefs(); renderAll(); ensureModel(city()); };
    $('#selDays').onchange = (e) => { prefs.days = +e.target.value; savePrefs(); clampOffset(); renderGrid(); };
    $('#selWind').onchange = (e) => { prefs.wind = e.target.value; savePrefs(); renderAll(); };
    $('#selTemp').onchange = (e) => { prefs.temp = e.target.value; savePrefs(); renderAll(); };
    $('#prev').onclick = () => { dayOffset = Math.max(0, dayOffset - 1); renderGrid(); };
    $('#next').onclick = () => { dayOffset++; clampOffset(); renderGrid(); };
    $('#refresh').onclick = () => {
      if(WeerlabAppView.mode==='hours'&&src()==='specialeMOS'&&city())getMOSDetail(city(),true);
      return WeerlabAppView.mode==='compare' ? loadComparison(true) : refreshAll(true);
    };
    document.querySelectorAll('[data-app-mode-btn]').forEach(b=>{b.onclick=()=>{WeerlabAppView.pick(b.dataset.appModeBtn);renderGrid();loadComparison();};});
    WeerlabAppView.pick('week');
    drawViewMenu(); $('#viewBtn').onclick = (e) => { e.stopPropagation(); $('#viewMenu').hidden = !$('#viewMenu').hidden; };
    document.addEventListener('click', (e) => { if (!e.target.closest('.viewwrap')) $('#viewMenu').hidden = true; });
    $('#gear').onclick = openPrefs; $('#report').onclick = openReport;
    const toggle = (side) => { const cur = document.body.dataset[side], visible = getComputedStyle($(side === 'left' ? '#left' : '#right')).display !== 'none'; document.body.dataset[side] = visible ? 'off' : 'on'; renderGrid(); };
    $('#addPlace').onclick=()=>{document.body.dataset.right='on';$('#q').focus();};
    $('#tgLeft').onclick = () => toggle('left'); $('#tgRight').onclick = () => toggle('right');
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') $('#modal').hidden = true; });
    new ResizeObserver(() => {if(WeerlabAppView.mode==="week")renderGrid();}).observe($('#grid'));
  }
  function clampOffset() { dayOffset = Math.max(0, Math.min(dayOffset, 15 - prefs.days)); }

  function updateTray() {
    const c = city(), f = c && forecasts[c.id]; if (!f?.obs) return;
    const out = WP.rainOutlook(f.hours, c.tz); window.api.trayTooltip(`${c.name} ${WP.fTC(f.obs.temp)} · ${out.long}`);
    document.title = `Weerlab App – ${c.name} ${WP.fTC(f.obs.temp)}`;
  }
  init();
})();
