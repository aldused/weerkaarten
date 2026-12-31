/* MOS/MIX · meerdaagse minikaarten.
 * Presentatie volgt de DWD-minikaarten (mosmix_9dag*.html): zelfde projectie, viewBox, basemap en stations.
 * Meteorologische inhoud = de eigen Weerlab-MOS (TX-MOS, TN-nacht-MOS, T10-nacht-MOS, Wind-MOS, Neerslag-MOS, Zicht-MOS);
 * DWD MOSMIX alleen als duidelijk gelabelde aanvulling voor grootheden zonder eigen MOS.
 * Geen verwachtingswaarde wordt hier herberekend: stationswaarden zijn de 5 km-celwaarden van de eigen MOS. */
'use strict';
(function () {
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const TZ = 'Europe/Amsterdam';
const MAX_DAGEN=8, UREN_PER_PAGINA=9;
const dagenVanaf=dag=>Array.from({length:MAX_DAGEN},(_,i)=>plusDag(dag,i));
const isOverzicht=id=>id==='tv'||id==='plaats';
// ── Projectie 1:1 met mosmix_9dag.html ─────────────────────────────────────
const LON_MIN = 3.3, LON_MAX = 7.4, LAT_MIN = 50.45, LAT_MAX = 53.8, SVG_W = 800, SVG_H = 1100;
const lonToX = lon => (lon - LON_MIN) / (LON_MAX - LON_MIN) * SVG_W;
const latToY = lat => (1 - (lat - LAT_MIN) / (LAT_MAX - LAT_MIN)) * SVG_H;
const CANVAS_W = 1600, CANVAS_H = 2200, VELD_ALPHA = 0.55;
// Naam in DWD-lijst → naam KNMI-station (Wind-MOS / TX-MOS).
const DWD_NAAR_KNMI = { 'Amsterdam': 'Schiphol', 'Enschede': 'Twenthe', 'Gilze Rijen': 'Gilze-Rijen' };
const KNMI_NAAR_DWD = Object.fromEntries(Object.entries(DWD_NAAR_KNMI).map(([a, b]) => [b, a]));
const KUST = new Set(['Vlieland', 'Terschelling', 'Den Helder', 'Hoek van Holland', 'Vlissingen', 'Wijk aan Zee', 'Lauwersoog', 'Westdorpe', 'Wilhelminadorp', 'Stavoren']);
const PROVINCIE = { Berkhout: 'NH', Cabauw: 'UT', 'De Bilt': 'UT', Deelen: 'GE', 'Den Helder': 'NH', Eelde: 'DR', Eindhoven: 'NB', Ell: 'LI', 'Gilze-Rijen': 'NB', Heino: 'OV', Herwijnen: 'GE', 'Hoek van Holland': 'ZH', Hoogeveen: 'DR', Horst: 'LI', Hupsel: 'GE', Lauwersoog: 'GR', Leeuwarden: 'FR', Lelystad: 'FL', Maastricht: 'LI', Marknesse: 'FL', 'Nieuw Beerta': 'GR', 'Rotterdam Airport': 'ZH', Schiphol: 'NH', Stavoren: 'FR', Terschelling: 'FR', Twenthe: 'OV', Vlieland: 'FR', Vlissingen: 'ZE', Volkel: 'NB', Voorschoten: 'ZH', Westdorpe: 'ZE', 'Wijk aan Zee': 'NH', Wilhelminadorp: 'ZE', Woensdrecht: 'NB', Valkenburg: 'ZH', IJsselmeer: 'FL', Dollart: 'GR', Wielen: 'OV' };
const {KNMI,WIND_KUST,eigen,WGT,DATA}=WeerlabMosStations;
const ZICHT_KLEUR = ['#3b0764', '#6d28d9', '#a78bfa', '#ddd6fe', '#f1f5f9'];
const BFT_KLEUR = ['#b3e5fc', '#81d4fa', '#64b5f6', '#4db6ac', '#81c784', '#fff176', '#ffca28', '#ffa726', '#ef5350', '#c62828', '#880e4f', '#4a148c', '#1a237e'];
const STOOT_STOPS = [[0, '#e0f2fe'], [30, '#bae6fd'], [50, '#7dd3fc'], [60, '#fde68a'], [75, '#fbbf24'], [90, '#f97316'], [100, '#dc2626'], [120, '#7f1d1d'], [140, '#3b0764']];
const RR_STOPS = [[0, '#f8fafc'], [0.3, '#e0f2fe'], [2, '#93c5fd'], [5, '#3b82f6'], [10, '#1d4ed8'], [20, '#312e81'], [40, '#3b0764']];
const KANS_STOPS = [[0, '#f8fafc'], [20, '#ede9fe'], [40, '#c4b5fd'], [60, '#8b5cf6'], [80, '#6d28d9'], [100, '#3b0764']];
const SQ_STOPS = [[0, '#cbd5e1'], [2, '#fef3c7'], [4, '#fde68a'], [6, '#fbbf24'], [9, '#f59e0b'], [13, '#d97706']];
const NEFF_STOPS = [[0, '#fde68a'], [25, '#fef9c3'], [50, '#e2e8f0'], [75, '#94a3b8'], [100, '#475569']];
const RV_STOPS = [[30, '#fde68a'], [50, '#d9f99d'], [70, '#86efac'], [85, '#5eead4'], [100, '#0e7490']];
const SNEEUW_STOPS = [[0, '#f8fafc'], [0.5, '#e0e7ff'], [2, '#a5b4fc'], [5, '#6366f1'], [10, '#4338ca'], [20, '#312e81']];

// ── Parameters ─────────────────────────────────────────────────────────────
// bron: 'eigen' = Weerlab-MOS, 'dwd' = DWD MOSMIX (aanvulling). soort bepaalt tekenwijze en extremen.
const TK=WeerlabTemperatuurKaart;
const PARAMS = {
  dwdt5:{naam:'Grond 5 cm',bron:'dwd',soort:'temp',veld:'TG',eenheid:'°C',dec:1,temperatuur:true,toelichting:'DWD MOSMIX · 12-uursminimum op 5 cm · geldig in de ochtend'},
  dwdtn:{naam:'Minimum',bron:'dwd',soort:'temp',veld:'TN',eenheid:'°C',dec:1,temperatuur:true,toelichting:'DWD MOSMIX · minimum geldig in de ochtend'},
  dwdtx:{naam:'Maximum',bron:'dwd',soort:'temp',veld:'TX',eenheid:'°C',dec:1,temperatuur:true,toelichting:'DWD MOSMIX · dagmaximum'},
  uur: { naam:'Temperatuur per uur', bron:'eigen', soort:'temp', uur:true, eenheid:'°C', dec:1, temperatuur:true, toelichting:'TX-MOS · uurtemperatuur op 2 m' },
  grasuur: { naam:'Per uur · 10 cm', bron:'eigen', soort:'temp', uur:true, eenheid:'°C', dec:1, temperatuur:true, toelichting:'Grondtemperatuur op 10 cm' },
  weerbeeld: { naam: 'Weerbeeld', bron: 'mix', soort: 'weerbeeld', eenheid: '°C', dec: 1, temperatuur:true, toelichting: 'Symbool uit DWD MOSMIX (bewolking, neerslag, buien, mist, onweer, sneeuw) · maximum uit de eigen TX-MOS' },
  tx: { naam: 'Maximum', bron: 'eigen', soort: 'temp', eenheid: '°C', dec: 1, temperatuur:true, toelichting: 'Dagmaximum 2 m · TX-MOS · etmaal 00–24 UTC' },
  tn: { naam: 'Minimum', bron: 'eigen', soort: 'temp', nacht: true, eenheid: '°C', dec: 1, temperatuur:true, toelichting: 'Nachtminimum 2 m · TN-nacht-MOS · 18:00–09:00 Nederlandse tijd' },
  t10: { naam: 'Grond 10 cm', bron: 'eigen', soort: 'temp', nacht: true, eenheid: '°C', dec: 1, temperatuur:true, toelichting: 'Nachtminimum op 10 cm boven gras · T10-nacht-MOS · vorst aan de grond' },
  bft: { naam: 'Wind', bron: 'eigen', soort: 'wind', eenheid: 'Bft', dec: 0, toelichting: 'Windrichting en windkracht per dagdeel · Wind-MOS op 17 KNMI-stations · pijl mét de wind' },
  stoot: { naam: 'Windstoten', bron: 'eigen', soort: 'stoot', eenheid: 'km/u', dec: 0, stops: STOOT_STOPS, toelichting: 'Zwaarste windstoot van de dag (of het gekozen dagdeel) · Wind-MOS' },
  neerslagsom: { naam:'Neerslagsom', bron:'eigen', soort:'getal', schaal:WeerlabTemperatuur.neerslagsom, eenheid:'mm', dec:1, toelichting:'Totale neerslag · 00–24 uur Nederlandse tijd' },
  sneeuwkans: { naam:'Sneeuwkans', bron:'eigen', soort:'getal', schaal:WeerlabTemperatuur.sneeuwkans, eenheid:'%', dec:0, toelichting:'Kans op sneeuwval · 00–24 uur Nederlandse tijd' },
  zicht: { naam: 'Zicht', bron: 'eigen', soort: 'zicht', eenheid: '', dec: 0, toelichting: 'Laagste verwachte zichtklasse van de dag · Zicht-MOS' },
  rr: { naam: 'Neerslag', bron: 'dwd', soort: 'getal', eenheid: 'mm', dec: 1, stops: RR_STOPS, veld: 'RR', toelichting: 'Neerslagsom per kalenderdag · DWD MOSMIX' },
  kans: { naam: 'Neerslagkans', bron: 'dwd', soort: 'getal', eenheid: '%', dec: 0, stops: KANS_STOPS, veld: 'Rd02', toelichting: 'Kans op > 0,2 mm in 24 uur (06–06 UTC) · DWD MOSMIX' },
  sneeuw: { naam: 'Sneeuw', bron: 'dwd', soort: 'getal', eenheid: 'cm', dec: 1, stops: SNEEUW_STOPS, veld: 'Sad', toelichting: 'Sneeuwval in 24 uur · DWD MOSMIX · alleen getoond als de bron een waarde geeft' },
  neff: { naam: 'Bewolking', bron: 'dwd', soort: 'getal', eenheid: '%', dec: 0, stops: NEFF_STOPS, veld: 'Neff', toelichting: 'Effectieve bewolking · DWD MOSMIX' },
  sq: { naam: 'Zon', bron: 'dwd', soort: 'getal', eenheid: 'u', dec: 1, stops: SQ_STOPS, veld: 'SQ', toelichting: 'Zonneschijnduur per dag · DWD MOSMIX' },
  gevoel: { naam: 'Gevoelstemp.', bron: 'dwd', soort: 'temp', eenheid: '°C', dec: 1, temperatuur:true, veld: 'gevoels', toelichting: 'Laagste gevoelstemperatuur 00–12 uur · DWD MOSMIX' },
  td: { naam: 'Dauwpunt', bron: 'dwd', soort: 'temp', eenheid: '°C', dec: 1, temperatuur:true, veld: 'TTD', toelichting: 'Laagste dauwpunt 00–12 uur · DWD MOSMIX' },
  rv: { naam: 'Luchtvochtigheid', bron: 'dwd', soort: 'getal', eenheid: '%', dec: 0, stops: RV_STOPS, veld: 'RV_M', toelichting: 'Relatieve vochtigheid · DWD MOSMIX' },
};
const {modelKaarten, modelVoor, titels, tabVoor}=WeerlabMosMenu;
const DAGDELEN = [['dag', 'Hoogste van de dag'], ['ochtend', 'Ochtend 06–12'], ['middag', 'Middag 12–18'], ['avond', 'Avond 18–24'], ['nacht', 'Nacht 00–06']];

// ── Hulpfuncties ───────────────────────────────────────────────────────────
const fin = v => typeof v === 'number' && Number.isFinite(v);
const dec = (b64, T) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new T(u.buffer); };
const i2 = b => dec(b, Int16Array), u1 = b => dec(b, Uint8Array);
const v16 = WeerlabMosStations.temperatuur;
const formats=[0,1,2].map(d=>new Intl.NumberFormat('nl-NL',{minimumFractionDigits:d,maximumFractionDigits:d}));
const nf=(v,d=1)=>fin(v)?formats[d].format(v).replace(/^-0(,0+)?$/,'0$1').replace('-','−'):'–';
const fmtDag = (d, o) => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, ...o }).format(typeof d === 'string' ? new Date(d + 'T12:00:00Z') : d);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const svgEl = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); if (parent) parent.appendChild(n); return n; };
const dagFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:TZ});
function localDay(ms){return dagFormat.format(ms)}
const plusDag = (d, n = 1) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

