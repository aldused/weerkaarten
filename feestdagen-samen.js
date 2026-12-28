/* Two complete KNMI etmalen, compared with the same 01–24 UTC Speciale MOS/MIX hourly samples. */
const FeestdagenSamen = (() => {
  'use strict';
  const PAIRS = [
    {name:'Kerstmis', icon:'🎄', days:['1e Kerstdag','2e Kerstdag']},
    {name:'Pasen', icon:'🌷', days:['1e Paasdag','2e Paasdag']},
    {name:'Pinksteren', icon:'🌸', days:['1e Pinksterdag','2e Pinksterdag']}
  ];
  const HOUR=3600000;
  const ALIASES={'De Kooy':'Den Helder',Rotterdam:'Rotterdam Airport',Twente:'Twenthe'};
  const nl=new Intl.NumberFormat('nl-NL',{minimumFractionDigits:2,maximumFractionDigits:2});
  const approx=new Intl.NumberFormat('nl-NL',{minimumFractionDigits:1,maximumFractionDigits:1});
  const dateFmt=new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',timeZone:'UTC'});
  const runFmt=new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'});
  const dayEnd=date=>Date.parse(date+'T00:00:00Z')+24*HOUR;
  const METRICS={
    TG:{label:'Gemiddelde temperatuur',short:'Gem.',field:'TG',unit:'°C',op:'mean',dec:2,source:'tx'},
    TXMEAN:{label:'Gemiddelde maximumtemperatuur (TX)',short:'Gem. max.',field:'TX',unit:'°C',op:'mean',dec:2,source:'tx'},
    TX:{label:'Hoogste temperatuur',short:'Max.',field:'TX',unit:'°C',op:'max',dec:1,source:'tx'},
    TN:{label:'Laagste minimumtemperatuur',short:'Min.',field:'TN',unit:'°C',op:'min',dec:1,source:'tx',cold:true},
    SQ:{label:'Zonnigste · totale zonuren',short:'Zon',field:'SQ',unit:'uur',op:'sum',dec:1,source:'dwd'},
    RH:{label:'Natste · totale neerslag',short:'Regen',field:'RH',unit:'mm',op:'sum',dec:1,source:'dwd'},
    FG:{label:'Gemiddelde wind over beide dagen',short:'Gem. wind',field:'FG',unit:'km/u',op:'mean',dec:1,source:'dwd'},
    FGMAX:{label:'Meeste wind op één dag (daggemiddelde)',short:'Max. daggem.',field:'FG',unit:'km/u',op:'max',dec:1,source:'dwd'},
    FX:{label:'Zwaarste windstoot',short:'Windstoot',field:'FX',unit:'km/u',op:'max',dec:1,source:'dwd'}
  };
  const average=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const tenth=v=>Math.round(v*10)/10;
  // Retain full precision up to the granularity of the source; normalize floating ties.
  const combine=(x,y,m)=>Math.round((m.op==='sum'?x+y:m.op==='min'?Math.min(x,y):m.op==='max'?Math.max(x,y):(x+y)/2)*1000)/1000;
  function measuredValue(r,m){
    const v=r?.[m.field];if(!Number.isFinite(v))return null;
    if(['RH','SQ'].includes(m.field))return v===-1?0:v>=0?v/10:null;
    if(['FG','FX'].includes(m.field))return v>=0?v*.36:null;
    return v/10;
  }
  function history(data,station,pair,metric='TG') {
    const m=METRICS[metric],st=data.data?.[station]||{};
    const a=st[pair.days[0]]||[], b=new Map((st[pair.days[1]]||[]).map(r=>[r.jaar,r]));
    return a.flatMap(r=>{
      const s=b.get(r.jaar), x=measuredValue(r,m), y=measuredValue(s,m);
      if(x===null||y===null||!r.datum||!s.datum||Date.parse(s.datum)-Date.parse(r.datum)!==24*HOUR) return [];
      return [{year:r.jaar,value:combine(x,y,m),days:[x,y],dates:[r.datum,s.datum],forecast:false}];
    });
  }
  function parseGrid(j,now=Date.now(),helpers=typeof WeerlabMosStations==='undefined'?null:WeerlabMosStations) {
    const run=Date.parse(j.analyse_utc), made=Date.parse(j.gemaakt_utc), g=j.rooster;
    if(!Number.isFinite(run)||run>now||now-run>48*HOUR||!Number.isFinite(made)||made<run||made>now||!g||!helpers||!Array.isArray(j.tijden)||!Array.isArray(j.stations)) throw Error('Geen recente Speciale MOS/MIX');
    const n=g.iy?.length;
    if(!n||g.ix?.length!==n||!Number.isFinite(g.lat0)||!Number.isFinite(g.lon0)||g.dlat<=0||g.dlon<=0||typeof j.velden?.t2!=='string')throw Error('Onvolledig temperatuurrooster');
    const bytes=Uint8Array.from(atob(j.velden.t2),c=>c.charCodeAt(0)), v=new DataView(bytes.buffer);
    if(bytes.byteLength!==j.tijden.length*n*2)throw Error('Onvolledige uurwaarden');
    const timestamps=j.tijden.map(Date.parse);
    if(timestamps.some((t,i)=>!Number.isFinite(t)||t<run||(i&&t!==timestamps[i-1]+HOUR)))throw Error('Onvolledige uurtijden');
    const index=new Map(timestamps.map((t,i)=>[t,i]));
    function cellFor(station) {
      const {lat,lon,naam}=station||{};
      if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
      // Use the identical station coordinates and nearest cell as Speciale MOS/MIX.
      // Do not match a historical station to a distant namesake (e.g. Hoorn/Terschelling).
      const match=j.stations.find(s=>s.naam===(ALIASES[naam]||naam)&&Math.hypot(s.lat-lat,(s.lon-lon)*.62)<.12);
      const point=match||{lat,lon}, cell=helpers.celVoor(g,point.lat,point.lon);
      if(!Number.isInteger(cell)||cell<0||cell>=n)return null;
      const clat=g.lat0+g.iy[cell]*g.dlat,clon=g.lon0+g.ix[cell]*g.dlon;
      if(Math.hypot(clat-point.lat,(clon-point.lon)*.62)>.12)return null;
      return cell;
    }
    function pointValue(time,station) {
      const cell=cellFor(station), i=index.get(time);
      if(cell===null||i===undefined||time<run)return null;
      const value=helpers.temperatuur(v.getInt16(2*(i*n+cell),true));
      return Number.isFinite(value)?value:null;
    }
    function dayValue(date,station,metric='TG') {
      const cell=cellFor(station);if(cell===null)return null;
      const start=Date.parse(date+'T00:00:00Z');
      if(!Number.isFinite(start)||run>start)return null;
      const values=[];
      // For extrema include both UTC day boundaries; TG follows KNMI T1–T24.
      for(let h=metric==='TG'?1:0;h<=24;h++){
        const s=index.get(start+h*HOUR);
        if(s===undefined)return null;
        const val=helpers.temperatuur(v.getInt16(2*(s*n+cell),true));
        if(!Number.isFinite(val))return null;
        values.push(val);
      }
      return tenth(METRICS[metric]?.field==='TX'?Math.max(...values):metric==='TN'?Math.min(...values):average(values));
    }
    return {run,made,pointValue,dayValue,dayMean:(date,station)=>dayValue(date,station,'TG')};
  }
  function parseDwd(j,daily,now=Date.now()){
    const run=Date.parse(j.run);
    if(!Number.isFinite(run)||run>now||now-run>48*HOUR||!j.stations||!j.data)throw Error('Geen actuele DWD MOSMIX');
    const names={...ALIASES,Twente:'Enschede','Gilze-Rijen':'Gilze Rijen',Schiphol:'Amsterdam'};
    const stationName=station=>{
      const name=names[station.naam]||station.naam, coords=j.stations[name];
      // Never use a different place merely because it has data.
      return coords&&Math.hypot(coords[1]-station.lat,(coords[0]-station.lon)*.62)<.12&&Date.parse(j.runs?.[name])===run?name:null;
    };
    return {run,pointValue(time,station){
      const name=stationName(station),series=j.data[name];
      const i=series?.tijden_utc?.findIndex(t=>Date.parse(t)===time);
      const value=i>=0?series.TTT?.[i]:null;
      return time>=run&&Number.isFinite(value)&&value>=-90&&value<=65?value:null;
    },pointWind(time,station){
      const name=stationName(station), series=j.data[name];
      const i=series?.tijden_utc?.findIndex(t=>Date.parse(t)===time);
      if(!(i>=0)||time<run)return null;
      const speed=series.FF?.[i], direction=series.DD?.[i], gust=series.FX1?.[i];
      const validSpeed=v=>Number.isFinite(v)&&v>=0&&v<=300;
      return {speed:validSpeed(speed)?speed:null,direction:Number.isFinite(direction)&&direction>=0&&direction<=360?direction:null,gust:validSpeed(gust)?gust:null};
    },dayValue(date,station,metric){
      const name=stationName(station), series=j.data[name], start=Date.parse(date+'T00:00:00Z');
      if(!series||!Array.isArray(series.tijden_utc)||!Number.isFinite(start)||run>start)return null;
      const times=series.tijden_utc.map(Date.parse), index=new Map(times.map((t,i)=>[t,i]));
      const temp=['TX','TN','TG','TXMEAN'].includes(metric);
      const field=temp?'TTT':metric==='RH'?'RR1c':metric==='FX'?'FX1':metric==='SQ'?'SunD1':'FF';
      const boundary=temp&&metric!=='TG';
      const inds=Array.from({length:boundary?25:24},(_,i)=>index.get(start+(i+(boundary?0:1))*HOUR));
      if(inds.some(i=>i===undefined))return null;
      const values=inds.map(i=>series[field]?.[i]);
      if(metric==='SQ'){
        if(values.every(v=>Number.isFinite(v)&&v>=0&&v<=3600))return tenth(values.reduce((a,b)=>a+b,0)/3600);
        // Speciale MOS/MIX uses the DWD daily sunshine estimate from cloud cover
        // when actual SunD1 is unavailable. Use it only with the same station/run
        // and complete cloud-cover hours; never treat missing SunD1 as zero.
        const v=daily?.data?.[date]?.SQ?.[name];
        const local=(series.tijden||[]).flatMap((t,i)=>t.startsWith(date+'T')?[i]:[]);
        if(Date.parse(daily?.run)===run&&Date.parse(daily?.runs?.[name])===run&&local.length===24&&local.every(i=>series.SunD1?.[i]==null&&Number.isFinite(series.Neff?.[i]))&&Number.isFinite(v)&&v>=0&&v<=24)return v;
        return null;
      }
      if(temp){
        if(values.some(v=>!Number.isFinite(v)||v< -90||v>65))return null;
        return tenth(metric==='TN'?Math.min(...values):metric==='TG'?average(values):Math.max(...values));
      }
      if(values.some(v=>!Number.isFinite(v)||v<0))return null;
      return tenth(metric==='RH'?values.reduce((a,b)=>a+b,0):metric==='FX'?Math.max(...values):average(values));
    }};
  }
  function current(data,station,pair,year,grid,now=Date.now(),metric='TG'){
    const m=METRICS[metric];
    const dates=pair.days.map(day=>data.kalender?.[day]?.[year]);
    if(dates.some(d=>!d)||Date.parse(dates[1])-Date.parse(dates[0])!==24*HOUR)return null;
    const values=pair.days.map((day,i)=>{
      const row=(data.data?.[station]?.[day]||[]).find(r=>r.jaar===year&&r.datum===dates[i]);
      const measured=measuredValue(row,m);
      if(measured!==null&&dayEnd(dates[i])<=now)return {value:measured,forecast:false};
      if(dayEnd(dates[i])<=now||!grid)return null;
      const value=grid.dayValue(dates[i],data.stations[station],metric);
      return value===null?null:{value,forecast:true};
    });
    if(values.some(v=>!v))return null;
    return {year,value:combine(values[0].value,values[1].value,m),days:values.map(v=>v.value),dates,forecast:values.some(v=>v.forecast),mixed:values.some(v=>v.forecast)&&values.some(v=>!v.forecast)};
  }
  function ranked(rows,cold=false){
    return [...rows].sort((a,b)=>(cold?a.value-b.value:b.value-a.value)||b.year-a.year).map((r,i,all)=>({...r,rank:i&&r.value===all[i-1].value?all.findIndex(v=>v.value===r.value)+1:i+1}));
  }
  const caches={}, pending={}, requestedAt={};let generation=0,args=null;
  async function getGrid(source){
    if(Date.now()-(requestedAt[source]||0)<15*60e3 && caches[source] && Date.now()-caches[source].run<48*HOUR)return caches[source];
    if(pending[source])return pending[source];
    const json=async url=>{const res=await fetch(url,{cache:'no-cache'});if(!res.ok)throw Error('Modeldata niet beschikbaar');return res.json();};
    pending[source]=(async()=>{
      if(source==='tx')caches[source]=parseGrid(await json(WeerlabMosStations.WGT+'wgt_tx_latest.json'));
      else {
        const [hourly,daily]=await Promise.all([json(WeerlabMosStations.DATA+'mosmix_uurlijks_nl.json'),json(WeerlabMosStations.DATA+'mosmix_nl.json').catch(()=>null)]);
        caches[source]=parseDwd(hourly,daily);
      }
      requestedAt[source]=Date.now();return caches[source];
    })().finally(()=>delete pending[source]);
    return pending[source];
  }
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=(n,forecast=false,m=METRICS.TG)=>(!forecast&&m.dec===2?nl:approx).format(n)+' '+m.unit;
  function paint(data,station,range,grid,loading){
    const cards=document.getElementById('paired-cards');
    const now=Date.now(),year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Europe/Amsterdam'}).format(now));
    const selected=data.stations[station]?station:(data.stations['260']?'260':Object.keys(data.stations)[0]);
    const metric=document.getElementById('paired-metric').value, m=METRICS[metric];
    const [from,to]=range, cold=document.getElementById('paired-order').value==='cold', limit=Number(document.getElementById('paired-limit').value);
    document.getElementById('paired-context').textContent=data.stations[selected].naam+' · '+from+'–'+to+(station==='__alle__'?' · kies één meetstation':'');
    const entries=PAIRS.map(pair=>{
      const rows=history(data,selected,pair,metric).filter(r=>r.year>=from&&r.year<=to&&r.year<=year&&r.dates.every(d=>dayEnd(d)<=now));
      const measured=ranked(rows,cold);
      const mean=rows.length?rows.reduce((s,r)=>s+r.value,0)/rows.length:null;
      const cur=current(data,selected,pair,year,grid,now,metric);
      const incl=year>=from&&year<=to;
      const withForecast=cur?.forecast&&incl&&!rows.some(r=>r.year===year)?ranked([...rows,cur],cold):measured;
      const pos=cur&&incl?withForecast.find(r=>r.year===year)?.rank:undefined;
      const date=pair.days.map(day=>data.kalender?.[day]?.[year]).filter(Boolean);
      const future=date.some(d=>dayEnd(d)>now);
      const title=cur?fmt(cur.value,cur.forecast,m):'—';
      const badge=cur?(cur.forecast?(cur.mixed?'Meting + MOS/MIX':'MOS/MIX-verwachting'):'KNMI gemeten'):(loading&&future?'MOS/MIX laden…':future?'Geen volledige modelwaarden':'Geen complete meting');
      const position=pos!==undefined?(cur.forecast?'Zou nummer '+pos+' kunnen worden':'Nr. '+pos+' in deze ranglijst'):'';
      let shown=withForecast.slice(0,limit||withForecast.length);
      if(cur?.forecast&&incl&&!shown.some(r=>r.year===year)&&pos!==undefined){shown=[...shown,withForecast.find(r=>r.year===year)];}
      const tbl=shown.map(r=>`<tr class="${r.forecast?'paired-forecast':r.year===year?'paired-current':''}"><td>${r.forecast?'≈ ':''}${r.rank}</td><th scope="row">${r.year}${r.forecast?'<small> verwachting</small>':''}</th><td>${fmt(r.value,r.forecast,m)}</td></tr>`).join('');
      return `<article class="paired-card"><h3><span aria-hidden="true">${pair.icon}</span> ${pair.name} · ${esc(data.stations[selected].naam)}</h3><div class="paired-current-box ${cur?.forecast?'is-forecast':''}"><div class="paired-year"><span>${year} · ${esc(date.map(d=>dateFmt.format(new Date(d+'T00:00:00Z'))).join(' & '))}</span><span class="paired-badge">${badge}</span></div><strong>${title}</strong>${cur?`<p>1e dag ${fmt(cur.days[0],cur.forecast,m)} · 2e dag ${fmt(cur.days[1],cur.forecast,m)}</p>`:''}${position?`<p class="paired-place">${position}</p>`:''}</div><div class="paired-baseline"><span>Historisch gem. <strong>${mean===null?'—':fmt(mean,false,m)}</strong></span><span>${rows.length} gemeten jaren</span></div><table class="paired-table"><thead><tr><th scope="col">Nr.</th><th scope="col">Jaar</th><th scope="col">${m.short} ${m.unit}</th></tr></thead><tbody>${tbl||'<tr><td colspan="3">Geen complete metingen</td></tr>'}</tbody></table></article>`;
    });
    cards.innerHTML=entries.join('');
    const explanation=m.source==='tx'?(metric==='TG'?'24 uurtemperaturen per etmaal.':metric==='TXMEAN'?'Gemiddelde van de twee dagelijkse maxima, op basis van uurtemperaturen inclusief etmaalgrenzen.':'Hoogste/laagste uurtemperatuur inclusief beide etmaalgrenzen; indicatieve verwachting van het werkelijke extremum.'):
      metric==='SQ'?'Zonneschijnduur uit DWD MOSMIX; bij ontbrekende SunD1 dezelfde geschatte dagelijkse zonuren uit bewolking als Speciale MOS/MIX.':
      metric==='RH'?'DWD MOSMIX · som van 48 voorafgaande uursommen.':
      metric==='FX'?'DWD MOSMIX · hoogste windstoot uit de 48 voorafgaande uren.':
      'DWD MOSMIX · gemiddelde van de 24 uurwaarden voor wind op 10 m per etmaal.';
    document.getElementById('paired-source').textContent=grid?(m.source==='tx'?'Speciale MOS/MIX · TX-MOS-run ':'Speciale MOS/MIX · DWD MOSMIX-aanvulling · run ')+runFmt.format(grid.run)+' UTC'+(grid.made?' · bijgewerkt '+runFmt.format(grid.made)+' UTC':'')+' · '+explanation:'Verwachting alleen bij volledige bronwaarden. '+explanation;
  }
  async function render(data,station,range){
    args=[data,station,range];
    const token=++generation, now=Date.now(), year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Europe/Amsterdam'}).format(now));
    const source=METRICS[document.getElementById('paired-metric').value].source;
    const needs=PAIRS.some(p=>p.days.some(day=>{const d=data.kalender?.[day]?.[year];return d&&dayEnd(d)>now&&dayEnd(d)<now+10*24*HOUR;}));
    paint(data,station,range,null,needs);
    if(!needs)return;
    try{const grid=await getGrid(source);if(token===generation)paint(data,station,range,grid,false);}
    catch{if(token===generation)paint(data,station,range,caches[source]&&Date.now()-caches[source].run<48*HOUR?caches[source]:null,false);}
  }
  function bind(){
    document.getElementById('paired-metric').addEventListener('change',()=>{
      const metric=document.getElementById('paired-metric').value;
      document.getElementById('paired-order').value=METRICS[metric].cold?'cold':'warm';
      if(args)render(...args);
    });
    for(const id of ['paired-order','paired-limit'])document.getElementById(id).addEventListener('change',()=>{if(args)render(...args);});
    setInterval(()=>{if(args&&!document.getElementById('view-paired').hidden&&!document.hidden)render(...args);},5*60e3);
  }
  return {PAIRS,METRICS,history,parseGrid,parseDwd,current,ranked,render,bind,getGrid,measuredValue};
})();
if(typeof module!=='undefined')module.exports=FeestdagenSamen;