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
  const temp=r=>Number.isFinite(r?.TG)?r.TG/10:null;
  function history(data,station,pair) {
    const st=data.data?.[station]||{};
    const a=st[pair.days[0]]||[], b=new Map((st[pair.days[1]]||[]).map(r=>[r.jaar,r]));
    return a.flatMap(r=>{
      const s=b.get(r.jaar), x=temp(r), y=temp(s);
      if(x===null||y===null||!r.datum||!s.datum||Date.parse(s.datum)-Date.parse(r.datum)!==24*HOUR) return [];
      // Work in the integer tenths of the source. Half-tenths remain exact for ranking.
      return [{year:r.jaar,value:(r.TG+s.TG)/20,days:[x,y],dates:[r.datum,s.datum],forecast:false}];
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
    return {run,made,dayMean(date,station) {
      const {lat,lon,naam}=station||{};
      if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
      // Use the identical station coordinates and nearest cell as Speciale MOS/MIX.
      // Do not match a historical station to a distant namesake (e.g. Hoorn/Terschelling).
      const match=j.stations.find(s=>s.naam===(ALIASES[naam]||naam)&&Math.hypot(s.lat-lat,(s.lon-lon)*.62)<.12);
      const point=match||{lat,lon}, cell=helpers.celVoor(g,point.lat,point.lon);
      if(!Number.isInteger(cell)||cell<0||cell>=n)return null;
      const clat=g.lat0+g.iy[cell]*g.dlat,clon=g.lon0+g.ix[cell]*g.dlon;
      if(Math.hypot(clat-point.lat,(clon-point.lon)*.62)>.12)return null;
      const start=Date.parse(date+'T00:00:00Z');
      if(!Number.isFinite(start)||run>start)return null;
      let total=0;
      for(let h=1;h<=24;h++){
        const s=index.get(start+h*HOUR);
        if(s===undefined)return null;
        const val=helpers.temperatuur(v.getInt16(2*(s*n+cell),true));
        if(!Number.isFinite(val))return null;
        total+=val;
      }
      return Math.round(total/24*10)/10;
    }};
  }
  function current(data,station,pair,year,grid,now=Date.now()){
    const dates=pair.days.map(day=>data.kalender?.[day]?.[year]);
    if(dates.some(d=>!d)||Date.parse(dates[1])-Date.parse(dates[0])!==24*HOUR)return null;
    const values=pair.days.map((day,i)=>{
      const row=(data.data?.[station]?.[day]||[]).find(r=>r.jaar===year&&r.datum===dates[i]);
      const measured=temp(row);
      if(measured!==null&&dayEnd(dates[i])<=now)return {value:measured,forecast:false};
      if(dayEnd(dates[i])<=now||!grid)return null;
      const value=grid.dayMean(dates[i],data.stations[station]);
      return value===null?null:{value,forecast:true};
    });
    if(values.some(v=>!v))return null;
    return {year,value:(Math.round(values[0].value*10)+Math.round(values[1].value*10))/20,days:values.map(v=>v.value),dates,forecast:values.some(v=>v.forecast),mixed:values.some(v=>v.forecast)&&values.some(v=>!v.forecast)};
  }
  function ranked(rows,cold=false){
    return [...rows].sort((a,b)=>(cold?a.value-b.value:b.value-a.value)||b.year-a.year).map((r,i,all)=>({...r,rank:i&&r.value===all[i-1].value?all.findIndex(v=>v.value===r.value)+1:i+1}));
  }
  let cache=null, pending=null, requestedAt=0, generation=0, args=null;
  async function getGrid(){
    if(Date.now()-requestedAt<15*60e3 && cache && Date.now()-cache.run<48*HOUR)return cache;
    if(pending)return pending;
    pending=(async()=>{
      const res=await fetch(WeerlabMosStations.WGT+'wgt_tx_latest.json',{cache:'no-cache'});
      if(!res.ok)throw Error('Speciale MOS/MIX niet beschikbaar');
      const j=await res.json();
      cache=parseGrid(j);requestedAt=Date.now();return cache;
    })().finally(()=>pending=null);
    return pending;
  }
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=(n,forecast=false)=>(forecast?approx:nl).format(n)+' °C';
  function paint(data,station,range,grid,loading){
    const cards=document.getElementById('paired-cards');
    const now=Date.now(),year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Europe/Amsterdam'}).format(now));
    const selected=data.stations[station]?station:(data.stations['260']?'260':Object.keys(data.stations)[0]);
    const [from,to]=range, cold=document.getElementById('paired-order').value==='cold', limit=Number(document.getElementById('paired-limit').value);
    document.getElementById('paired-context').textContent=data.stations[selected].naam+' · '+from+'–'+to+(station==='__alle__'?' · kies één meetstation':'');
    const entries=PAIRS.map(pair=>{
      const rows=history(data,selected,pair).filter(r=>r.year>=from&&r.year<=to&&r.year<=year&&r.dates.every(d=>dayEnd(d)<=now));
      const measured=ranked(rows,cold);
      const mean=rows.length?rows.reduce((s,r)=>s+r.value,0)/rows.length:null;
      const cur=current(data,selected,pair,year,grid,now);
      const incl=year>=from&&year<=to;
      const withForecast=cur?.forecast&&incl&&!rows.some(r=>r.year===year)?ranked([...rows,cur],cold):measured;
      const pos=cur&&incl?withForecast.find(r=>r.year===year)?.rank:undefined;
      const date=pair.days.map(day=>data.kalender?.[day]?.[year]).filter(Boolean);
      const future=date.some(d=>dayEnd(d)>now);
      const title=cur?fmt(cur.value,cur.forecast):'—';
      const badge=cur?(cur.forecast?(cur.mixed?'Meting + MOS/MIX':'MOS/MIX-verwachting'):'KNMI gemeten'):(loading&&future?'MOS/MIX laden…':future?'Nog buiten modelbereik / geen volledige run':'Geen complete meting');
      const position=pos!==undefined?(cur.forecast?'Zou nr. '+pos+' worden':'Nr. '+pos+' in deze ranglijst'):'';
      let shown=withForecast.slice(0,limit||withForecast.length);
      if(cur?.forecast&&incl&&!shown.some(r=>r.year===year)&&pos!==undefined){shown=[...shown,withForecast.find(r=>r.year===year)];}
      const tbl=shown.map(r=>`<tr class="${r.forecast?'paired-forecast':r.year===year?'paired-current':''}"><td>${r.forecast?'≈ ':''}${r.rank}</td><th scope="row">${r.year}${r.forecast?'<small> verwachting</small>':''}</th><td>${fmt(r.value,r.forecast)}</td></tr>`).join('');
      return `<article class="paired-card"><h3><span aria-hidden="true">${pair.icon}</span> ${pair.name} · ${esc(data.stations[selected].naam)}</h3><div class="paired-current-box ${cur?.forecast?'is-forecast':''}"><div class="paired-year"><span>${year} · ${esc(date.map(d=>dateFmt.format(new Date(d+'T00:00:00Z'))).join(' & '))}</span><span class="paired-badge">${badge}</span></div><strong>${title}</strong>${cur?`<p>1e dag ${fmt(cur.days[0],cur.forecast)} · 2e dag ${fmt(cur.days[1],cur.forecast)}</p>`:''}${position?`<p class="paired-place">${position}</p>`:''}</div><div class="paired-baseline"><span>Historisch gem. <strong>${mean===null?'—':fmt(mean)}</strong></span><span>${rows.length} gemeten jaren</span></div><table class="paired-table"><thead><tr><th scope="col">Nr.</th><th scope="col">Jaar</th><th scope="col">Gem. °C</th></tr></thead><tbody>${tbl||'<tr><td colspan="3">Geen complete metingen</td></tr>'}</tbody></table></article>`;
    });
    cards.innerHTML=entries.join('');
    document.getElementById('paired-source').textContent=grid?'Speciale MOS/MIX · TX-MOS-run '+runFmt.format(grid.run)+' UTC · bijgewerkt '+runFmt.format(grid.made)+' UTC · uurtemperatuur op het bijbehorende roosterpunt.':'Speciale MOS/MIX: alleen een verwachting wanneer beide etmalen volledig beschikbaar zijn.';
  }
  async function render(data,station,range){
    args=[data,station,range];
    const token=++generation, now=Date.now(), year=Number(new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'Europe/Amsterdam'}).format(now));
    const needs=PAIRS.some(p=>p.days.some(day=>{const d=data.kalender?.[day]?.[year];return d&&dayEnd(d)>now&&dayEnd(d)<now+10*24*HOUR;}));
    paint(data,station,range,null,needs);
    if(!needs)return;
    try{const grid=await getGrid();if(token===generation)paint(data,station,range,grid,false);}
    catch{if(token===generation)paint(data,station,range,cache&&Date.now()-cache.run<48*HOUR?cache:null,false);}
  }
  function bind(){
    for(const id of ['paired-order','paired-limit'])document.getElementById(id).addEventListener('change',()=>{if(args)render(...args);});
    setInterval(()=>{if(args&&!document.getElementById('view-paired').hidden&&!document.hidden)render(...args);},5*60e3);
  }
  return {PAIRS,history,parseGrid,current,ranked,render,bind};
})();
if(typeof module!=='undefined')module.exports=FeestdagenSamen;