function kleurUit(stops, v) {
  if (!fin(v)) return null;
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (v - a) / (b - a);
      const h = s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
      const A = h(ca), B = h(cb);
      return 'rgb(' + A.map((x, i) => Math.round(x + (B[i] - x) * f)).join(',') + ')';
    }
  }
  return stops[stops.length - 1][1];
}
function rgbArr(css) { if (!css) return null; if (css[0] === '#') return [parseInt(css.slice(1, 3), 16), parseInt(css.slice(3, 5), 16), parseInt(css.slice(5, 7), 16)]; return css.match(/\d+/g).slice(0, 3).map(Number); }
const donker = rgb => rgb && (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 < 0.5;
const kompas = d => fin(d) ? ['N', 'NNO', 'NO', 'ONO', 'O', 'OZO', 'ZO', 'ZZO', 'Z', 'ZZW', 'ZW', 'WZW', 'W', 'WNW', 'NW', 'NNW'][Math.round(d / 22.5) % 16] : '–';
const kompas8 = d => fin(d) ? ['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'][Math.round(d / 45) % 8] : '–';
function kmhNaarBft(kmh) { if (!fin(kmh)) return null; const t = [1, 5, 11, 19, 28, 38, 49, 61, 74, 88, 102, 117]; for (let i = 0; i < t.length; i++) if (kmh <= t[i]) return i; return 12; }

// ── Status ─────────────────────────────────────────────────────────────────
const S = { param: modelKaarten.eigen[0], dagdeel: 'dag', dagen: [], kaartDagen: [], vandaag: localDay(Date.now()), gekozen: null, sortKol: null, sortAsc: false, zoek: '' };
const D = { neerslag: null, tx: null, nacht: null, wind: null, dwd: null, prov: null, zicht: null, obs: null, uur: null };
let provPath = '', buitenPath = '', landPath2D = null;

// ── Cellen (rooster TX/nacht/zicht is identiek: 1520 landcellen van 5 km) ──
let R = null;
function bouwCelIndex(rooster){R=rooster}
const celVoor=(lat,lon)=>WeerlabMosStations.celVoor(R,lat,lon);
function roosterGelijk(a,b){
  return a && b && ['nx','ny','lat0','lon0','dlat','dlon'].every(k=>a[k]===b[k]) &&
    ['ix','iy'].every(k=>a[k].length===b[k].length && a[k].every((v,i)=>v===b[k][i]));
}
function decodeTX(j){
  return {...j,dagen:j.dagen.map(d=>({...d,txmax:i2(d.txmax),p25:u1(d.p25)}))};
}
function decodeNacht(j){
  return {...j,nachten:j.nachten.map(n=>({...n,tn:n.tn?i2(n.tn):null,t10min:i2(n.t10min),p0:u1(n.p0),pm2:n.pm2?u1(n.pm2):null}))};
}
let KAART=[], EXTREEM=[];
// Nationale stations volgens de Nederlandse DWD-selectie, zonder Belgische en Duitse grensstations.
const binnenland=new Set([...KNMI.map(([naam])=>KNMI_NAAR_DWD[naam]||naam),'IJsselmeer','Valkenburg']);
function bouwStations(){
  EXTREEM=KNMI.map(([naam,lat,lon])=>({naam,lat,lon,knmi:naam,cel:celVoor(lat,lon),kust:KUST.has(naam),prov:PROVINCIE[naam]||'',x:lonToX(lon),y:latToY(lat)}));
  KAART=Object.entries(D.dwd.stations).map(([naam,[lon,lat]])=>{
    const knmi=DWD_NAAR_KNMI[naam]||naam, nl=binnenland.has(naam);
    const station=EXTREEM.find(st=>st.naam===knmi);
    return {naam,knmi,lon,lat,nl,x:lonToX(lon),y:latToY(lat),cel:nl?(station?.cel??celVoor(lat,lon)):null};
  });
}
function stationsVoor(param){
  if(PARAMS[param].bron==='dwd')return KAART.filter(s=>s.nl);
  if(['bft','stoot'].includes(param))return Object.values(D.wind?.stations||{}).map(st=>({...st,cel:celVoor(st.lat,st.lon),knmi:st.naam,x:lonToX(st.lon),y:latToY(st.lat)}));
  return EXTREEM;
}
// Wind-MOS: stations op id; naam → id.
let WIND_ID = {};
function bouwWindIndex() { for(const p of D.wind.perioden)p.dag=localDay(Date.parse(p.start)); WIND_ID = {}; for (const [id, s] of Object.entries(D.wind.stations)) WIND_ID[s.naam] = id; }

// ── Dag-/nachtselectie ─────────────────────────────────────────────────────
// Een onvolledig modelveld is op zichzelf geen bewijs van een waarneming.
function heeftMeting(d,nu=Date.now()){
  const t=Date.parse(d?.gemeten_tot_utc),begin=Date.parse(d?.label+'T00:00:00Z');
  return d?.gemeten_stations>0 && fin(t) && t>=begin && t<=begin+864e5 && t<=nu;
}
function decodeNeerslag(j){
  if(j.schema!==1||!fin(Date.parse(j.gemaakt_utc))||!j.rooster?.iy?.length||j.rooster.ix?.length!==j.rooster.iy.length||
     (R&&!roosterGelijk(j.rooster,R)))throw Error('Ongeldig neerslagrooster');
  const n=j.rooster.iy.length;
  const dagen=j.dagen.map(d=>{
    const mm=i2(d.mm10),pct=u1(d.sneeuw_pct);
    if(mm.length!==n||pct.length!==n||Date.parse(d.start)!==middernacht(d.label)||
       Date.parse(d.eind)!==middernacht(plusDag(d.label)))throw Error('Onvolledig of verkeerd gedateerd neerslagveld');
    const delen={};
    for(const [id,raw] of Object.entries(d.dagdelen_mm10||{})){
      const veld=i2(raw);
      if(veld.length!==n)throw Error('Onvolledig neerslagrooster voor '+id);
      delen[id]=c=>veld[c]>=0&&veld[c]<=20000?veld[c]/10:NaN;
    }
    return {...d,delen,neerslagsom:c=>mm[c]>=0&&mm[c]<=20000?mm[c]/10:NaN,
                 sneeuwkans:c=>pct[c]<=100?pct[c]:NaN};
  });
  return {...j,dagen};
}
function neerslagDag(dag){return D.neerslag?.dagen.find(d=>d.label===dag)}
function txDag(dag) { return D.tx?.dagen.find(d => d.label === dag) || null; }
function nachtNa(dag) { return D.nacht?.nachten.find(n => n.label === dag) || null; }   // nacht die op `dag` om 18:00 begint
function windPerioden(dag) { return D.wind?.perioden.filter(p=>p.dag===dag)||[]; }
function dwdDag(dag) { return D.dwd?.data?.[dag] || null; }

// Waarde per kaartstation voor (param, dag). Geeft {v, extra} of null (geen gegevens).
function waarde(param,dag,st){
  if(PARAMS[param].bron==='dwd' && !zelfdeRun(st.naam))return null;
  const w=leesWaarde(param,dag,st);
  if(!w||!fin(w.v))return null;
  const p=PARAMS[param];
  if(p.eenheid==='°C')return w.v>=-90&&w.v<=65?w:null;
  if(w.v<0 || w.v>({'%':100,Bft:12,'km/u':450,u:25,'':4}[p.eenheid]??2000))return null;
  return w;
}
function leesWaarde(param, dag, st) {
  if(PARAMS[param].uur)return st.cel==null?null:{v:uurVeld(param,dag)(st.cel)};
  const p = PARAMS[param];
  if(p.schaal)return st.cel==null?null:{v:neerslagDag(dag)?.[param](st.cel)};
  switch (p.soort) {
    case 'weerbeeld': case 'temp': {
      if (p.bron === 'dwd') { const d = dwdDag(dag); const v = d?.[p.veld]?.[st.naam]; return fin(v) ? { v } : null; }
      if (st.cel == null) return null;
      if (param === 'tx' || param === 'weerbeeld') { const d = txDag(dag); if (!d) return null; const v = v16(d.txmax[st.cel]); return fin(v) ? { v, p25: d.p25[st.cel] } : null; }
      const n = nachtNa(dag); if (!n) return null;
      const arr = param === 'tn' ? n.tn : n.t10min; if (!arr) return null;
      const v = v16(arr[st.cel]); return fin(v) ? { v, p0: n.p0[st.cel], pm2: n.pm2?.[st.cel] } : null;
    }
    case 'wind': case 'stoot': {
      const id = WIND_ID[st.knmi]; if (!id) return null;
      const per = windPerioden(dag).filter(x => {const v=x.waarden[id]?.[param];return fin(v)&&v>=0&&v<=(param==='bft'?12:450)});
      if (!per.length) return null;
      let keuze;
      if (S.dagdeel === 'dag' || S.dagdeel === 'jaarwisseling') {
        keuze = per.reduce((a, b) => (b.waarden[id][p.soort === 'stoot' ? 'stoot' : 'bft'] ?? -1) > (a.waarden[id][p.soort === 'stoot' ? 'stoot' : 'bft'] ?? -1) ? b : a);
      } else keuze = per.find(x => x.dagdeel === S.dagdeel);
      if (!keuze) return null;
      const w = keuze.waarden[id];
      return p.soort === 'stoot' ? (fin(w.stoot) ? { v: w.stoot, dagdeel: keuze.dagdeel, bft: w.bft, dd: w.richting } : null)
        : (fin(w.bft) ? { v: w.bft, dd: w.richting, stoot: w.stoot, dagdeel: keuze.dagdeel, n: per.length } : null);
    }
    case 'zicht': {
      if (!D.zicht || st.cel == null) return null;
      const z = D.zicht; let min = null;
      for (let t = 0; t < z.tijden.length; t++) {
        if (z.dagen[t] !== dag) continue;
        const k = z.klasse[t * z.C + st.cel]; if (!(k <= 4)) continue;
        if (min == null || k < min.k) min = { k, t };
      }
      return min ? { v: min.k, uur: z.tijden[min.t] } : null;
    }
    case 'getal': { const d = dwdDag(dag); const v = d?.[p.veld]?.[st.naam]; return fin(v) ? { v } : null; }
  }
  return null;
}
// Zelfde logica voor de extremenstations (KNMI-lijst): vertaalt naam naar DWD-naam voor DWD-velden.
function waardeExtreem(param, dag, st) {
  const p = PARAMS[param];
  const dwdNaam = KNMI_NAAR_DWD[st.naam] || st.naam;
  const pseudo = { naam: dwdNaam, knmi: st.naam, cel: st.cel };
  if (p.bron === 'dwd') { if (!D.dwd?.stations[dwdNaam]) return null; return waarde(param, dag, pseudo); }
  return waarde(param, dag, pseudo);
}
function zelfdeRun(naam){return Number.isFinite(Date.parse(D.dwd.run))&&Date.parse(D.dwd.runs?.[naam])===Date.parse(D.dwd.run)}
function weerCode(dag, st) {
  if(!zelfdeRun(st.naam))return null;
  const d = dwdDag(dag); if (!d) return null;
  const g = k => d[k]?.[st.naam];
  const neff = g('Neff'), rr = g('RR'), buien = g('wwCh'), mist = g('wwM'), onweer = g('wwT'), sneeuw = g('Sad'), motregen = g('wwZ');
  if (!fin(neff) && !fin(rr)) return null;
  let cloud = !fin(neff) ? 2 : neff <= 12 ? 0 : neff <= 40 ? 1 : neff <= 75 ? 2 : 3;
  let rain = !fin(rr) ? 0 : rr < 0.3 ? 0 : rr < 2 ? 1 : rr < 6 ? 2 : rr < 15 ? 3 : 4;
  let snow = fin(sneeuw) && sneeuw >= 0.5 ? (sneeuw >= 3 ? 3 : 2) : 0;
  if (rain === 0 && fin(motregen) && motregen >= 60 && fin(rr) && rr >= 0.1) rain = 1;
  const thunder = fin(onweer) && onweer >= 30, mistig = !rain && !snow && fin(mist) && mist >= 50;
  if ((rain || snow) && cloud < 2) cloud = 2;
  const bui = (rain || snow) && fin(buien) && buien >= 60 && fin(neff) && neff < 85;
  if (bui) cloud = 2;
  return { sky: cloud < 3, cloud, rain, snow, thunder, mist: mistig, bui, tekst: weerTekst({ cloud, rain, snow, thunder, mist: mistig, bui }) };
}
function weerTekst(c) {
  if (c.thunder) return 'onweer';
  if (c.snow && c.rain) return c.bui ? 'winterse buien' : 'natte sneeuw';
  if (c.snow) return c.bui ? 'sneeuwbuien' : 'sneeuw';
  if (c.rain) return c.bui ? 'buien' : c.rain === 1 ? 'wat regen' : 'regen';
  if (c.mist) return 'mist';
  return ['zonnig', 'licht bewolkt', 'half bewolkt', 'bewolkt'][c.cloud];
}

// ── Basemap (identiek opgebouwd als mosmix_9dag.html) ──────────────────────
function ringD(ring) { let d = ''; ring.forEach(([lon, lat], i) => { d += (i ? 'L' : 'M') + lonToX(lon).toFixed(1) + ' ' + latToY(lat).toFixed(1); }); return d + 'Z'; }
function bouwBasemapPaths() {
  provPath = ''; buitenPath = '';
  for (const f of D.prov.features) {
    const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const poly of polys) { for (const ring of poly) provPath += ringD(ring); buitenPath += ringD(poly[0]); }
  }
  landPath2D = new Path2D();
  const sx = CANVAS_W / SVG_W, sy = CANVAS_H / SVG_H;
  for (const f of D.prov.features) {
    const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const poly of polys) for (const ring of poly) { ring.forEach(([lon, lat], i) => { const x = lonToX(lon) * sx, y = latToY(lat) * sy; i ? landPath2D.lineTo(x, y) : landPath2D.moveTo(x, y); }); landPath2D.closePath(); }
  }
}
function basemapSvg() {
  const svg = svgEl('svg', { viewBox: '0 0 800 1100', preserveAspectRatio: 'xMidYMid meet', class: 'base', 'aria-hidden': 'true' });
  svgEl('path', { d: provPath, class: 'base-land', 'fill-rule': 'evenodd' }, svg);
  svgEl('path', { d: provPath, class: 'base-prov' }, svg);
  return svg;
}

