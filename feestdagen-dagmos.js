// Individual holiday outlooks: use the same validated grids as the combined rankings.
const FeestdagenDagMos=(()=>{
  'use strict';
  const H=3600000, DAY=24*H;
  const defs=[['TX','Maximum'],['TN','Minimum'],['TG','Gemiddeld'],['RH','Neerslag'],['SQ','Zonuren'],['FG','Gem. wind'],['FX','Windstoot']];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=new Intl.NumberFormat('nl-NL',{minimumFractionDigits:1,maximumFractionDigits:1});
  const runFmt=new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'});
  const dateFmt=new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  const yearNow=now=>Number(new Intl.DateTimeFormat('nl-NL',{year:'numeric',timeZone:'Europe/Amsterdam'}).format(now));
  const sources={tx:'Speciale MOS/MIX (TX-MOS)',dwd:'DWD MOSMIX'};
  let generation=0,args=null;
  function estimate(date,station,tx,dwd,now=Date.now()){
    const start=Date.parse(date+'T00:00:00Z');
    if(!Number.isFinite(start)||start+DAY<=now||!station)return [];
    return defs.map(([key,label])=>{
      // The grid temperature is preferred. The separate DWD MOSMIX series
      // may extend further; identify the source explicitly, never mix hours.
      const temp=['TX','TN','TG'].includes(key);
      const a=temp?tx?.dayValue(date,station,key):null, b=Number.isFinite(a)?null:dwd?.dayValue(date,station,key);
      const value=Number.isFinite(a)?a:Number.isFinite(b)?b:null;
      return {key,label,value,source:value===null?null:Number.isFinite(a)?'tx':'dwd'};
    });
  }
  function midnightEstimate(year,station,tx,dwd,now=Date.now()){
    const target=Date.UTC(year-1,11,31,23); // wintertime CET, 1 Jan 00:00
    if(now>=target||!station)return null;
    const a=tx?.pointValue(target,station);
    const b=dwd?.pointValue(target,station), wind=dwd?.pointWind?.(target,station);
    const value=Number.isFinite(a)?a:Number.isFinite(b)?b:null;
    const source=Number.isFinite(a)?'tx':Number.isFinite(b)?'dwd':null;
    return value!==null||wind&&Object.values(wind).some(Number.isFinite)?{value,source,target,wind:wind||null}:null;
  }
  const beaufort=km=>[1.08,5.76,12.24,19.8,28.8,38.88,50.04,61.92,74.52,88.2,102.6,117.72].filter(v=>km>=v).length;
  const directionName=deg=>['Noord','Noordnoordoost','Noordoost','Oostnoordoost','Oost','Oostzuidoost','Zuidoost','Zuidzuidoost','Zuid','Zuidzuidwest','Zuidwest','Westzuidwest','West','Westnoordwest','Noordwest','Noordnoordwest'][Math.round(deg/22.5)%16];
  function midnightBlock(f,tx,dwd) {
    if(!f)return '<p>Nog geen betrouwbare MOS/MIX-uurwaarde voor precies middernacht. De verwachting verschijnt automatisch zodra die beschikbaar is.</p>';
    const wind=f.wind||{}, valid=Number.isFinite, used=new Set(f.source?[f.source]:[]);
    if(Object.values(wind).some(valid))used.add('dwd');
    const card=(value,label,note='')=>'<span><strong>'+esc(value)+'</strong>'+esc(label)+(note?'<small>'+esc(note)+'</small>':'')+'</span>';
    return '<div class="dag-mos-metrics">'+[
      card(valid(f.value)?fmt.format(f.value)+' °C':'—','Temperatuur',f.source?sources[f.source]:'Geen uurwaarde'),
      card(valid(wind.speed)?'Windkracht '+beaufort(wind.speed):'—','Wind om 00.00 uur',valid(wind.speed)?fmt.format(wind.speed)+' km/u · DWD MOSMIX':'Geen uurwaarde'),
      card(valid(wind.speed)&&beaufort(wind.speed)===0?'Windstil':valid(wind.direction)?directionName(wind.direction):'—','Windrichting',valid(wind.direction)&&!(valid(wind.speed)&&beaufort(wind.speed)===0)?wind.direction+'° · DWD MOSMIX':''),
      card(valid(wind.gust)?fmt.format(wind.gust)+' km/u':'—','Windstoot',valid(wind.gust)?'Hoogste in uur 23.00–00.00 · DWD MOSMIX':'Geen uurwaarde'),
    ].join('')+'</div><p>'+esc(sourceText(tx,dwd,used))+' · 1 januari 00.00 uur Nederlandse tijd = 31 december 23 UTC. Voorlopig; telt niet mee voor records. Windstoot geldt voor het voorafgaande uur.</p>';
  }
  function rank(data,nr,holiday,range,item){
    const m=FeestdagenSamen.METRICS[item.key];
    if(!m||!Number.isFinite(item.value))return null;
    const [from,to]=range, rows=(data.data?.[nr]?.[holiday]||[]).filter(r=>r.jaar>=from&&r.jaar<=to&&Date.parse(r.datum+'T00:00:00Z')+DAY<=Date.now());
    const values=rows.map(r=>FeestdagenSamen.measuredValue(r,m)).filter(Number.isFinite);
    if(!values.length)return null;
    return 1+values.filter(v=>m.cold?v<item.value:v>item.value).length;
  }
  function sourceText(tx,dwd,used){
    return [['tx',tx],['dwd',dwd]].filter(([k,g])=>g&&used.has(k)).map(([k,g])=>sources[k]+' · run '+runFmt.format(g.run)+' UTC'+(g.made?' · bijgewerkt '+runFmt.format(g.made)+' UTC':'')).join(' | ');
  }
  async function render(data,nr,view,holiday,date,range){
    args=[data,nr,view,holiday,date,range];const token=++generation,now=Date.now();
    const day=document.getElementById('dag-mos'), midnight=document.getElementById('midnight-mos');
    if(!day||!midnight)return;
    const yr=yearNow(now)+1, target=Date.UTC(yr-1,11,31,23);
    const isMid=view==='midnight';
    const start=Date.parse(date+'T00:00:00Z');
    const showDay=['overview','years'].includes(view)&&Number.isFinite(start)&&now<start+DAY;
    const near=target>now&&target-now<=11*DAY;
    const newYearDate=date===String(yr-1)+'-12-31'||date===String(yr)+'-01-01';
    const showMid=now<target&&(isMid||near&&newYearDate&&showDay);
    day.hidden=!showDay;midnight.hidden=!showMid;
    if(!showDay&&!showMid)return;
    const station=data?.stations?.[nr];
    const head=(title)=>'<div class="dag-mos-heading"><h3>'+esc(title+(station?' · '+station.naam:''))+'</h3><span class="paired-badge">Verwachting</span></div>';
    const midHead=head('Jaarwisselingsverwachting · 1 januari '+yr+' · precies 00.00 uur');
    const dayHead=showDay?head('Voorlopige MOS/MIX-verwachting · '+dateFmt.format(start)):'';
    const withinDay=showDay&&start-now<=11*DAY;
    if(!station){
      if(showDay)day.innerHTML=dayHead+'<p>Kies een meetstation om de modelberekening te zien.</p>';
      if(showMid)midnight.innerHTML=midHead+'<p>Kies een meetstation om de modelberekening te zien.</p>';
      return;
    }
    const prepare=(root,heading,within)=>{
      if(!within){root.innerHTML=heading+'<p>Deze datum ligt nog buiten de modeltermijn. De verwachting verschijnt automatisch zodra er bruikbare waarden zijn.</p>';return;}
      if(root.dataset.selection!==[nr,view,date].join('/')){
        root.dataset.selection=[nr,view,date].join('/');
        root.innerHTML=heading+'<p>Actuele MOS/MIX-gegevens ophalen…</p>';
      }
    };
    if(showMid)prepare(midnight,midHead,near);
    if(showDay)prepare(day,dayHead,withinDay);
    if(!(showMid&&near)&&!withinDay)return;
    const results=await Promise.allSettled(['tx','dwd'].map(k=>FeestdagenSamen.getGrid(k)));
    if(token!==generation)return;
    const [tx,dwd]=results.map(r=>r.status==='fulfilled'?r.value:null);
    if(showMid&&near)midnight.innerHTML=midHead+midnightBlock(midnightEstimate(yr,station,tx,dwd,Date.now()),tx,dwd);
    if(!withinDay)return;
    const root=day;
    const items=estimate(date,station,tx,dwd,Date.now()), usable=items.filter(i=>i.value!==null);
    if(!usable.length){root.innerHTML=dayHead+'<p>Nog geen volledig MOS/MIX-etmaal voor deze datum beschikbaar. De voorlopige berekening verschijnt automatisch zodra de benodigde uurwaarden binnen zijn.</p>';return;}
    const used=new Set(usable.map(i=>i.source));
    const metrics=items.map(i=>{
      const unit=FeestdagenSamen.METRICS[i.key].unit;
      const pos=rank(data,nr,holiday,range,i);
      return '<span><strong>'+(i.value===null?'—':fmt.format(i.value)+' '+unit)+'</strong>'+esc(i.label)+(i.value===null?'': '<small>'+esc(sources[i.source])+'</small>')+(pos===null?'':'<small>Zou nummer '+pos+' kunnen worden'+(i.key==='TN'?' (laagste eerst)':' (hoogste eerst)')+'</small>')+'</span>';
    }).join('');
    root.innerHTML=dayHead+'<div class="dag-mos-metrics">'+metrics+'</div><p>'+esc(sourceText(tx,dwd,used))+' · Volledig KNMI-etmaal (00–24 UTC). Voorlopige waarden, buiten de historische records en gemiddelden.</p>';
  }
  if(typeof document!=='undefined'){
    const refresh=()=>{if(args&&!document.hidden)render(...args);};
    setInterval(refresh,5*60e3);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('online',refresh);
  }
  return {render,estimate,midnightEstimate,midnightBlock,beaufort,directionName};
})();
if(typeof module!=='undefined')module.exports=FeestdagenDagMos;