// ── Veldlaag: het eigen 5 km-rooster rechtstreeks getekend (geen interpolatie van stationswaarden) ──
function veldNaarCanvas(canvas, celWaarde, stops) {
  if (!R) { canvas.width = canvas.height = 1; return; }
  const nx = R.nx, ny = R.ny, img = new Uint8ClampedArray(nx * ny * 4), vlag = new Uint8Array(nx * ny);
  for (let c = 0; c < R.iy.length; c++) {
    const v = celWaarde(c); if (!fin(v)) {vlag[(ny-1-R.iy[c])*nx+R.ix[c]]=2;continue}
    const rgb = rgbArr(kleurUit(stops, v)); if (!rgb) continue;
    const i = ((ny - 1 - R.iy[c]) * nx + R.ix[c]) * 4;
    img[i] = rgb[0]; img[i + 1] = rgb[1]; img[i + 2] = rgb[2]; img[i + 3] = 255; vlag[i / 4] = 1;
  }
  // Lege cellen (water, buitenland) vullen met het gemiddelde van buren → geen donkere randen bij bilineair vergroten.
  for (let pass = 0; pass < 3; pass++) {
    const nieuw = new Uint8Array(vlag);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = y * nx + x; if (vlag[k]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
        const kk = yy * nx + xx; if (vlag[kk]!==1) continue;
        r += img[kk * 4]; g += img[kk * 4 + 1]; b += img[kk * 4 + 2]; n++;
      }
      if (n) { img[k * 4] = r / n; img[k * 4 + 1] = g / n; img[k * 4 + 2] = b / n; img[k * 4 + 3] = 255; nieuw[k] = 1; }
    }
    vlag.set(nieuw);
  }
  const klein = document.createElement('canvas'); klein.width = nx; klein.height = ny;
  klein.getContext('2d').putImageData(new ImageData(img, nx, ny), 0, 0);
  canvas.width = CANVAS_W; canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.save(); ctx.clip(landPath2D, 'evenodd');
  ctx.globalAlpha = VELD_ALPHA; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const sx = CANVAS_W / SVG_W, sy = CANVAS_H / SVG_H;
  const x0 = lonToX(R.lon0 - .5*R.dlon) * sx, x1 = lonToX(R.lon0 + (R.nx-.5) * R.dlon) * sx, y0 = latToY(R.lat0 + (R.ny-.5) * R.dlat) * sy, y1 = latToY(R.lat0 - .5*R.dlat) * sy;
  ctx.drawImage(klein, x0, y0, x1 - x0, y1 - y0);
  ctx.restore();
}
// Tijdelijk jaarwisselingsproduct: uitsluitend oudejaarsdag 2026 in Nederland.
const JAARDAG='2026-12-31', JAAR_TIJD=Date.parse('2026-12-31T23:00:00Z');
const jaarParams=['tx','tn','bft','stoot'];
const jaarBeschikbaar=(id,nu=Date.now())=>jaarParams.includes(id)&&localDay(nu)===JAARDAG;
const jaarKaart=id=>S.dagdeel==='jaarwisseling'&&jaarBeschikbaar(id);
const jaarWind=id=>jaarKaart(id)&&['bft','stoot'].includes(id);
// Wind-MOS is op volledige dagdelen getraind; gebruik voor het exacte uur de echte
// DWD MOSMIX-bron, zonder dagdeelwaarden als uurwaarden voor te stellen.
function jaarwindWaarde(param,st){
  const j=D.jaarwind;
  if(!j||!WIND_ID[st.knmi])return null;
  const naam=KNMI_NAAR_DWD[st.knmi]||st.knmi;
  const r=j.data?.[naam],run=Date.parse(j.run);
  if(!r||!fin(run)||Date.parse(j.runs?.[naam])!==run||run>=JAAR_TIJD)return null;
  const i=r.tijden_utc?.findIndex(t=>Date.parse(t)===JAAR_TIJD)??-1;
  if(i<0)return null;
  const ff=r.FF?.[i],dd=r.DD?.[i],fx=r.FX1?.[i];
  const bft=fin(ff)&&ff>=0&&ff<=450?[.3,1.6,3.4,5.5,8,10.8,13.9,17.2,20.8,24.5,28.5,32.7].filter(grens=>ff/3.6>=grens).length:null;
  const stoot=fin(fx)&&fx>=0&&fx<=450?fx:null;
  const richting=fin(dd)&&dd>=0&&dd<=360?dd:null;
  const v=param==='bft'?bft:stoot;
  return fin(v)?{v,dd:richting,bft,stoot,dagdeel:'jaarwisseling'}:null;
}
const basisKnop={tx:'Hoogste van de dag',tn:'Nachtminimum 18–09',neerslagsom:'Dagsom'};
const perDeel=id=>id===S.param && Object.hasOwn(basisKnop,id) && S.dagdeel!=='dag';
const ochtendTijden={ochtend:'10 uur',twaalf:'12 uur'};
const ochtendTijd=id=>id==='tx' && ochtendTijden[S.dagdeel];
const txDelen=DAGDELEN.flatMap(([id])=>id==='ochtend'?Object.keys(ochtendTijden):[id]);
function deelNaam(id,deel){
  if(deel==='jaarwisseling')return '00 uur · Jaarwisseling';
  if(deel==='dag'&&basisKnop[id])return basisKnop[id];
  if(id==='tx'&&ochtendTijden[deel])return 'Ochtend '+ochtendTijden[deel];
  return DAGDELEN.find(([k])=>k===deel)[1];
}
function uitleg(id){
  if(jaarKaart(id))return 'Vrijdag 1 januari 2027 · 00:00 Nederlandse tijd · '+(jaarWind(id)?'DWD MOSMIX per uur'+(id==='stoot'?' · hoogste windstoot 23:00–00:00':' · wind op 10 m'):'temperatuur op 2 m · TX-MOS per uur');
  if(!perDeel(id))return PARAMS[id].toelichting;
  const bron=id==='neerslagsom'?'Neerslagsom · Weerlab-MOS':
    (ochtendTijd(id)?'Temperatuur':PARAMS[id].naam)+' op 2 m · TX-MOS per uur';
  return deelNaam(id,S.dagdeel)+' · Nederlandse tijd · '+bron;
}
function tijdvak(id,dag){
  if(jaarKaart(id))return [JAAR_TIJD,JAAR_TIJD+3600000];
  // Reken terug vanaf de volgende lokale middernacht vanwege zomer- en wintertijd.
  const eind=middernacht(plusDag(dag)), uur=3600000;
  if(id==='tx' && S.dagdeel==='twaalf')return [eind-12*uur,eind-11*uur];
  if(ochtendTijd(id))return [eind-14*uur,eind-13*uur];
  if(S.dagdeel==='nacht')return [middernacht(dag),eind-18*uur];
  const start=eind-({ochtend:18,middag:12,avond:6}[S.dagdeel])*uur;
  return [start,start+6*uur];
}
function deelVeld(id,dag){
  if(id==='neerslagsom')return neerslagDag(dag)?.delen[S.dagdeel]||null;
  const u=D.uur;
  if(!u)return null;
  const [start,eind]=tijdvak(id,dag);
  if(jaarKaart(id)){const i=u.tijdMs.indexOf(JAAR_TIJD);return i<0?null:c=>v16(u.t2[i*u.C+c]);}
  const offsets=[];
  for(let t=start;t<eind;t+=3600000){
    const i=u.tijdMs.indexOf(t);
    if(i>=0)offsets.push(i*u.C);
  }
  if(!offsets.length)return null;
  const kies=id==='tn'?Math.min:Math.max;
  const veld=c=>{
    let v=id==='tn'?Infinity:-Infinity;
    for(const offset of offsets)v=kies(v,v16(u.t2[offset+c]));
    return v;
  };
  veld.onvolledig=offsets.length*3600000!==eind-start;
  return veld;
}
// De dagtabellen blijven hun oorspronkelijke etmaal- en nachtwaarden gebruiken.
function kaartWaarde(param,dag,st,veld){
  if(jaarWind(param))return dag===JAARDAG?jaarwindWaarde(param,st):null;
  if(!perDeel(param))return waarde(param,dag,st);
  const v=st.cel==null?NaN:veld?.(st.cel);
  return fin(v)?{v}:null;
}
function celFunctie(param, dag) {
  if(perDeel(param))return deelVeld(param,dag);
  if(PARAMS[param].uur)return uurVeld(param,dag);
  if(PARAMS[param].schaal)return neerslagDag(dag)?.[param]||null;
  const p = PARAMS[param];
  if (param === 'tx' || param === 'weerbeeld') { const d = txDag(dag); return d ? c => v16(d.txmax[c]) : null; }
  if (param === 'tn' || param === 't10') { const n = nachtNa(dag); const arr = n && (param === 'tn' ? n.tn : n.t10min); return arr ? c => v16(arr[c]) : null; }
  if (param === 'zicht' && D.zicht) {
    const z = D.zicht, idx = []; for (let t = 0; t < z.tijden.length; t++) if (z.dagen[t] === dag) idx.push(t);
    if (!idx.length) return null;
    return c => { let m = 255; for (const t of idx) { const k = z.klasse[t * z.C + c]; if (k <= 4 && k < m) m = k; } return m === 255 ? NaN : m; };
  }
  return null;
}

// ── Stationslabels (DWD-stijl: stip + vet getal met witte halo) ────────────
function tekenWind(svg, st, w, stootLaag) {
  const cx = st.x, cy = st.y, r = 34;
  const kleur = stootLaag ? kleurUit(STOOT_STOPS, w.v) : BFT_KLEUR[Math.min(w.v, 12)];
  const tekstKleur = donker(rgbArr(kleur)) ? '#fff' : '#1e293b';
  svgEl('circle', { cx, cy, r, fill: kleur, stroke: '#fff', 'stroke-width': 3, opacity: '.94' }, svg);
  if (stootLaag) {
    svgEl('text', { x: cx, y: cy + 9, 'text-anchor': 'middle', 'font-family': 'DM Sans,Arial,sans-serif', 'font-weight': '700', 'font-size': 26, fill: tekstKleur }, svg).textContent = String(Math.round(w.v));
    return;
  }
  if (fin(w.dd)) {
    const g = svgEl('g', { transform: `translate(${cx},${cy}) rotate(${(w.dd + 180) % 360})` }, svg);
    svgEl('path', { d: 'M0,15 L0,-10 M0,-10 L-7,-1 M0,-10 L7,-1', stroke: tekstKleur, 'stroke-width': 4.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, g);
    svgEl('text', { x: cx + 13, y: cy + 20, 'text-anchor': 'middle', 'font-family': 'DM Mono,monospace', 'font-weight': '700', 'font-size': 18, fill: tekstKleur, 'paint-order': 'stroke', stroke: 'rgba(255,255,255,.5)', 'stroke-width': 2 }, svg).textContent = String(w.v);
  } else {
    svgEl('text', { x: cx, y: cy + 8, 'text-anchor': 'middle', 'font-family': 'DM Mono,monospace', 'font-weight': '700', 'font-size': 22, fill: tekstKleur }, svg).textContent = String(w.v);
  }
}
let iconCache = new Map();
function tekenWeerbeeld(svg, st, code, temp) {
  // Chip gecentreerd op het station (zelfde voetafdruk als de windcirkels r=36 van de DWD-windkaart): symbool links, maximum rechts.
  const W = 120, H = 46, x = st.x - W / 2, y = st.y - H / 2;

  if (code) {
    const key = JSON.stringify([code.cloud, code.rain, code.snow, code.thunder, code.mist, code.sky]);
    let html = iconCache.get(key);
    if (!html) { html = Icons.icon(code, false, 40); iconCache.set(key, html); }
    const fo = svgEl('foreignObject', { x: x + 2, y: y + 3, width: 40, height: 40 }, svg);
    const div = document.createElement('div'); div.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml'); div.style.cssText = 'width:40px;height:40px'; div.innerHTML = html; fo.appendChild(div);
    const title = svgEl('title', {}, svg); title.textContent = st.naam + ': ' + code.tekst;
  }
  const t = svgEl('text', { x: code?x+W-5:st.x, y: y + 31, 'text-anchor': code?'end':'middle', 'font-family': 'DM Sans,Arial,sans-serif', 'font-weight': '700', 'font-size': 22, fill: fin(temp) ? (temp < 0 ? '#1d4ed8' : temp >= 25 ? '#cc0000' : '#0f172a') : '#94a3b8' }, svg);
  t.setAttribute('fill','#000');t.setAttribute('stroke','#fff');t.setAttribute('stroke-width',4);
  t.setAttribute('paint-order','stroke');t.setAttribute('font-family','Arial,Helvetica,sans-serif');
  t.textContent = fin(temp) ? nf(temp) : '–';
}

// ── Kaartkaarten ───────────────────────────────────────────────────────────
function kaartTitel(param, dag) {
  if(jaarKaart(param))return {naam:'Jaarwisseling · 00:00',datum:'vr 1 jan 2027',sub:'NL'};
  if(PARAMS[param].uur)return {naam:tijd(dag),datum:fmtDag(new Date(dag),{weekday:'short',day:'numeric',month:'short'})};
  const p = PARAMS[param];
  if (p.nacht && !perDeel(param)) {
    const n = nachtNa(dag), volgend = n?localDay(Date.parse(n.eind)):plusDag(dag);
    const naam = dag === S.vandaag ? 'Vannacht' : 'Nacht naar ' + fmtDag(volgend, { weekday: 'long' });
    return { naam, datum: fmtDag(dag, { weekday: 'short', day: 'numeric' }) + ' → ' + fmtDag(volgend, { weekday: 'short', day: 'numeric', month: 'short' }), sub:n?[n.start,n.eind].map(t=>tijd(t).split(' ')[0]).join('–'):'' };
  }
  const naam = dag === S.vandaag ? 'Vandaag' : dag === plusDag(S.vandaag) ? 'Morgen' : fmtDag(dag, { weekday: 'long' });
  return { naam, datum: fmtDag(dag, { day: 'numeric', month: 'short' }) };
}
function bouwKaart(param, dag, groot) {
  const p = PARAMS[param], card = el('div', 'sm-card mini-kaart');
  card.dataset.dag = dag;
  if (dag === S.vandaag) card.classList.add('is-today');
  const kop = kaartTitel(param, dag);
  const head = el('div', 'sm-head mini-header'); head.append(el('span', 'sm-dag mini-dag-naam', kop.naam), el('span', 'sm-datum mini-dag-datum', kop.datum + (kop.sub ? ' · ' + kop.sub : '')));
  const body = el('div', 'sm-body');
  if(!p.temperatuur&&!p.schaal)body.appendChild(basemapSvg());
  const canvas = document.createElement('canvas'); body.appendChild(canvas);
  const over = svgEl('svg', { viewBox: '0 0 800 1100', class: 'over', 'aria-hidden': 'true' }, body);
  card.append(head, body);
  const ext = el('div', 'sm-ext'); card.append(ext);
  if(!groot){
    const open=el('button','open-map');
    open.setAttribute('aria-label','Vergroot '+kop.naam+' '+kop.datum);
    open.onclick=()=>openDialoog(dag);
    body.append(open);
  }
  vulKaart(card, canvas, over, ext, param, dag);
  return card;
}
function vulKaart(card, canvas, over, ext, param, dag) {
  const p = PARAMS[param];
  // veld
  const cf = celFunctie(param, dag);
  if(p.temperatuur||p.schaal){
    card.classList.add('temperatuurkaart');
    let raster=null;
    if(cf)raster=p.schaal?TK.model(R,cf,0,param==='sneeuwkans'?100:2000):TK.model(R,cf);
    else if(p.bron==='dwd')raster=TK.stations(KAART.map(st=>({x:st.x,y:st.y,v:waarde(param,dag,st)?.v})));
    over.setAttribute('viewBox','0 42 800 970');
    over=TK.teken(over,raster,{isothermen:!!p.temperatuur,schaal:p.schaal});
  }else{
    if(cf&&param==='zicht')veldNaarCanvas(canvas,cf,ZICHT_KLEUR.map((kleur,i)=>[i,kleur]));
    else canvas.width=canvas.height=1;
    svgEl('path',{d:buitenPath,class:'base-grens'},over);
  }
  const e=extremen(param,dag,cf);
  const rooster=roosterExtremen(param,cf);
  const aantal=tekenStations(over,param,dag,e,rooster,cf);
  // tags
  const d = txDag(dag), n = nachtNa(dag);
  const tags = [];
  if(jaarKaart(param)){
    if(!aantal)tags.push(['nb','Geen gegevens exact om 00:00']);
  }else if(perDeel(param)){
    if(!aantal)tags.push(['nb','Dagdeel niet beschikbaar']);
    else if(cf?.onvolledig)tags.push(['warn','Onvolledig dagdeel']);
  }else if (p.bron === 'eigen' || p.bron === 'mix') {
    if (!aantal) tags.push(['nb', 'Geen Weerlab-MOS-verwachting voor deze ' + (p.nacht ? 'nacht' : 'dag')]);
    else if ((param === 'tx' || param === 'weerbeeld') && heeftMeting(d)) tags.push(['warn', 'Deels gemeten: tot ' + new Date(d.gemeten_tot_utc).toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })]);
    else if ((p.soort === 'wind' || p.soort === 'stoot') && S.dagdeel !== 'dag') { const per = windPerioden(dag).find(x => x.dagdeel === S.dagdeel); if (!per) tags.push(['nb', 'Dagdeel niet beschikbaar']); }
  } else if (!aantal) tags.push(['nb', 'Geen DWD-waarde voor deze dag']);
  if(aantal && p.bron==='dwd' && dag===S.vandaag && ['rr','sq','neff','gevoel','td','rv'].includes(param))tags.push(['','Mogelijk onvolledige dag']);
  if(aantal && param==='zicht' && D.zicht.tijdMs.filter(t=>localDay(t)===dag).length<(middernacht(plusDag(dag))-middernacht(dag))/3600000)tags.push(['','Deel van de dag']);
  if(aantal && ['bft','stoot'].includes(param)&&S.dagdeel==='dag'&&windPerioden(dag).length<4)tags.push(['','Deel van de dag']);
  for (const [cls, txt] of tags) { const t = el('span', 'sm-tag ' + cls, txt); card.querySelector('.sm-body').append(t); }
  if (!aantal) card.classList.add('geen-data');
  // extremen
  if(rooster){
    toonRooster(ext,param,rooster);
    const stations=el('div','stationsregel');
    stations.append(el('span','','Stations'));
    for(const {k,r,lijst} of selectie(param,e)){
      const val=el('span',k,r.st.naam+(lijst.length>1?' +'+(lijst.length-1):'')+' '+getal(p,r.v)+' '+p.eenheid);
      val.title=lijst.map(x=>x.st.naam).join(', ');
      stations.append(val);
    }
    if(!e.verschil)stations.append(el('span','',e.n?getal(p,e.laag.v)+' '+p.eenheid+' op '+e.n+' stations':'Geen gegevens'));
    ext.append(stations);
  }else samenvatting(ext,param,dag,e);
}

// ── Landelijke extremen ────────────────────────────────────────────────────
function extremen(param, dag, veld) {
  const p = PARAMS[param];
  const rows = [];
  for (const st of stationsVoor(param)) { const w = veld===undefined?waarde(param,dag,st):kaartWaarde(param,dag,st,veld); if (w) rows.push({ st, ...w }); }
  const uit = { n: rows.length, rows };
  if (!rows.length) return uit;
  const sorted = [...rows].sort((a, b) => b.v - a.v);
  uit.hoog = sorted[0]; uit.laag = sorted[sorted.length - 1];
  uit.hoogAlle = sorted.filter(r => r.v === uit.hoog.v); uit.laagAlle = sorted.filter(r => r.v === uit.laag.v);
  uit.gem = rows.reduce((s, r) => s + r.v, 0) / rows.length;
  uit.verschil = uit.hoog.v - uit.laag.v;
  if (p.soort === 'temp' || p.soort === 'weerbeeld') {
    uit.vorst = rows.filter(r => r.v < 0).length; uit.ijsdag = rows.filter(r => r.v < 0).length;
    uit.zomers = rows.filter(r => r.v >= 25).length; uit.tropisch = rows.filter(r => r.v >= 30).length;
    uit.strengeVorst = rows.filter(r => r.v <= -10).length; uit.matigeVorst = rows.filter(r => r.v <= -5).length;
  }
  if (p.soort === 'wind' || p.soort === 'stoot') {
    const land = rows.filter(r => !WIND_KUST.has(r.st.naam)), zee = rows.filter(r => WIND_KUST.has(r.st.naam));
    const mm = a => a.length ? [Math.min(...a.map(r => r.v)), Math.max(...a.map(r => r.v))] : null;
    uit.land = mm(land); uit.zee = mm(zee);
    uit.landMax = land.length ? land.reduce((a, b) => b.v > a.v ? b : a) : null;
    uit.zeeMax = zee.length ? zee.reduce((a, b) => b.v > a.v ? b : a) : null;
    const stoten = rows.filter(r => fin(p.soort === 'stoot' ? r.v : r.stoot)).map(r => ({ st: r.st, v: p.soort === 'stoot' ? r.v : r.stoot, dagdeel: r.dagdeel }));
    uit.stoot = stoten.length ? stoten.reduce((a, b) => b.v > a.v ? b : a) : null;
  }
  if (param === 'rr' || param === 'neerslagsom') { uit.droog = rows.filter(r => r.v < 0.1).length; uit.nat = rows.filter(r => r.v >= 0.1).length; }
  if (param === 'zicht') { uit.mist = rows.filter(r => r.v <= 2).length; uit.dicht = rows.filter(r => r.v <= 0).length; }
  return uit;
}
const dagdeelNaam = { nacht: 'nacht', ochtend: 'ochtend', middag: 'middag', avond: 'avond' };
function vulExtremen(ext, param, dag, e=extremen(param,dag)) {
  const p = PARAMS[param];
  ext.replaceChildren();
  const rij = (cls, naam, val, valCls, titel) => {
    const i = el('i', cls), n = el('span', 'naam'), v = el('span', 'val ' + (valCls || ''));
    n.innerHTML = naam; v.textContent = val; if (titel) ext.title = titel;
    ext.append(i, n, v);
  };
  const slot = (lijst, label) => lijst.length > 1 ? `${lijst[0].st.naam} <small>+${lijst.length - 1}</small>` : lijst[0].st.naam;
  if (!e.n) { ext.append(el('span', 'leeg', 'Geen landelijke extremen beschikbaar')); return; }
  const f = v => nf(v, 1);
  switch (p.soort) {
    case 'weerbeeld': case 'temp': {
      rij('hoog', slot(e.hoogAlle), f(e.hoog.v) + ' °C', 'hoog');
      rij('laag', slot(e.laagAlle), f(e.laag.v) + ' °C', 'laag');
      const r3 = el('div', 'rij3');
      let extra = '';
      if(perDeel(param)||p.uur||p.bron==='dwd')extra='Gemiddeld <b>'+f(e.gem)+' °C</b>';
      else if (p.nacht || param === 'tn' || param === 't10') extra = (param === 't10' ? 'Vorst aan de grond ' : 'Vorst ') + `<b>${e.vorst} van ${e.n}</b>`;
      else if (e.ijsdag) extra = `IJsdag <b>${e.ijsdag} van ${e.n}</b>`;
      else if (e.tropisch) extra = `Tropisch <b>${e.tropisch}</b> · zomers <b>${e.zomers}</b>`;
      else if (e.zomers) extra = `Zomers <b>${e.zomers} van ${e.n}</b>`;
      else extra = `Gemiddeld <b>${f(e.gem)} °C</b>`;
      r3.innerHTML = `<span>Verschil <b>${f(e.verschil)} °C</b></span><span>${extra}</span>`;
      ext.append(r3); break;
    }
    case 'wind': {
      rij('land', 'Boven land', e.land ? (e.land[0] === e.land[1] ? e.land[0] : e.land[0] + ' tot ' + e.land[1]) + ' Bft' : '–');
      rij('zee', 'Aan zee', e.zee ? (e.zee[0] === e.zee[1] ? e.zee[0] : e.zee[0] + ' tot ' + e.zee[1]) + ' Bft' : '–');
      const r3 = el('div', 'rij3');
      r3.innerHTML = `<span>Meeste wind <b>${e.hoog.st.naam} ${e.hoog.v} Bft</b></span><span>Stoot <b>${e.stoot ? Math.round(e.stoot.v) + ' km/u' : '–'}</b></span>`;
      ext.append(r3); break;
    }
    case 'stoot': {
      rij('hoog', `${e.hoog.st.naam} <small>${dagdeelNaam[e.hoog.dagdeel] || ''}</small>`, Math.round(e.hoog.v) + ' km/u', 'hoog');
      rij('land', 'Boven land', e.landMax ? `${Math.round(e.landMax.v)} km/u` : '–');
      const r3 = el('div', 'rij3');
      r3.innerHTML = `<span>Aan zee <b>${e.zeeMax ? e.zeeMax.st.naam + ' ' + Math.round(e.zeeMax.v) + ' km/u' : '–'}</b></span><span>${e.hoog.v >= 75 ? '<b style="color:#e07000">Zware windstoten</b>' : ''}</span>`;
      ext.append(r3); break;
    }
    case 'zicht': {
      const kl = ['< 200 m', '200–500 m', '500–1000 m', '1–3 km', '> 3 km'];
      rij('laag', slot(e.laagAlle) + (e.laag.uur ? ` <small>${new Date(e.laag.uur).toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })}</small>` : ''), kl[e.laag.v], 'laag');
      rij('neutraal', 'Beste zicht', kl[e.hoog.v]);
      const r3 = el('div', 'rij3'); r3.innerHTML = `<span>Mist (&lt; 1 km) <b>${e.mist} van ${e.n}</b></span><span>Dichte mist <b>${e.dicht}</b></span>`; ext.append(r3); break;
    }
    case 'getal': {
      const u = p.eenheid === '%' ? ' %' : ' ' + p.eenheid;
      if (param === 'rr' || param === 'neerslagsom') {
        rij('hoog', 'Natste ' + slot(e.hoogAlle), nf(e.hoog.v, 1) + ' mm', 'hoog');
        rij('laag', e.droog ? `Droog <small>${e.droog} van ${e.n} stations</small>` : 'Droogste ' + slot(e.laagAlle), e.droog ? '' : nf(e.laag.v, 1) + ' mm', 'laag');
        const r3 = el('div', 'rij3'); r3.innerHTML = `<span>Gemiddeld <b>${nf(e.gem, 1)} mm</b></span><span>Nat <b>${e.nat} van ${e.n}</b></span>`; ext.append(r3);
      } else {
        rij('hoog', slot(e.hoogAlle), nf(e.hoog.v, p.dec) + u, 'hoog');
        rij('laag', slot(e.laagAlle), nf(e.laag.v, p.dec) + u, 'laag');
        const r3 = el('div', 'rij3'); r3.innerHTML = `<span>Verschil <b>${nf(e.verschil, p.dec)}${u}</b></span><span>Gemiddeld <b>${nf(e.gem, p.dec)}${u}</b></span>`; ext.append(r3);
      }
      break;
    }
  }
}

// ── Raster van minikaarten ───────────────────────────────────────────────
const klassen=['<200 m','200–500 m','500–1000 m','1–3 km','>3 km'];
const tijd=t=>new Date(t).toLocaleTimeString('nl-NL',{timeZone:TZ,hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
const datum=t=>fmtDag(new Date(t),{day:'numeric',month:'short'})+' '+tijd(t);
function middernacht(dag){
  const basis=Date.parse(dag+'T00:00:00Z');
  const uurNL=Number(new Date(basis).toLocaleTimeString('nl-NL',{hour:'2-digit',timeZone:TZ}));
  return basis-uurNL*3600000;
}
// Scan alleen de geldige Nederlandse modelcellen, vóór kleurinterpolatie en afronding.
function roosterExtremen(param,cf){
  if(!cf||!R)return null;
  const namen=D[param]?.plaats||D.nacht?.plaats||D.zicht?.plaats;
  let laag=Infinity,hoog=-Infinity,n=0;
  const minima=[],maxima=[];
  for(let c=0;c<R.iy.length;c++){
    const v=cf(c);
    if(!fin(v)||(!PARAMS[param].schaal&&(param==='zicht'?v<0||v>4:v< -90||v>65)))continue;
    n++;
    if(v<laag){laag=v;minima.length=0}
    if(v>hoog){hoog=v;maxima.length=0}
    if(v===laag)minima.push(c);
    if(v===hoog)maxima.push(c);
  }
  if(!n)return null;
  function punt(k,v,cellen){
    const cel=cellen[0],lat=R.lat0+R.iy[cel]*R.dlat,lon=R.lon0+R.ix[cel]*R.dlon;
    const naam=namen?.[cel]||lat.toFixed(2)+'° N '+lon.toFixed(2)+'° O';
    return {k,v,cellen,st:{cel,naam,x:lonToX(lon),y:latToY(lat),lat,lon}};
  }
  const punten=[punt('laag',laag,minima)];
  if(param!=='zicht'&&laag!==hoog)punten.push(punt('hoog',hoog,maxima));
  return {punten,n,gelijk:laag===hoog};
}
function toonRooster(box,param,rooster,detail=false){
  const p=PARAMS[param];
  for(const {k,v,st,cellen} of rooster.punten){
    const label=rooster.gelijk?'Alle geldige punten':(k==='laag'?'Laagste':'Hoogste')+' · bij '+st.naam;
    const naam=el('span','naam',label);
    if(!rooster.gelijk&&cellen.length>1)naam.append(el('small','',' +'+(cellen.length-1)));
    naam.title=rooster.gelijk?rooster.n+' roosterpunten':st.lat.toFixed(3)+'° N, '+st.lon.toFixed(3)+'° O · '+cellen.length+' roosterpunt(en)';
    box.append(el('i',rooster.gelijk?'neutraal':k),naam,el('span','val '+(rooster.gelijk?'':k),getal(p,v)+' '+p.eenheid));
    if(detail&&!rooster.gelijk){
      const namen=D[param]?.plaats||D.nacht?.plaats||D.zicht?.plaats;
      const plaatsen=[...new Set(cellen.map(c=>namen?.[c]).filter(Boolean))];
      if(plaatsen.length>7){
        const lijst=el('details','leeg');
        lijst.append(el('summary','',naam.title),el('p','',plaatsen.join(', ')));
        box.append(lijst);
      }else box.append(el('span','leeg',naam.title+(cellen.length>1?' · '+plaatsen.join(', '):'')));
    }
  }
  if(rooster.n<R.iy.length)box.append(el('span','leeg',rooster.n+' van '+R.iy.length+' geldige roosterpunten'));
}

function selectie(param,e){
  if(e.n<2 || !e.verschil)return [];
  const kanten=param==='zicht'?['laag']:['rr','kans','sneeuw','bft','stoot'].includes(param)?['hoog']:['laag','hoog'];
  return kanten.map(k=>{
    const lijst=e[k+'Alle'];
    const r=lijst.find(r=>KAART.some(s=>s.knmi===r.st.knmi))||lijst[0];
    return {k,r,lijst};
  });
}
function getal(p,v){return p.soort==='zicht'?klassen[v]:nf(v,p.dec)}
function samenvatting(box,param,dag,e){
  const p=PARAMS[param], set=selectie(param,e);
  const meer=stationsVoor(param).length;
  const eenheid=p.eenheid?' '+p.eenheid:'';
  const tekst=v=>getal(p,v)+eenheid;
  if(!set.length){
    const volledig=e.n===meer;
    let msg=e.n?'Gelijk op '+e.n+' stations · '+tekst(e.laag.v):'Geen geldige stationswaarden';
    if(e.n===1)msg=e.laag.st.naam+' · '+tekst(e.laag.v)+' · één station';
    if(param==='rr'&&volledig&&e.n>=15&&e.hoog.v===0&&dag>S.vandaag&&dag<Object.keys(D.dwd.data).sort().at(-1))msg='Overal droog';
    box.append(el('span','leeg',msg));return;
  }
  for(const {k,r,lijst} of set){
    const naam=el('span','naam',(k==='laag'?'Laagste':'Hoogste')+' · '+r.st.naam);
    if(lijst.length>1)naam.append(el('small','', '+'+(lijst.length-1)));
    naam.title=lijst.map(x=>x.st.naam).join(', ');
    box.append(el('i',k),naam,el('span','val '+k,tekst(r.v)));
  }
  if(set.length===1)box.append(el('span','leeg',e.n+' van '+meer+' stations · Nederland'));
  else if(e.n<meer)box.append(el('span','leeg',e.n+' van '+meer+' stations'));
}
let stationModus=null;
try{stationModus=localStorage.getItem('sm-stations')}catch{}
const modusVoor=id=>stationModus||((PARAMS[id].temperatuur||PARAMS[id].schaal)?'knmi':'referentie');
function heeftRooster(id){
  return PARAMS[id].bron!=='dwd'&&!['bft','stoot'].includes(id);
}
function kaartSelectie(id){
  if(modusVoor(id)!=='knmi'||!heeftRooster(id))return KAART;
  return EXTREEM.map(st=>KAART.find(s=>s.knmi===st.naam)||st);
}
const meter=document.createElement('canvas').getContext('2d');
function tekenStations(svg,param,dag,e,rooster,cf){
  const p=PARAMS[param], rasterkaart=p.temperatuur||p.schaal, set=selectie(param,e), items=new Map();
  const ontbreekt=[];
  for(const st of kaartSelectie(param)){
    const w=kaartWaarde(param,dag,st,cf);
    if(w)items.set(st.knmi,{st,w});
    else ontbreekt.push(st);
  }
  for(const {k,r} of set)items.set(r.st.knmi,{st:items.get(r.st.knmi)?.st||r.st,w:r,k});
  // Deel het label als een station dezelfde modelcel vertegenwoordigt.
  if(rooster&&!rooster.gelijk)for(const punt of rooster.punten){
    const match=[...items.entries()].find(([,item])=>item.st.cel===punt.st.cel);
    const key=match?.[0]||'cel-'+punt.st.cel;
    items.set(key,{st:punt.st,w:punt,k:punt.k,roosterpunt:true,station:match?.[1].st});
  }
  const aantal=items.size;
  if(!aantal)return 0;
  // Teken lege posities pas na de geldige labels. Ze tellen nooit mee als waarden.
  for(const st of ontbreekt)if(!items.has(st.knmi))items.set(st.knmi,{st,w:null});
  const bezet=[], lijnen=svgEl('g',{},svg);
  const wind=param==='bft', chip=param==='weerbeeld';
  const size=rasterkaart?Math.max(30,Math.min(36,Math.ceil(12300/(svg.closest(".sm-body")?.clientWidth||S.breedte||400)))):Math.max(20,Math.min(34,Math.ceil(10000/Math.max(260,svg.closest('.sm-body')?.clientWidth||S.breedte))));
  meter.font='700 '+size+'px Arial';
  for(const {st,w,k,roosterpunt,station} of items.values()){
    const secundair=rooster&&k&&!roosterpunt;
    const icoon=w&&chip&&(!roosterpunt||station),pijl=wind&&w;
    const txt=w?getal(p,w.v):'–', kleur=!w?'#597484':k==='laag'?'#1453a0':k==='hoog'?'#ae342b':'';
    const a=pijl?38:icoon?63:Math.ceil(meter.measureText(txt).width/2)+8;
    const b=pijl?38:icoon?26:size*.6+3;
    const x0=st.x,y0=st.y-(rasterkaart||pijl||icoon?0:b+5);
    let x,y;
    // Zoek de dichtstbijzijnde vrije plek, met de stip op de echte positie.
    zoek:for(let radius=0;radius<1400;radius+=7){
      for(let i=0;i<16;i++){
        x=x0+radius*Math.sin(i*Math.PI/8);y=y0-radius*Math.cos(i*Math.PI/8);
        if(x<a+2||x>798-a||y<b+2||y>1098-b)continue;
        if(rasterkaart&&TK.raaktLegenda(x-a,y-b))continue;
        if(bezet.some(q=>Math.abs(x-q.x)<a+q.a+2&&Math.abs(y-q.y)<b+q.b+2))continue;
        if(!rasterkaart&&[...items.values()].some(q=>q.st!==st&&Math.abs(x-q.st.x)<a+2&&Math.abs(y-q.st.y)<b+2))continue;
        break zoek;
      }
    }
    bezet.push({x,y,a,b});
    const g=svgEl('g',w?{'data-value':w.v,'data-extreem':secundair?'':k||''}:{'data-missing':'true'},svg);
    if(roosterpunt)g.dataset.cel=st.cel;
    if(!roosterpunt||station)g.dataset.station=(station||st).naam;
    if(secundair)g.dataset.stationExtreem=k;
    svgEl('title',{},g).textContent=st.naam+' · '+(w?txt+' '+p.eenheid:'Geen waarde in deze bron');
    const verschoven=Math.hypot(x-x0,y-y0)>1;
    if((w||!rasterkaart)&&verschoven&&(!rasterkaart||Math.hypot(x-x0,y-y0)>b))svgEl('line',{x1:st.x,y1:st.y,x2:x,y2:y,stroke:rasterkaart?'#000':kleur||'#394957','stroke-width':1.6},lijnen);
    if(!rasterkaart&&(verschoven||!(pijl||icoon)))svgEl('circle',{cx:st.x,cy:st.y,r:2.4,fill:kleur||'#1a1a1a'},lijnen);
    if(!w){
      if(rasterkaart)continue;
      svgEl('text',{x,y:y+size*.35,'text-anchor':'middle','font-size':size,'font-weight':600,fill:kleur,'paint-order':'stroke',stroke:'white','stroke-width':3},g).textContent=txt;
      continue;
    }
    if(rasterkaart&&!icoon){
      svgEl('text',{x,y:y+size*.35,'text-anchor':'middle','font-family':'Arial,Helvetica,sans-serif','font-size':size,'font-weight':700,fill:'#000','paint-order':'stroke',stroke:'#fff','stroke-width':size*.19,'stroke-linejoin':'round'},g).textContent=txt;
      continue;
    }
    if(icoon||wind){
      if(wind)tekenWind(g,{x,y},w,false);
      else tekenWeerbeeld(g,{...st,x,y},weerCode(dag,station||st),w.v);
      if(k&&!rasterkaart)svgEl('rect',{x:x-a+2,y:y-b+2,width:2*a-4,height:2*b-4,rx:wind?36:9,fill:'none',stroke:kleur,'stroke-width':secundair?1:3},g);
      continue;
    }
    const swatch=p.soort==='zicht'?ZICHT_KLEUR[w.v]:p.soort==='temp'?null:kleurUit(p.stops,w.v);
    if((k&&!secundair)||swatch)svgEl('rect',{x:x-a+2,y:y-b+1,width:a*2-4,height:b*2-2,rx:7,fill:k?'white':swatch,stroke:secundair?'white':kleur||'white','stroke-width':k&&!secundair?2.5:1.6},g);
    const fill=(secundair&&swatch?'':kleur)||(swatch&&donker(rgbArr(swatch))?'white':w.v<0?'#123e79':'#1a1a1a');
    svgEl('text',{x,y:y+size*.35,'text-anchor':'middle','font-family':'Arial,sans-serif','font-size':size,'font-weight':700,fill,'paint-order':'stroke',stroke:swatch||(k&&!secundair)?'none':'white','stroke-width':4,'stroke-linejoin':'round'},g).textContent=txt;
  }
  return aantal;
}
const tegenhanger={tn:'dwdtn',tx:'dwdtx',t10:'dwdt5',dwdtn:'tn',dwdtx:'tx',dwdt5:'t10',neerslagsom:'rr',rr:'neerslagsom',sneeuwkans:'sneeuw',sneeuw:'sneeuwkans'};
const laatsteKaart={eigen:modelKaarten.eigen[0],dwd:modelKaarten.dwd[0]};
const kaartNamen={grasuur:'Uur · 10 cm',gevoel:'Gevoelstemperatuur',bft:'Windkracht',rr:'Neerslagsom',rv:'Vochtigheid'};
const details={tn:'demo_wgt_grondtemp.html?laag=tn',t10:'demo_wgt_grondtemp.html',grasuur:'demo_wgt_grondtemp.html',tx:'demo_wgt_tx.html',uur:'demo_wgt_tx.html',bft:'wind_mos.html',stoot:'wind_mos.html',zicht:'demo_zicht_mos.html'};
function huidig(){
  const key=location.hash.slice(1);
  return Object.values(modelKaarten).some(kaarten=>kaarten.includes(key)) ? key : modelKaarten.eigen[0];
}
function ga(id){
  const tab=tabVoor(id);
  if(parent!==window && parent.location.pathname.includes('beta_temperaturen'))parent.location.hash=tab;
  else location.hash=id;
}
window.addEventListener('hashchange',toonPagina);
$('controle').onclick=ev=>{if(parent!==window){ev.preventDefault();parent.location.hash='mos'}};
function knop(box,naam,actief,klik){
  const b=el('button','',naam);b.onclick=klik;
  b.setAttribute('aria-pressed',String(actief));box.append(b);return b;
}
function toonModel(bron){
  document.querySelector('.sm-title').textContent=titels[bron];
  document.title=titels[bron]+' · Weerlab';
  for(const b of $('modellen').querySelectorAll('button')){
    const model=b.dataset.model;
    b.setAttribute('aria-pressed',String(model===bron));
    b.onclick=()=>{
      if(model===bron)return;
      if(isOverzicht(model))ga(model);
      else if(isOverzicht(bron))ga(laatsteKaart[model]);
      else ga(tegenhanger[S.param]||laatsteKaart[model]);
    };
  }
}
function bouwMenu(){
  const bron=modelVoor(S.param);
  laatsteKaart[bron]=S.param;
  toonModel(bron);
  const m=$('menu'),compact=$('parameter-select'),dd=$('dagdelen');
  const focusKaart=m.contains(document.activeElement);
  m.replaceChildren();compact.replaceChildren();dd.replaceChildren();
  for(const id of modelKaarten[bron]){
    const label=kaartNamen[id]||PARAMS[id].naam;
    const actief=id===S.param;
    const b=knop(m,label,actief,()=>ga(id));
    b.dataset.param=id;
    compact.add(new Option(label,id,false,actief));
    if(actief&&focusKaart)b.focus({preventScroll:true});
  }
  compact.onchange=()=>ga(compact.value);
  $('detail').hidden=!details[S.param];$('detail').href=details[S.param]||'#';
  dd.hidden=!basisKnop[S.param]&&!['bft','stoot'].includes(S.param);
  const delen=[...(S.param==='tx'?txDelen:DAGDELEN.map(([id])=>id))];
  if(jaarBeschikbaar(S.param))delen.splice(delen.indexOf(S.param==='tx'?'twaalf':'ochtend')+1,0,'jaarwisseling');
  if(!dd.hidden)for(const id of delen)knop(dd,deelNaam(S.param,id),id===S.dagdeel,()=>{S.dagdeel=id;kiesParam(S.param)});
  $('uren').hidden=!PARAMS[S.param].uur;
  document.querySelector('.sm-tijd').hidden=dd.hidden&&$('uren').hidden;
  if(!dd.hidden){
    const actief=dd.querySelector('[aria-pressed=true]');
    if(actief)dd.scrollLeft=actief.offsetLeft-(dd.clientWidth-actief.offsetWidth)/2;
  }
}
const lopend=new Map();
function eenmaal(key,fn){
  if(!lopend.has(key))lopend.set(key,fn().finally(()=>lopend.delete(key)));
  return lopend.get(key);
}
async function laadUren(id){
  if(D[id])return;
  return eenmaal(id,async()=>{
    const gras=id==='grasuur';
    const j=await json(WGT+(gras?'wgt_latest.json':'wgt_tx_latest.json'));
    if(!roosterGelijk(j.rooster,R))throw Error('Uurrooster wijkt af');
    D[id]={plaats:j.statisch?.plaats,lucht:gras?i2(j.velden.t2):null,tijden:j.tijden,tijdMs:j.tijden.map(Date.parse),t2:i2(j.velden[gras?'t10':'t2']),C:R.iy.length,analyse_utc:j.analyse_utc,gemaakt_utc:j.gemaakt_utc};
  });
}
async function laadJaarwind(){
  if(D.jaarwind)return;
  return eenmaal('jaarwind',async()=>{D.jaarwind=await json(DATA+'mosmix_uurlijks_nl.json')});
}
function uurVeld(id,t){
  const u=D[id],i=u.tijden.indexOf(t);
  return c=>v16(u.t2[i*u.C+c]);
}
function heeftKaartwaarden(id,dag){
  if(heeftRooster(id)){
    const cel=celFunctie(id,dag);
    return cel && R && R.iy.some((_,i)=>fin(cel(i)));
  }
  const stations=PARAMS[id].bron==='dwd'?KAART:stationsVoor(id);
  return stations.some(st=>waarde(id,dag,st)!==null);
}
function kaartDagen(){
  const id=S.param;
  if(jaarKaart(id))return [JAARDAG];
  if(PARAMS[id].uur)return D[id].tijden.slice(S.begin,S.begin+UREN_PER_PAGINA);
  // DWD dateert ochtendminima op de einddatum. Na de ochtend geen oude dag-1-waarden tonen.
  const morgen=['dwdt5','dwdtn','gevoel','td'].includes(id)&&Date.now()>=Date.parse(S.vandaag+'T09:00:00Z');
  const dagen=morgen?dagenVanaf(plusDag(S.vandaag)):S.dagen;
  // De laatste nacht of het gekozen dagdeel kan eerder eindigen dan de dagreeks.
  return dagen.slice(0,1+dagen.findLastIndex(dag=>heeftKaartwaarden(id,dag)));
}
function uurKeuze(){
  const u=D[S.param], box=$('uren');box.replaceChildren();
  const stap=n=>{S.begin=Math.min(u.tijden.length-1,Math.max(0,S.begin+n));renderGrid()};
  knop(box,'← 9 uur',false,()=>stap(-UREN_PER_PAGINA)).disabled=S.begin===0;
  const sel=el('select');sel.setAttribute('aria-label','Vanaf tijdstip');
  u.tijden.forEach((t,i)=>sel.add(new Option(datum(t),i,false,i===S.begin)));
  sel.onchange=()=>{S.begin=Number(sel.value);renderGrid()};box.append(sel);
  knop(box,'9 uur →',false,()=>stap(UREN_PER_PAGINA)).disabled=S.begin+UREN_PER_PAGINA>=u.tijden.length;
}
let generatie=0,keuze=0;
async function kiesParam(id){
  const n=++keuze;++generatie;
  if(id!==S.param && !(basisKnop[id]&&basisKnop[S.param]) &&
     !(['bft','stoot'].includes(id)&&['bft','stoot'].includes(S.param)))S.dagdeel='dag';
  if(S.dagdeel==='jaarwisseling'&&!jaarBeschikbaar(id))S.dagdeel='dag';
  if(id!=='tx'&&S.dagdeel==='twaalf')S.dagdeel='ochtend';
  S.param=id;bouwMenu();
  const deelTemp=perDeel(id)&&id!=='neerslagsom';
  const grid=$('grid');grid.setAttribute('aria-busy','true');
  if((deelTemp&&!D.uur)||(jaarWind(id)&&!D.jaarwind)||(PARAMS[id].uur&&!D[id])||(id==='zicht'&&!D.zicht)){status('','Gegevens laden…');$('sub').replaceChildren();grid.replaceChildren(...Array.from({length:PARAMS[id].uur?UREN_PER_PAGINA:MAX_DAGEN},()=>el('div','skelet')))}
  try{
    if(deelTemp)await laadUren('uur');
    if(jaarWind(id))await laadJaarwind();
    if(id==='zicht'&&!D.zicht)await eenmaal('zicht',laadZicht);
    if(PARAMS[id].uur){
      await laadUren(id);
      if(n!==keuze)return;
      S.begin=Math.max(0,D[id].tijdMs.findLastIndex(t=>t<=Date.now()));
    }
    if(n!==keuze)return;
    renderGrid();renderStations();renderVandaag();
  }catch(err){
    if(n===keuze){grid.replaceChildren(el('p','',err.message));status('fout','Laden mislukt');console.error(err)}
  }finally{if(n===keuze)grid.setAttribute('aria-busy','false')}
}
let laatsteBreedte=innerWidth,resizeTimer;
window.addEventListener('resize',()=>{
  if(innerWidth===laatsteBreedte)return;
  laatsteBreedte=innerWidth;clearTimeout(resizeTimer);
  resizeTimer=setTimeout(()=>{if(D.dwd&&S.dagen.length)renderGrid()},160);
});
function renderGrid(){
  const grid=$('grid'),id=S.param,p=PARAMS[id],nr=++generatie;
  if(isOverzicht(huidig())||(p.uur&&!D[id]))return;
  if(p.uur)uurKeuze();
  const dagen=kaartDagen();
  S.kaartDagen=dagen;
  if(!p.uur && dagen.length && !dagen.includes(S.gekozen))S.gekozen=dagen[0];
  renderSub();
  $('landelijk').hidden=!dagen.length;
  if($('landelijk').open)renderTabel();
  if(!dagen.length){
    grid.replaceChildren(el('p','sm-leeg','Geen gegevens voor '+p.naam.toLowerCase()+' in deze modelrun.'));
    return;
  }
  const vakken=dagen.map(()=>el('div','skelet'));
  grid.replaceChildren(...vakken);S.breedte=vakken[0]?.clientWidth||400;
  let i=0;
  function stap(){
    if(nr!==generatie||i>=dagen.length)return;
    const card=bouwKaart(id,dagen[i]);
    vakken[i++].replaceWith(card);requestAnimationFrame(stap);
  }
  stap();
}
let lijnstand='provincies';
try{lijnstand=localStorage.getItem('wl-temp-lijnen')||'provincies'}catch{}
function renderSub(){
  const id=S.param,p=PARAMS[id],sub=$('sub'),leg=el('div','sm-legend');
  const bron=jaarWind(id)?D.jaarwind:perDeel(id)&&!p.schaal?D.uur:p.schaal?D.neerslag:p.uur?D[id]:p.bron==='dwd'?D.dwd:p.nacht?D.nacht:id==='zicht'?D.zicht:['stoot','bft'].includes(id)?D.wind:D.tx;
  const run=bron?.analyse_utc||bron?.run;
  const oud=leeftijdU(bron?.gemaakt_utc||run)>(p.schaal?3:bron===D.wind?30:(bron===D.dwd||bron===D.jaarwind)?12:6);
  if(p.schaal)status(!bron?'fout':oud?'oud':'ok',bron?(oud?'Verouderd · ':'')+'Berekend '+datum(bron.gemaakt_utc):'Geen neerslaggegevens');
  else status(!run?'fout':oud?'oud':'ok',run?(oud?'Verouderd · ':'')+'Run '+datum(run)+(bron.gemaakt_utc?' · berekend '+datum(bron.gemaakt_utc):'')+(id==='weerbeeld'?' · DWD '+datum(D.dwd.run):''):'Geen run');
  sub.replaceChildren(el('strong','',((jaarKaart(id)&&p.temperatuur)||ochtendTijd(id)?'Temperatuur':p.naam)+' '+p.eenheid),el('span','',uitleg(id)));
  const stops=id==='zicht'?klassen.map((k,i)=>[k,ZICHT_KLEUR[i]]):id==='bft'?BFT_KLEUR.map((c,i)=>[i,c]):p.stops;
  for(const [v,c] of stops||[]){
    const s=el('span','',String(v).replace('.',',')),i=el('i');i.style.background=c;s.prepend(i);leg.append(s);
  }
  if(p.schaal)document.body.dataset.kaartlijnen='provincies';
  else if(!p.temperatuur)sub.append(leg);
  else{
    const lijnen=el('select','lijnkeuze');
    lijnen.setAttribute('aria-label','Kaartlijnen');
    lijnen.append(new Option('Provincies + isothermen','alle'),new Option('Alleen provincies','provincies'),new Option('Alleen isothermen','isothermen'),new Option('Alleen kust en landsgrens','kust'));
    lijnen.value=lijnstand;
    document.body.dataset.kaartlijnen=lijnstand;
    lijnen.onchange=()=>{
      document.body.dataset.kaartlijnen=lijnstand=lijnen.value;
      try{localStorage.setItem('wl-temp-lijnen',lijnstand)}catch{}
    };
    sub.append(lijnen);
  }
  if(heeftRooster(id)){
    const lijst=el('select','stationkeuze');
    lijst.setAttribute('aria-label','Stationsselectie');
    lijst.append(new Option('Minikaarten · 31 posities','referentie'),new Option('KNMI · 34 stations','knmi'));
    lijst.value=modusVoor(id);
    lijst.onchange=()=>{
      stationModus=lijst.value;
      try{localStorage.setItem('sm-stations',stationModus)}catch{}
      renderGrid();
    };
    sub.append(lijst);
  }
  if(!p.temperatuur&&!p.schaal&&p.bron!=='dwd'&&(!heeftRooster(id)||modusVoor(id)==='referentie'))sub.append(el('span','sm-note','Grijs streepje = geen waarde'));
  if(p.bron!=='dwd'&&!['bft','stoot'].includes(id))sub.append(el('span','sm-note',(p.temperatuur||p.schaal?'Roosterextremen (':'Omlijnd · roosterextremen (')+(R?.resolutie_km||5)+' km)'));
  const bronInfo=el('details','broninfo');
  bronInfo.append(el('summary','','Stations en bron'),el('p','',
    (p.schaal?'':p.temperatuur?'Alleen beschikbare temperaturen worden getoond. ':'De basis volgt de 31 posities van de DWD-minikaarten. Een grijs streepje betekent dat de gekozen bron hier geen waarde levert. Voor roosterkaarten kun je ook alle 34 KNMI-stations kiezen. ')+
    (p.bron==='dwd'?'Nederlandse uitersten over de Nederlandse DWD-stations van dezelfde run. Grensstations buiten Nederland tellen niet mee.':
    ['stoot','bft'].includes(id)?(jaarWind(id)?'Jaarwisseling: DWD MOSMIX-uurwaarden op de 17 stations van Wind-MOS; geen dagdeelcorrectie.':'Wind-MOS levert waarden voor 17 Nederlandse stations.'):'De eerste regels onder de kaart tonen de uitersten van alle geldige Nederlandse roosterpunten. De plaatsnaam verwijst naar de dichtstbijzijnde plaats. De stationsregel vergelijkt de modelwaarden bij 34 KNMI-stations.')+
    ' Bij gedeelde uitersten toont de kaart één locatie en vermeldt de strook het aantal overige locaties. Klik op de kaart voor de volledige lijst. Alle tijden zijn Nederlands tenzij UTC is vermeld.'));
  if(!jaarKaart(id)&&!perDeel(id)&&(p.bron==='eigen'||p.bron==='mix')){
    const indicatief=S.kaartDagen.filter(dag=>(id==='tx'||id==='weerbeeld')?txDag(dag)?.buiten_training:p.nacht&&nachtNa(dag)?.buiten_training);
    if(indicatief.length)bronInfo.append(el('p','', 'De verwachting voor '+indicatief.map(dag=>kaartTitel(id,dag).datum).join(', ')+' is indicatief en valt buiten het geverifieerde bereik.'));
  }
  if(id==='neerslagsom'){
    const uren=neerslagDag(S.vandaag)?.radar_uren;
    bronInfo.append(el('p','','Weerlab combineert de neerslag per uur. De weging en correctie per model volgen uit eerdere afwijkingen ten opzichte van KNMI-metingen. Alleen volledige tijdvakken krijgen een som.'+
      (uren?' Vandaag vervangen volledige KNMI-radarmetingen de modelwaarden waar beschikbaar ('+uren+' uur).':'')));
  }
  if(id==='sneeuwkans'){
    bronInfo.append(el('p','','De kans dat op deze plek gedurende de dag sneeuw valt, ook als die direct smelt. Weerlab gebruikt temperatuur, dauwpunt en neerslag en leert uit KNMI-meldingen van sneeuwval. De kans is afgerond op hele procenten. Vanaf dag drie is de uitkomst indicatief en tellen waar beschikbaar 50 ECMWF-scenario’s mee. Sneeuwval in cm staat bij DWD MOSMIX.'));
  }
  sub.append(bronInfo);
}
async function ververs(){
  try{
    // Een storing bij één bron mag de overige reeksen niet laten verouderen.
    const rooster=async(url,decode,oud)=>{
      const j=await json(url);
      if(!roosterGelijk(j.rooster,R))throw Error('Rooster gewijzigd');
      return oud&&j.gemaakt_utc===oud.gemaakt_utc?oud:decode(j);
    };
    const [tx,nacht,wind,o,dwd,neerslag]=await Promise.all([
      rooster(eigen.tx,decodeTX,D.tx).catch(()=>D.tx),rooster(eigen.tn,decodeNacht,D.nacht).catch(()=>D.nacht),
      json(eigen.wind).catch(()=>D.wind),json(DATA+'actueel.json').catch(()=>D.obs),json(DATA+'mosmix_nl.json').catch(()=>D.dwd),
      json(WGT+'wgt_neerslag.json').then(decodeNeerslag).catch(()=>D.neerslag)]);
    const vandaag=localDay(Date.now());
    const nieuw=neerslag?.gemaakt_utc!==D.neerslag?.gemaakt_utc||tx!==D.tx||nacht!==D.nacht||
      wind?.run!==D.wind?.run||dwd.bijgewerkt!==D.dwd.bijgewerkt||dwd.run!==D.dwd.run||vandaag!==S.vandaag;
    if(nieuw){
      if($('dlg').open){if(vandaag!==S.vandaag&&S.dagdeel==='jaarwisseling')$('dlg').close();else return;}
      if(tx!==D.tx)D.uur=null;
      if(wind?.run!==D.wind?.run||dwd.run!==D.dwd.run||dwd.bijgewerkt!==D.dwd.bijgewerkt)D.jaarwind=null;
      if(nacht!==D.nacht){D.grasuur=null;D.zicht=null}
      Object.assign(D,{tx,nacht,wind,dwd,neerslag});bouwStations();if(wind)bouwWindIndex();
      S.vandaag=vandaag;S.dagen=dagenVanaf(vandaag);
      if(!S.dagen.includes(S.gekozen))S.gekozen=vandaag;
      if(isOverzicht(huidig()))return;
      const begin=S.begin;await kiesParam(S.param);
      if(PARAMS[S.param].uur&&D[S.param]&&begin!=null){S.begin=Math.min(begin,D[S.param].tijden.length-1);renderGrid()}
    }else if(!isOverzicht(huidig())&&PARAMS[S.param].schaal&&leeftijdU(D.neerslag?.gemaakt_utc)>3){
      status('oud','Verouderd · berekend '+datum(D.neerslag.gemaakt_utc));
    }
    D.obs=o;renderVandaag();
  }catch(err){status('oud','Verversen mislukt · laatste set behouden')}
}
for (const b of document.querySelectorAll('[data-size]')) b.addEventListener('click', () => { document.body.dataset.size = b.dataset.size; if(D.dwd)renderGrid(); document.querySelectorAll('[data-size]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); try { localStorage.setItem('sm-size', b.dataset.size); } catch (e) { } });
try { const s = localStorage.getItem('sm-size')||'compact'; if (s) { document.body.dataset.size = s; document.querySelectorAll('[data-size]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.size === s))); } } catch (e) { }
$('thema').addEventListener('click', () => { const nu = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = nu; try { localStorage.setItem('weerlab_theme', nu); } catch (e) { } });
window.addEventListener('storage', e => { if (e.key === 'weerlab_theme' && (e.newValue === 'dark' || e.newValue === 'light')) document.documentElement.dataset.theme = e.newValue; });

// ── Meerdaagse tabel ──────────────────────────────────────────────────────
function landWind(dag, stoot) {
  const per = windPerioden(dag); if (!per.length) return null;
  // Representatieve dagwaarde: middag (12–18) voor richting/kracht; stoot = dagmaximum.
  const mid = per.find(x => x.dagdeel === 'middag') || per[per.length - 1];
  const land = [], zee = [], stoten = [], richtingen = [];
  for (const [id, w] of Object.entries(mid.waarden)) { const naam = D.wind.stations[id].naam; (WIND_KUST.has(naam) ? zee : land).push(w.bft); if (fin(w.richting)) richtingen.push(w.richting); }
  for (const p of per) for (const w of Object.values(p.waarden)) if (fin(w.stoot)) stoten.push(w.stoot);
  const mediaan = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  let dd = null; if (richtingen.length) { const sx = richtingen.reduce((s, d) => s + Math.sin(d * Math.PI / 180), 0), cx = richtingen.reduce((s, d) => s + Math.cos(d * Math.PI / 180), 0); dd = (Math.atan2(sx, cx) * 180 / Math.PI + 360) % 360; }
  return { land: mediaan(land), zee: mediaan(zee), landMax: land.length ? Math.max(...land) : null, zeeMax: zee.length ? Math.max(...zee) : null, dd, stoot: stoten.length ? Math.max(...stoten) : null, dagdeel: mid.dagdeel };
}
function dwdLandelijk(dag, veld, fn) { const d = dwdDag(dag); if (!d?.[veld]) return null; const vals = KAART.filter(s => s.nl&&zelfdeRun(s.naam)).map(s => d[veld][s.naam]).filter(fin); return vals.length ? fn(vals) : null; }
const gem = a => a.reduce((s, v) => s + v, 0) / a.length, max = a => Math.max(...a), min = a => Math.min(...a);
$('landelijk').addEventListener('toggle',()=>{if($('landelijk').open)renderTabel()});
function renderTabel() {
  const t = $('dagTabel'), dwd=modelVoor(S.param)==='dwd';
  t.tHead.innerHTML = '<tr><th class="l">Dag</th><th class="l">Datum</th><th class="l">Weer</th><th title="Nachtminimum 2 m (TN-nacht-MOS) van de nacht vóór deze dag · laagste–hoogste station">Min nacht ervoor</th><th title="Dagmaximum 2 m (TX-MOS) · laagste–hoogste station">Max</th>' +
    (dwd?'<th class="dwd-kop" title="DWD MOSMIX · gemiddelde en hoogste stationswaarde">Neerslag mm</th>':'<th title="Weerlab-MOS · gemiddelde en hoogste stationswaarde">Neerslag mm</th>')+
    '<th class="dwd-kop" title="DWD MOSMIX · hoogste kans op meer dan 0,2 mm per etmaal">Neerslagkans DWD</th>'+
    (dwd?'<th class="dwd-kop" title="DWD MOSMIX · hoogste hoeveelheid sneeuw in 24 uur">Sneeuw cm</th>':'<th title="Weerlab-MOS · hoogste sneeuwkans bij de stations">Sneeuwkans</th>')+
    '<th title="Wind-MOS · middag, mediaan boven land">Wind</th><th title="Wind-MOS · middag, mediaan aan zee">Zee</th><th title="Wind-MOS · zwaarste windstoot van de dag">Stoot</th><th class="dwd-kop" title="DWD MOSMIX · gemiddelde zonneschijn">Zon</th></tr>';
  const tb = t.tBodies[0]; tb.replaceChildren();
  for (const dag of (PARAMS[S.param].uur||jaarKaart(S.param))?S.dagen:S.kaartDagen) {
    const tr = el('tr'); tr.dataset.dag = dag;
    if (dag === S.vandaag) tr.classList.add('is-today'); if (dag === S.gekozen) tr.classList.add('is-selected');
    const tx = extremen('tx', dag), tnPrev = extremen('tn', plusDag(dag, -1));
    const code = (() => { const bilt = KAART.find(s => s.naam === 'De Bilt'); const c = bilt && weerCode(dag, bilt); return c; })();
    const w = landWind(dag);
    const cel = (txt, cls) => { const td = el('td', cls, txt); tr.append(td); return td; };
    cel(dag === S.vandaag ? 'Vandaag' : dag === plusDag(S.vandaag) ? 'Morgen' : fmtDag(dag, { weekday: 'long' }), 'l');
    cel(fmtDag(dag, { day: 'numeric', month: 'short' }), 'l');
    const tdW = el('td', 'l'); if (code) { tdW.innerHTML = Icons.icon(code, false, 26) + ' <span class="sm-note">' + code.tekst + '</span>'; tdW.title = 'Symbool De Bilt · DWD MOSMIX'; } else tdW.textContent = '–'; tr.append(tdW);
    const tdMin = cel(tnPrev.n ? `${nf(tnPrev.laag.v)} – ${nf(tnPrev.hoog.v)}` : '–'); if (tnPrev.n && tnPrev.laag.v < 0) tdMin.classList.add('vorst');
    const tdMax = cel(tx.n ? `${nf(tx.laag.v)} – ${nf(tx.hoog.v)}` : '–'); if (tx.n && tx.hoog.v >= 25) tdMax.classList.add('warm'); if (tx.n && tx.hoog.v < 0) tdMax.classList.add('vorst');
    const som=extremen(dwd?'rr':'neerslagsom',dag);
    cel(som.n?nf(som.gem)+' ('+nf(som.hoog.v)+')':'–',dwd?'dwd':'').title='Gemiddeld (hoogste) in mm · '+(dwd?'DWD':'Weerlab-MOS');
    const kans = dwdLandelijk(dag, 'Rd02', max); cel(fin(kans) ? Math.round(kans) + ' %' : '–', 'dwd');
    const sneeuw=extremen(dwd?'sneeuw':'sneeuwkans',dag);
    cel(sneeuw.n?(dwd?nf(sneeuw.hoog.v)+' cm':nf(sneeuw.hoog.v,0)+' %'):'–',dwd?'dwd':'');
    cel(w ? (fin(w.dd) ? kompas8(w.dd) + ' ' : '') + (w.land != null ? w.land + (w.landMax > w.land ? '–' + w.landMax : '') + ' Bft' : '–') : '–');
    cel(w && w.zee != null ? w.zee + (w.zeeMax > w.zee ? '–' + w.zeeMax : '') + ' Bft' : '–');
    const tdS = cel(w && fin(w.stoot) ? Math.round(w.stoot) + ' km/u' : '–'); if (w && w.stoot >= 75) tdS.classList.add('stoot-zwaar');
    const sq = dwdLandelijk(dag, 'SQ', gem); cel(fin(sq) ? nf(sq, 1) + ' u' : '–', 'dwd');
    tr.addEventListener('click', () => kiesDag(dag, true));
    tb.append(tr);
  }
}
function kiesDag(dag, scroll) {
  S.gekozen = dag;
  document.querySelectorAll('#grid .sm-card').forEach(c => c.classList.toggle('is-selected', c.dataset.dag === dag));
  document.querySelectorAll('#dagTabel tbody tr').forEach(r => r.classList.toggle('is-selected', r.dataset.dag === dag));
  renderStations();
  if(scroll&&PARAMS[S.param].uur){const i=D[S.param].tijdMs.findIndex(t=>localDay(t)===dag);if(i>=0){S.begin=i;renderGrid();$('grid').scrollIntoView()}return}
  if (scroll) { const c = document.querySelector(`#grid .sm-card[data-dag="${dag}"]`); if (c) c.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}

// ── Stationstabel per dag ──────────────────────────────────────────────────
function stationKolommen(dwd){return [
  ['naam', 'Station', 'l'], ['prov', 'Prov.', 'l'], ['tnPrev', 'Min nacht ervoor °C'], ['tx', 'Max °C'], ['verschil', 'Verschil °C'], ['t10', 'Min 10 cm °C'],
  ['dd', 'Richting', 'l'], ['bft', 'Bft'], ['stoot', 'Stoot km/u'], dwd?['rr','Neerslag mm','dwd']:['neerslagsom','Neerslag mm'],
  ['kans','Neerslagkans DWD %','dwd'], dwd?['sad','Sneeuw cm','dwd']:['sneeuwkans','Sneeuwkans %'], ['sq', 'Zon u', 'dwd'], ['neff', 'Bewolking %', 'dwd'], ['zicht', 'Zicht', 'l'],
]}
function stationRij(st, dag) {
  const r = { naam: st.naam, prov: st.prov };
  const g = (p, d = dag) => waardeExtreem(p, d, st);
  r.tnPrev = g('tn', plusDag(dag, -1))?.v ?? null; r.tx = g('tx')?.v ?? null; r.t10 = g('t10', plusDag(dag, -1))?.v ?? null;
  r.verschil = fin(r.tx) && fin(r.tnPrev) ? r.tx - r.tnPrev : null;
  const w = g('bft'); r.bft = w?.v ?? null; r.dd = w ? (fin(w.dd) ? kompas(w.dd) : (w.v === 0 ? 'stil' : 'var.')) : null; r.ddNum = w?.dd ?? null;
  const s = g('stoot'); r.stoot = s?.v ?? null; r.stootDagdeel = s?.dagdeel;
  r.neerslagsom=g('neerslagsom')?.v??null;
  r.sneeuwkans=g('sneeuwkans')?.v??null;
  r.rr = g('rr')?.v ?? null; r.kans = g('kans')?.v ?? null; r.sad = g('sneeuw')?.v ?? null; r.sq = g('sq')?.v ?? null; r.neff = g('neff')?.v ?? null;
  const z = g('zicht'); r.zichtK = z?.v ?? null; r.zicht = z ? ['< 200 m', '200–500 m', '500 m–1 km', '1–3 km', '> 3 km'][z.v] : null;
  return r;
}
function renderStations() {
  const dag = S.gekozen || S.vandaag, t = $('stTabel');
  $('stationsSub').textContent = fmtDag(dag, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + EXTREEM.length + ' KNMI-stations · klik op een kolomkop om te sorteren';
  const model=modelVoor(S.param),kolommen=stationKolommen(model==='dwd');
  if (t.dataset.model!==model) {
    t.dataset.model=model;
    t.tHead.replaceChildren();
    if(!kolommen.some(([k])=>k===S.sortKol))S.sortKol=null;
    const tr = el('tr');
    for (const [k, naam, cls] of kolommen) { const th = el('th', cls === 'dwd' ? 'dwd-kop' : cls, naam); th.dataset.kol = k; th.addEventListener('click', () => { if (S.sortKol === k) S.sortAsc = !S.sortAsc; else { S.sortKol = k; S.sortAsc = k === 'naam' || k === 'prov'; } renderStations(); }); tr.append(th); }
    t.tHead.append(tr);
  }
  t.tHead.querySelectorAll('th').forEach(th => th.setAttribute('aria-sort', th.dataset.kol === S.sortKol ? (S.sortAsc ? 'ascending' : 'descending') : 'none'));
  let rijen = EXTREEM.map(st => stationRij(st, dag));
  if (S.zoek) rijen = rijen.filter(r => r.naam.toLowerCase().includes(S.zoek));
  if (S.sortKol) {
    const k = S.sortKol === 'dd' ? 'ddNum' : S.sortKol === 'zicht' ? 'zichtK' : S.sortKol;
    rijen.sort((a, b) => { const x = a[k], y = b[k]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; const c = typeof x === 'string' ? x.localeCompare(y, 'nl') : x - y; return S.sortAsc ? c : -c; });
  }
  const tb = t.tBodies[0]; tb.replaceChildren();
  for (const r of rijen) {
    const tr = el('tr');
    for (const [k, , cls] of kolommen) {
      const td = el('td', cls === 'dwd' ? 'dwd' : cls || '');
      let v = r[k];
      if (k === 'naam' || k === 'prov' || k === 'dd' || k === 'zicht') td.textContent = v ?? '–';
      else if (!fin(v)) td.textContent = '–';
      else if (['tnPrev', 'tx', 't10', 'verschil', 'neerslagsom', 'rr', 'sad', 'sq'].includes(k)) { td.textContent = nf(v, 1); if ((k === 'tnPrev' || k === 'tx' || k === 't10') && v < 0) td.classList.add('vorst'); if (k === 'tx' && v >= 25) td.classList.add('warm'); }
      else { td.textContent = String(Math.round(v)); if (k === 'stoot' && v >= 75) td.classList.add('stoot-zwaar'); if (k === 'stoot' && r.stootDagdeel) td.title = r.stootDagdeel; }
      tr.append(td);
    }
    tb.append(tr);
  }
  // top 5
  const top = $('top5'); top.replaceChildren();
  const alle = EXTREEM.map(st => stationRij(st, dag));
  const lijst = (titel, k, desc, fmt) => {
    const items = alle.filter(r => fin(r[k])).sort((a, b) => desc ? b[k] - a[k] : a[k] - b[k]).slice(0, 5);
    const box = el('div'); box.append(el('b', '', titel)); const ol = el('ol');
    for (const r of items) { const li = el('li', '', r.naam); li.append(el('span', '', fmt(r[k]))); ol.append(li); }
    if (!items.length) ol.append(el('li', '', '–'));
    box.append(ol); top.append(box);
  };
  lijst('Warmste plaatsen (max)', 'tx', true, v => nf(v, 1) + ' °C');
  lijst('Koudste plaatsen (max)', 'tx', false, v => nf(v, 1) + ' °C');
  lijst('Koudste nacht ervoor (min)', 'tnPrev', false, v => nf(v, 1) + ' °C');
  lijst('Meeste wind', 'bft', true, v => v + ' Bft');
  lijst('Zwaarste windstoten', 'stoot', true, v => Math.round(v) + ' km/u');
  if(model==='dwd')lijst('Natste plaatsen (DWD)', 'rr', true, v => nf(v, 1) + ' mm');
  else if(S.param==='sneeuwkans')lijst('Hoogste sneeuwkans', 'sneeuwkans', true, v=>nf(v,0)+' %');
  else lijst('Natste plaatsen', 'neerslagsom', true, v => nf(v, 1) + ' mm');
}
$('zoek').addEventListener('input', e => { S.zoek = e.target.value.trim().toLowerCase(); renderStations(); });
$('zoek').addEventListener('click', e => e.stopPropagation());

// ── Vandaag: gemeten vs verwacht ───────────────────────────────────────────
function renderVandaag() {
  const tb = $('vandaagTabel').tBodies[0]; tb.replaceChildren();
  const o = D.obs; const dag = S.vandaag;
  if (!o) { $('vandaagSub').textContent = 'waarnemingen niet beschikbaar'; return; }
  const start = Date.parse(dag + 'T00:00:00') ; // lokale middernacht volgens browser (NL)
  const startMs = (() => { const d = new Date(dag + 'T00:00:00'); return d.getTime(); })();
  const nu = Date.now();
  const stat = {};
  for (const [naam, s] of Object.entries(o.stations || {})) {
    const h = (s.historie || []).filter(x => { const t = Date.parse(x.t); return t >= startMs && t <= nu; });
    const ta = h.map(x => x.ta).filter(fin), fx = h.map(x => x.fx).filter(fin);
    const tmax = ta.length ? h.filter(x => fin(x.ta)).reduce((a, b) => b.ta > a.ta ? b : a) : null;
    const tmin = ta.length ? h.filter(x => fin(x.ta)).reduce((a, b) => b.ta < a.ta ? b : a) : null;
    const fxmax = fx.length ? h.filter(x => fin(x.fx)).reduce((a, b) => b.fx > a.fx ? b : a) : null;
    stat[naam] = { naam, tmax, tmin, fxmax, vv: fin(s.vv) ? s.vv : null, t: s.historie?.at(-1)?.t };
  }
  const tijd = t => t ? new Date(t).toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '';
  const rij = (naam, gemeten, verwacht, afw) => {
    const tr = el('tr'); const a = el('td', 'l', naam); const b = el('td', 'l gem'); b.innerHTML = gemeten; const c = el('td', 'l vw'); c.innerHTML = verwacht; const d = el('td', '', afw); tr.append(a, b, c, d); tb.append(tr);
  };
  // Hoogste temperatuur
  {
    const lijst = Object.values(stat).filter(s => s.tmax); const g = lijst.length ? lijst.reduce((a, b) => b.tmax.ta > a.tmax.ta ? b : a) : null;
    const e = extremen('tx', dag);
    let afw = '–'; if (e.n && lijst.length) { const paren = e.rows.map(r => [r.v, stat[r.st.naam]?.tmax?.ta]).filter(([, m]) => fin(m)); if (paren.length) { const bias = paren.reduce((s, [v, m]) => s + (v - m), 0) / paren.length; afw = `${paren.length} st. · verwacht − gemeten ${bias >= 0 ? '+' : ''}${nf(bias, 1)} °C`; } }
    rij('Hoogste temperatuur', g ? `${g.naam} <b>${nf(g.tmax.ta, 1)} °C</b> <small>${tijd(g.tmax.t)}</small>` : '–', e.n ? `${e.hoog.st.naam} <b>${nf(e.hoog.v, 1)} °C</b> <small>TX-MOS${heeftMeting(txDag(dag)) ? ' · deels gemeten' : ''}</small>` : '–', afw);
  }
  {
    const lijst = Object.values(stat).filter(s => s.tmin); const g = lijst.length ? lijst.reduce((a, b) => b.tmin.ta < a.tmin.ta ? b : a) : null;
    const e = extremen('tn', plusDag(dag, -1));
    rij('Laagste temperatuur', g ? `${g.naam} <b>${nf(g.tmin.ta, 1)} °C</b> <small>${tijd(g.tmin.t)} · sinds 00:00</small>` : '–', e.n ? `${e.laag.st.naam} <b>${nf(e.laag.v, 1)} °C</b> <small>TN-nacht-MOS afgelopen nacht</small>` : '<small>afgelopen nacht niet meer in de MOS-uitvoer · komende nacht: zie kaart Minimum</small>', '–');
  }
  {
    const lijst = Object.values(stat).filter(s => s.fxmax); const g = lijst.length ? lijst.reduce((a, b) => b.fxmax.fx > a.fxmax.fx ? b : a) : null;
    const bewaar = S.dagdeel; S.dagdeel = 'dag'; const e = extremen('stoot', dag); S.dagdeel = bewaar;
    const per = windPerioden(dag).filter(p => Date.parse(p.einde) > nu);
    let rest = '–';
    if (per.length) { let m = null; for (const p of per) for (const [id, w] of Object.entries(p.waarden)) if (fin(w.stoot) && (!m || w.stoot > m.v)) m = { v: w.stoot, naam: D.wind.stations[id].naam, dagdeel: p.dagdeel }; if (m) rest = `${m.naam} <b>${Math.round(m.v)} km/u</b> <small>${m.dagdeel}</small>`; }
    rij('Zwaarste windstoot', g ? `${g.naam} <b>${Math.round(g.fxmax.fx * 3.6)} km/u</b> <small>${tijd(g.fxmax.t)}</small>` : '–', (e.n ? `${e.hoog.st.naam} <b>${Math.round(e.hoog.v)} km/u</b> <small>${dagdeelNaam[e.hoog.dagdeel]}</small>` : '–') + `<br><small>resterend: ${rest}</small>`, '–');
  }
  {
    const lijst = Object.values(stat).filter(s => fin(s.vv)); const g = lijst.length ? lijst.reduce((a, b) => b.vv < a.vv ? b : a) : null;
    const e = D.zicht ? extremen('zicht', dag) : null;
    const kl = ['< 200 m', '200–500 m', '500 m–1 km', '1–3 km', '> 3 km'];
    rij('Laagste zicht', g ? `${g.naam} <b>${g.vv >= 1000 ? nf(g.vv / 1000, 1) + ' km' : Math.round(g.vv) + ' m'}</b> <small>nu · ${tijd(g.t)}</small>` : '–', e?.n ? `${e.laag.st.naam} <b>${kl[e.laag.v]}</b> <small>Zicht-MOS${e.laag.uur ? ' · ' + tijd(e.laag.uur) : ''}</small>` : '<small>kies de kaart Zicht om de Zicht-MOS te laden</small>', '–');
  }
  $('vandaagSub').textContent = 'KNMI-waarnemingen ' + (o.bijgewerkt || '') + ' · ' + Object.keys(stat).length + ' stations · vergelijking met de Weerlab-MOS van vandaag';
  $('vandaagUitleg').textContent = 'Gemeten = KNMI 10-minutenwaarnemingen sinds 00:00 Nederlandse tijd (zoals op Live weer). Verwacht = de eigen Weerlab-MOS voor de hele kalenderdag; de afwijking vergelijkt alleen stations die in beide reeksen zitten. Neerslag ontbreekt in de live-feed; de oorspronkelijke ochtendverwachting wordt nog niet bewaard.';
}

// ── Dialoog: grote kaart ───────────────────────────────────────────────────
let dlgDag = null;
function openDialoog(dag) {
  dlgDag = dag; kiesDag(PARAMS[S.param].uur?localDay(Date.parse(dag)):dag, false);
  const dlg = $('dlg'); vulDialoog(); if (!dlg.open) dlg.showModal();
}
function vulDialoog() {
  const p = PARAMS[S.param], kop = kaartTitel(S.param, dlgDag);
  $('dlgTitel').textContent = kop.naam + ' · ' + kop.datum;
  $('dlgSub').textContent = (jaarKaart(S.param)||perDeel(S.param))?uitleg(S.param):p.naam + ' · ' + p.toelichting;
  const map = $('dlgMap'); map.replaceChildren(bouwKaart(S.param, dlgDag, true));
  const i=S.kaartDagen.indexOf(dlgDag);
  $('dlgPrev').disabled=i<=0;
  $('dlgNext').disabled=i>=S.kaartDagen.length-1;
  $('dlgCount').textContent=(i+1)+' / '+S.kaartDagen.length;
  // extremen uitgebreid
  const veld=celFunctie(S.param,dlgDag);
  const e = extremen(S.param, dlgDag, veld), ext = $('dlgExt'); ext.replaceChildren();
  const rooster=roosterExtremen(S.param,veld);
  if(rooster){
    const gridBox=el('div','sm-ext');
    toonRooster(gridBox,S.param,rooster,true);
    ext.append(el('h4','','Modelrooster · '+rooster.n+' punten'),gridBox,el('h4','','Stations · '+e.n));
  }
  if (e.n) {
    const d = el('div', 'sm-ext'); if(!e.verschil||['kans','sneeuw'].includes(S.param))samenvatting(d,S.param,dlgDag,e);else vulExtremen(d, S.param, dlgDag,e); ext.append(d);
    const extra = el('p', 'sm-note');
    const u = p.eenheid === '%' ? ' %' : ' ' + p.eenheid;
    const naamlijst = l => l.map(r => r.st.naam).join(', ');
    let txt = `Hoogste: ${naamlijst(e.hoogAlle)} · laagste: ${naamlijst(e.laagAlle)} · gemiddelde van ${e.n} stations ${nf(e.gem, p.dec === 0 && p.soort !== 'temp' ? 0 : 1)}${u}.`;
    if (!perDeel(S.param)&&['tn','tx','weerbeeld','t10'].includes(S.param)) txt += ` Vorst ${e.vorst} · ≤ −5 °C ${e.matigeVorst} · ≤ −10 °C ${e.strengeVorst} · zomers ${e.zomers} · tropisch ${e.tropisch}.`;
    if(S.param==='zicht')txt='Slechtste zicht · '+naamlijst(e.laagAlle);
    if(['rr','kans','sneeuw','bft','stoot'].includes(S.param))txt='Hoogste · '+naamlijst(e.hoogAlle);
    if(!e.verschil)txt='Gelijke waarde bij '+e.n+' stations.';
    extra.textContent = txt; ext.append(extra);
  } else ext.append(el('p', 'sm-note', 'Geen extremen beschikbaar.'));
  // stationstabel
  const t = $('dlgTabel'); t.tHead.innerHTML = `<tr><th class="l">Station</th><th>${jaarKaart(S.param)?(p.temperatuur?'Temperatuur 00:00':p.naam+' 00:00'):ochtendTijd(S.param)||p.naam}</th>${p.soort === 'wind' ? '<th>Stoot</th>' : ''}</tr>`;
  const tb = t.tBodies[0]; tb.replaceChildren();
  const rows = stationsVoor(S.param).map(st => ({ st, w: kaartWaarde(S.param, dlgDag, st,veld) })).sort((a, b) => (b.w?.v ?? -1e9) - (a.w?.v ?? -1e9));
  for (const { st, w } of rows) {
    const tr = el('tr'); tr.append(el('td', 'l', st.naam));
    let txt = '–';
    if (w) txt = p.soort === 'zicht' ? ['< 200 m', '200–500 m', '500 m–1 km', '1–3 km', '> 3 km'][w.v] : p.soort === 'wind' ? (fin(w.dd) ? kompas(w.dd) + ' ' : '') + w.v + ' Bft' : nf(w.v, p.soort === 'temp' || p.soort === 'weerbeeld' ? 1 : p.dec) + (p.eenheid === '%' ? ' %' : ' ' + p.eenheid);
    tr.append(el('td', '', txt)); if (p.soort === 'wind') tr.append(el('td', '', w && fin(w.stoot) ? Math.round(w.stoot) + ' km/u' : '–'));
    if(!p.schaal)tr.addEventListener('click', () => { $('dlgStation').value = st.naam; renderUur(); });
    tb.append(tr);
  }
  // stationskeuze uurverloop
  $('dlgUur').closest('section').hidden=!!p.schaal;
  if(p.schaal)return;
  const sel=$('dlgStation'), oud=sel.value||'De Bilt';
  sel.replaceChildren(...stationsVoor(S.param).map(st=>new Option(st.naam,st.naam,false,st.naam===oud)));sel.onchange=renderUur;
  renderUur();
}
async function renderUur() {
  const box = $('dlgUur'), naam = $('dlgStation').value, st = stationsVoor(S.param).find(s => s.naam === naam);
  if(jaarWind(S.param)){
    const w=st&&jaarwindWaarde(S.param,st);
    box.textContent=w?naam+' · 00:00 NL · '+(fin(w.bft)?w.bft+' Bft':'–')+' · '+(fin(w.dd)?kompas(w.dd):'–')+' · stoot 23–00 '+(fin(w.stoot)?nf(w.stoot,1)+' km/u':'–')+' · DWD MOSMIX':'Geen exacte uurwaarde beschikbaar.';
    return;
  }
  if (!st || st.cel == null) { box.textContent = 'Geen roostercel voor dit station.'; return; }
  const nacht=PARAMS[S.param].nacht&&!perDeel(S.param),bron=nacht||S.param==='grasuur'?'grasuur':'uur';
  if(!D[bron]){
    box.textContent='Uurverloop laden…';
    try{await laadUren(bron)}catch(e){box.textContent='Uurverloop niet beschikbaar · '+e.message;return}
  }
  if(naam!==$('dlgStation').value)return;
  const U=D[bron],gras=['grasuur','t10'].includes(S.param);
  const dag=PARAMS[S.param].uur?localDay(Date.parse(dlgDag)):dlgDag;
  const periode=nacht?nachtNa(dag):null;
  if(nacht&&(!periode||U.analyse_utc!==D.nacht.analyse_utc)){
    box.textContent='Geen bijpassend uurverloop voor deze nacht.';return;
  }
  if(jaarKaart(S.param)||ochtendTijd(S.param)){
    const v=deelVeld(S.param,dag)?.(st.cel);
    box.textContent=fin(v)?naam+' · '+(jaarKaart(S.param)?'1 jan 00:00 NL':ochtendTijd(S.param))+' · '+nf(v,1)+' °C':'Geen uurverwachting voor dit tijdvak.';
    return;
  }
  const [t0,t1]=perDeel(S.param)?tijdvak(S.param,dag):nacht?
    [Date.parse(periode.start),Date.parse(periode.eind)]:[middernacht(dag),middernacht(plusDag(dag))];
  const veld=nacht&&!gras?U.lucht:U.t2;
  const reeks=U.tijdMs.map((t,i)=>({t,v:v16(veld[i*U.C+st.cel])})).filter(q=>q.t>=t0&&q.t<=t1&&fin(q.v));
  const vandaag=reeks.filter(q=>nacht||q.t<t1);
  if(!vandaag.length){box.textContent='Geen uurverwachting voor dit tijdvak.';return}
  const W=420,H=150,L=34,Rr=8,T=10,B=24;
  const vals = reeks.map(q => q.v); const vmin = Math.floor(Math.min(...vals) - 1), vmax = Math.ceil(Math.max(...vals) + 1);
  const x = t => L + (t - t0) / (t1 - t0) * (W - L - Rr), y = v => T + (1 - (v - vmin) / (vmax - vmin)) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Uurverloop temperatuur ${naam}">`;
  for (let v = vmin; v <= vmax; v += Math.max(1, Math.round((vmax - vmin) / 4))) s += `<line class="rl" x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}"/><text class="as" x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${v}°</text>`;
  if (vmin < 0 && vmax > 0) s += `<line x1="${L}" x2="${W - Rr}" y1="${y(0)}" y2="${y(0)}" stroke="#1d4ed8" stroke-dasharray="3 3"/>`;
  for(let t=t0;t<=t1;t+=3600000){
    const h=new Date(t).toLocaleTimeString('nl-NL',{timeZone:TZ,hour:'2-digit'});
    if(Number(h)%(nacht?3:6)===0)s+=`<text class="as" x="${x(t)}" y="${H-8}" text-anchor="middle">${h}</text>`;
  }
  let d='',vorige;
  for(const q of reeks){
    d+=(q.t-vorige===3600000?'L':'M')+x(q.t).toFixed(1)+' '+y(q.v).toFixed(1);
    vorige=q.t;
  }
  s += `<path class="lt" d="${d}"/></svg>`;
  const tabel = vandaag.filter(q => fin(q.v)).map(q => `<span style="display:inline-block;min-width:52px">${new Date(q.t).toLocaleTimeString('nl-NL', { timeZone: TZ, hour: '2-digit' })} <b>${nf(q.v)}°</b></span>`).join('');
  box.innerHTML = s + `<p class="sm-note">${gras?'10 cm-temperatuur per uur':nacht?'2 m-temperatuur per uur · nachtmodel':'2 m-temperatuur per uur · TX-MOS-modelmix'} · ${datum(U.analyse_utc)} · ${naam} · Nederlandse tijd</p><div style="font-size:11px;line-height:1.8">${tabel}</div>`;
}
$('dlgClose').addEventListener('click', () => $('dlg').close());
function blader(delta){
  const dag=S.kaartDagen[S.kaartDagen.indexOf(dlgDag)+delta];
  if(dag)openDialoog(dag);
}
$('dlgPrev').addEventListener('click',()=>blader(-1));
$('dlgNext').addEventListener('click',()=>blader(1));
$('dlg').addEventListener('keydown', e => { if (e.key === 'ArrowLeft') $('dlgPrev').click(); if (e.key === 'ArrowRight') $('dlgNext').click(); });
$('dlg').addEventListener('close', () => { const c = document.querySelector(`#grid .sm-card[data-dag="${dlgDag}"]`); if (c) c.querySelector('.open-map')?.focus({ preventScroll: true }); });

// ── Laden ──────────────────────────────────────────────────────────────────
async function json(url, opt = {}) { const r = await fetch(url, { cache: 'no-cache', ...opt }); if (!r.ok) throw Error(url.split('/').pop().split('?')[0] + ' HTTP ' + r.status); return r.json(); }
async function laadZicht() {
  const z = await json(WGT + 'wgt_zicht.json?t=' + Date.now());
  if (!roosterGelijk(z.rooster, R)) throw Error('Zicht-rooster wijkt af');
  D.zicht = { plaats:z.plaats, dagen:z.tijden.map(t=>localDay(Date.parse(t))), analyse_utc:z.analyse_utc, gemaakt_utc:z.gemaakt_utc, tijden: z.tijden, tijdMs: z.tijden.map(t => Date.parse(t)), klasse: u1(z.klasse), C: z.rooster.iy.length, versie: z.versie, gemaakt: z.gemaakt_utc };
}

function status(cls, txt) { const s = $('status'); s.className = 'sm-status ' + cls; s.lastElementChild.textContent = txt; }
function leeftijdU(iso) { return (Date.now() - Date.parse(iso)) / 36e5; }
async function init() {
  const t = Date.now();
  const [tx, nacht, wind, dwd, prov, obs, neerslag] = await Promise.allSettled([
    json(eigen.tx+'?t='+t), json(eigen.tn+'?t='+t), json(eigen.wind+'?t='+t),
    json(DATA + 'mosmix_nl.json?t=' + t), json('nl_provincies.geojson'), json(DATA + 'actueel.json?t=' + t, { cache: 'no-store' }),
    json(WGT+'wgt_neerslag.json?t='+t),
  ]);
  const fouten = [];
  if (prov.status !== 'fulfilled') { $('melding').className = 'sm-melding fout'; $('melding').textContent = 'Kaartondergrond kon niet worden geladen: ' + prov.reason.message; return; }
  D.prov=prov.value;
  D.dwd=dwd.status==='fulfilled'?dwd.value:{stations:{},data:{}};
  if (tx.status === 'fulfilled') { D.tx=decodeTX(tx.value); bouwCelIndex(tx.value.rooster); } else fouten.push('TX-MOS: ' + tx.reason.message);
  if (nacht.status === 'fulfilled') { const j = nacht.value; if (!R) bouwCelIndex(j.rooster); if (!roosterGelijk(j.rooster, R)) fouten.push('Nachtrooster wijkt af van TX-rooster'); else D.nacht=decodeNacht(j); } else fouten.push('Nacht-MOS: ' + nacht.reason.message);
  if (wind.status === 'fulfilled') { D.wind = wind.value; bouwWindIndex(); } else fouten.push('Wind-MOS: ' + wind.reason.message);
  if (obs.status === 'fulfilled') D.obs = obs.value;
  if(neerslag.status==='fulfilled'){
    try{
      D.neerslag=decodeNeerslag(neerslag.value);
      if(!R)bouwCelIndex(D.neerslag.rooster);
    }catch(err){console.warn(err.message)}
  }
  bouwBasemapPaths(); bouwStations();
  document.body.insertAdjacentHTML('afterbegin', Icons.defs());
  S.dagen = dagenVanaf(S.vandaag);
  S.gekozen = S.vandaag;
  $('melding').className='sm-melding'+(fouten.length?' fout':''); $('melding').textContent=fouten.join(' · ');
  if(!isOverzicht(huidig()))await kiesParam(huidig());
  $('foot').textContent = '© Ed Aldus WM · weerlab.nl';
  setInterval(()=>{if(!isOverzicht(huidig()))ververs()},300000);
  // Ook bij een blad dat de hele avond open blijft, verdwijnt de keuze om 00:00.
  if(jaarBeschikbaar('tx'))setTimeout(()=>{
    if($('dlg').open&&S.dagdeel==='jaarwisseling')$('dlg').close();
    if(S.dagdeel==='jaarwisseling')S.dagdeel='dag';
    if(!isOverzicht(huidig())){S.vandaag=localDay(Date.now());S.dagen=dagenVanaf(S.vandaag);kiesParam(S.param);}
  },Math.max(1,JAAR_TIJD-Date.now()+100));
}
let gestart=false;
function toonPagina(){
  const id=huidig();
  const extra=isOverzicht(id);
  document.body.classList.toggle('overzicht-actief',extra);
  const frames={tv:$('tv-kaart'),plaats:$('plaats-kaart')};
  const wasOverzicht=Object.values(frames).some(frame=>frame.hasAttribute('src'));
  for(const [naam,frame] of Object.entries(frames)){
    frame.hidden=naam!==id;
    if(frame.hidden)frame.removeAttribute('src');
  }
  if(extra){
    ++keuze;++generatie;
    if($('dlg').open)$('dlg').close();
    toonModel(id);
    const frame=frames[id];
    const pagina=id==='tv'?'tv-kaart.html':'mosmix-plaats.html';
    if(!frame.hasAttribute('src'))frame.src=pagina+'?v=20261213-mos1'+(new URLSearchParams(location.search).has('localData')?'&localData':'');
    return;
  }
  if(!gestart){
    gestart=true;
    init().catch(e=>{ $('melding').className='sm-melding fout'; $('melding').textContent='Laden mislukt: '+e.message; status('fout','Fout'); console.error(e); });
  }else if(D.dwd){
    kiesParam(id);
    if(wasOverzicht||localDay(Date.now())!==S.vandaag)ververs();
  }
}
toonPagina();
})();
