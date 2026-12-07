'use strict';

const $ = id => document.getElementById(id);
const wind = MosmixWind;
const hours = {nacht:'00–06', ochtend:'06–12', middag:'12–18', avond:'18–24'};
const layers = {
  bft: {name:'Windkracht en richting', unit:'Bft', thresholds:[0,3,5,7,9]},
  stoot: {name:'Windstoten', unit:'km/u', thresholds:[0,36,60,84,108]},
};
const colors = ['#367870','#206477','#554b8e','#9a4e21','#9e2949'];
const title = s => s[0].toUpperCase() + s.slice(1);
const localDate = t => wind.day(Date.parse(t));
const format = (t,opt) => new Date(t).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam',...opt});
const showDay = t => format(t,{weekday:'short',day:'numeric',month:'short'});
const partLabel = p => title(p.dagdeel)+' '+hours[p.dagdeel];
const from = v => v.richting===null ? (v.bft===0?'Stil':'Veranderlijk') : wind.compass(v.richting);
const windLabel = v => v ? (v.richting===null?from(v):'Uit '+from(v))+' · '+v.bft+' Bft' : 'Geen verwachting';
const gustLabel = v => v?.stoot==null?'Windstoot onbekend':'Hoogste windstoot '+v.stoot+' km/u';
const [lon0,lat1,cosLat,scale] = GEO.proj;
const project = s => ({x:(s.lon-lon0)*cosLat*scale,y:(lat1-s.lat)*scale});
let data, period, station, activeTip=null, pinned=false, layer='bft', days;
let locations = [];
const periodsOn = date => data.perioden.filter(p=>localDate(p.start)===date);
function el(tag,css,text){
  const node=document.createElement(tag);
  if(css)node.className=css;
  if(text!=null)node.textContent=text;
  return node;
}
function svg(tag,attrs,parent){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  parent.append(node);return node;
}
function color(v){
  if(v==null)return '#798592';
  return colors[layers[layer].thresholds.findLastIndex(min=>v>=min)];
}
function fillRow(body,values){
  const row=body.insertRow();
  for(const val of values)row.insertCell().textContent=val??'—';
  return row;
}
function button(parent,css,fn){
  const b=el('button',css);b.type='button';b.onclick=fn;parent.append(b);return b;
}
function basemap(){
  const g=$('basemap');
  for(const b of GEO.buren)svg('path',{d:b.d,class:'buur'},g);
  svg('path',{d:GEO.nl,class:'nlvlak',id:'nlVlak'},g);
  for(const p of GEO.provincies)svg('path',{d:p.d,class:'prov'},g);
  svg('path',{d:GEO.nl,class:'kust'},g);
}
function extremes(p,key){
  return Object.entries(p.waarden).filter(([,v])=>Number.isFinite(v[key]))
    .sort((a,b)=>b[1][key]-a[1][key]||data.stations[a[0]].naam.localeCompare(data.stations[b[0]].naam));
}
function choosePeriod(p){
  period=p;
  if(!pinned)hideTip();
  render();
}
function renderDates(){
  const date=localDate(period.start), dayBar=$('dagen'), partBar=$('parts');
  // Keep the focus and horizontal scroll position when a date is selected.
  if(!dayBar.childElementCount){
    for(const d of days){
      const matches=periodsOn(d);
      const b=button(dayBar,'',()=>choosePeriod(matches.find(p=>p.dagdeel===period.dagdeel)||matches[0]));
      b.dataset.date=d;b.append(el('b'),el('small','',showDay(matches[0].start)));
    }
  }
  for(const b of dayBar.children){
    const peaks=periodsOn(b.dataset.date).flatMap(p=>extremes(p,layer).slice(0,1).map(([,v])=>v[layer]));
    b.firstChild.textContent=peaks.length?Math.max(...peaks)+' '+layers[layer].unit:'—';
    b.title='Hoogste waarde in de beschikbare dagdelen';
    b.setAttribute('aria-pressed',String(b.dataset.date===date));
  }
  if(partBar.dataset.date!==date){
    partBar.dataset.date=date;partBar.replaceChildren();
    for(const p of periodsOn(date)){
      const b=button(partBar,'',()=>choosePeriod(p));b.dataset.part=p.dagdeel;b.textContent=partLabel(p);
    }
  }
  for(const b of partBar.children)b.setAttribute('aria-pressed',String(b.dataset.part===period.dagdeel));
}
function renderOverview(){
  const ranked=extremes(period,'bft'),gusts=extremes(period,'stoot');
  const box=$('kpis');box.replaceChildren();
  function metric(name,entry,key,unit){
    const card=el('div','kpi'), label=entry?data.stations[entry[0]].naam:'Geen waarde';
    const value=el('div','v',entry?entry[1][key]:'—');if(entry)value.append(el('small','',' '+unit));
    card.append(el('div','l',name),value,el('div','n',label));box.append(card);
  }
  metric('Hoogste windkracht',ranked[0],'bft','Bft');metric('Laagste windkracht',ranked.at(-1),'bft','Bft');
  metric('Zwaarste windstoot',gusts[0],'stoot','km/u');
  const card=el('div','kpi');card.append(el('div','l','Stations met verwachting'),el('div','v',Object.keys(period.waarden).length),el('div','n',partLabel(period)+' uur'));box.append(card);
  $('validity').textContent=showDay(period.start)+' · '+partLabel(period)+' uur';
  $('info').textContent='Geldig voor '+$('validity').textContent+' · Nederlandse tijd';
  $('kaartTitel').textContent=layers[layer].name;
}
function markerText(v){
  if(layer==='stoot')return v.stoot??'—';
  return (v.richting===null?(v.bft===0?'Stil':'Var'):from(v))+' '+v.bft;
}
function renderMap(){
  const points=$('points');
  if(!points.childElementCount){
    for(const s of locations){
      const g=svg('g',{transform:'translate('+s.x+' '+s.y+')',class:'station',role:'button',tabindex:'0','data-id':s.id},points);
      svg('circle',{r:14,fill:'transparent'},g);
      svg('circle',{r:7,class:'st'},g);
      svg('text',{x:10,y:0,class:'map-value'},g);
      svg('text',{x:10,y:17,class:'stl'},g).textContent=s.naam;
      g.onfocus=()=>{if(!pinned)showTip(s,0)};
      g.onblur=()=>{if(!pinned)hideTip()};
      g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pin(s,0)}};
    }
  }
  for(const g of points.children){
    const id=g.dataset.id,v=period.waarden[id];
    g.style.display=v?'':'none';
    if(!v)continue;
    g.setAttribute('aria-label',data.stations[id].naam+' · '+windLabel(v)+' · '+gustLabel(v));
    g.querySelector('.st').setAttribute('fill',color(v[layer]));
    const text=g.querySelector('.map-value');text.textContent=markerText(v);text.style.display=$('waarden').checked?'':'none';
    g.querySelector('.stl').style.display=$('namen').checked?'':'none';
  }
  const legend=$('legend');legend.replaceChildren(el('b','leg-titel',layers[layer].name+' ('+layers[layer].unit+')'));
  layers[layer].thresholds.forEach((v,i,seq)=>{
    const chip=el('span'), swatch=el('i');swatch.style.backgroundColor=colors[i];
    chip.append(swatch,seq[i+1]!=null?v+'–'+(seq[i+1]-1):'≥ '+v);legend.append(chip);
  });
  if(activeTip)showTip(activeTip.s,activeTip.km,activeTip.pointer);
}
function hideTip(){
  pinned=false;activeTip=null;$('tip').hidden=true;$('focusRing').setAttribute('visibility','hidden');
}
function showTip(s,km,pointer){
  const v=period.waarden[s.id];
  if(!v){hideTip();return}
  activeTip={s,km,pointer};
  $('tipNaam').textContent=s.naam;
  $('tipLoc').textContent=(km>=1?'Dichtstbijzijnd station · '+Math.round(km)+' km · ':'')+showDay(period.start)+' · '+partLabel(period)+' uur';
  $('tipWind').textContent=windLabel(v);
  $('tipStoot').textContent=gustLabel(v)+(v.richting!=null?' · uit '+v.richting+'°':'');
  const tip=$('tip'), map=$('kaart'), wrap=map.parentElement;
  tip.classList.toggle('vast',pinned);tip.hidden=false;$('tipSluit').hidden=!pinned;
  const anchor=new DOMPoint(s.x,s.y).matrixTransform(map.getScreenCTM());
  const rect=wrap.getBoundingClientRect();
  const at=(!pinned && pointer) || {clientX:anchor.x,clientY:anchor.y};
  const left=at.clientX-rect.left+14,top=at.clientY-rect.top+12;
  tip.style.left=Math.max(2,Math.min(left,rect.width-tip.offsetWidth-2))+'px';
  tip.style.top=Math.max(2,Math.min(top,rect.height-tip.offsetHeight-2))+'px';
  const ring=$('focusRing');ring.setAttribute('cx',s.x);ring.setAttribute('cy',s.y);
  ring.setAttribute('visibility','visible');ring.setAttribute('class',pinned?'sel':'hov');
}
function atPointer(e){
  const map=$('kaart'), pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse());
  const marker=e.target.closest('.station');
  if(marker)return {s:locations.find(s=>s.id===marker.dataset.id),km:0};
  let nearest,dist=Infinity;
  for(const s of locations){
    if(!period.waarden[s.id])continue;
    const d=Math.hypot(s.x-pt.x,s.y-pt.y);
    if(d<dist){dist=d;nearest=s}
  }
  const km=dist*111/scale;
  if(!nearest||(!$('nlVlak').isPointInFill(pt)&&km>8))return null;
  return {s:nearest,km};
}
function pin(s,km,e){
  pinned=true;station=s.id;$('station').value=station;
  renderStation();showTip(s,km,e);
}
function renderStation(){
  const name=data.stations[station].naam, today=periodsOn(localDate(period.start)),v=period.waarden[station];
  $('summary').replaceChildren(windLabel(v),el('span','',name+' · '+gustLabel(v)));
  $('rows').replaceChildren();
  for(const p of today){
    const w=p.waarden[station],r=fillRow($('rows'),[title(p.dagdeel),w?from(w):'—',w?.bft,w?.stoot]);
    if(p===period)r.className='selected';
  }
  $('grafTitel').textContent='Verloop · '+name;
  $('grafSub').textContent=layers[layer].name+' per '+period.dagdeel+' ('+layers[layer].unit+')';
  const g=$('graf');g.replaceChildren();g.setAttribute('aria-label',$('grafSub').textContent+' in '+name);
  const values=days.map(d=>periodsOn(d).find(p=>p.dagdeel===period.dagdeel)?.waarden[station]?.[layer]);
  const top=Math.max(layer==='bft'?2:10,...values.filter(Number.isFinite));
  const x=i=>30+305*i/Math.max(1,days.length-1),y=v=>126-104*v/top;
  for(const val of [0,Math.ceil(top/2),top]){
    svg('line',{x1:28,x2:342,y1:y(val),y2:y(val),class:'rl'},g);
    svg('text',{x:22,y:y(val)+3,'text-anchor':'end',class:'as'},g).textContent=val;
  }
  let path='',start=true;
  values.forEach((v,i)=>{
    if(!Number.isFinite(v)){start=true;return}
    path+=(start?'M':'L')+x(i)+' '+y(v)+' ';start=false;
  });
  svg('path',{d:path,class:'lt'},g);
  days.forEach((day,i)=>{
    svg('text',{x:x(i),y:146,'text-anchor':'middle',class:'as'},g).textContent=format(day+'T12:00Z',{weekday:'short'});
    if(Number.isFinite(values[i]))svg('circle',{cx:x(i),cy:y(values[i]),r:day===localDate(period.start)?5:3,class:'tx-punt'},g);
  });
}
function renderLists(){
  const list=$('ranking'),ranked=extremes(period,layer);list.replaceChildren();
  $('topSub').textContent=(layer==='bft'?'Hoogste windkracht':'Zwaarste windstoten')+' · '+partLabel(period);
  for(const [i,[id,v]] of ranked.slice(0,10).entries()){
    const item=el('li');item.tabIndex=0;item.setAttribute('role','button');
    const swatch=el('span','sw');swatch.style.backgroundColor=color(v[layer]);
    item.append(el('span','nr',i+1),swatch,el('span','nm',data.stations[id].naam),el('b','',v[layer]+' '+layers[layer].unit));
    item.onclick=()=>pin(locations.find(s=>s.id===id),0);
    item.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();item.click()}};
    list.append(item);
  }
  $('allStations').replaceChildren();
  for(const s of locations){
    const v=period.waarden[s.id];fillRow($('allStations'),[s.naam,v?from(v):'—',v?.bft,v?.stoot]);
  }
  const report=data.verificatie;$('quality').textContent=report.vanaf+' t/m '+report.tot+' · '+report.stations+' stations · chronologisch getoetst';
  $('scores').replaceChildren();
  for(const [key,name,unit] of [['speed','Windsnelheid',' m/s'],['direction','Windrichting','°'],['gust','Windstoot',' km/u']]){
    const scores=report.per_dagdeel[period.dagdeel]?.[key];
    fillRow($('scores'),[name,...['mos','dwd'].map(src=>scores?scores[src].toLocaleString('nl-NL')+unit:'—')]);
  }
}
function renderMinis(){
  $('miniDate').textContent=showDay(period.start)+' · '+layers[layer].name;
  $('minis').replaceChildren();
  for(const p of periodsOn(localDate(period.start))){
    const b=button($('minis'),'mini',()=>choosePeriod(p));b.setAttribute('aria-pressed',String(p===period));
    b.append(el('h3','',partLabel(p)));
    const pic=svg('svg',{viewBox:'0 0 851 1000','aria-hidden':'true'},b);
    svg('use',{href:'#basemap'},pic);
    for(const s of locations){
      const val=p.waarden[s.id]?.[layer];
      if(val!=null)svg('circle',{cx:s.x,cy:s.y,r:17,fill:color(val)},pic);
    }
    const peak=extremes(p,layer)[0];b.append(el('div','m-kpi',peak?'Hoogste '+peak[1][layer]+' '+layers[layer].unit:'Geen waarden'));
  }
}
function render(){
  renderDates();renderOverview();renderMap();renderStation();renderLists();renderMinis();
}
async function load(){
  const local=/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const r=await fetch((local?'wgt/':'https://data.weerlab.nl/')+'wgt_wind.json',{cache:'no-cache'});
  if(!r.ok)throw Error('HTTP '+r.status);
  data=await r.json();period=data.perioden.find(p=>Date.parse(p.einde)>Date.now());
  if(!period)throw Error('alle dagdelen zijn verstreken');
  days=[...new Set(data.perioden.map(p=>localDate(p.start)))];
  locations=Object.entries(data.stations).map(([id,s])=>({...s,id,...project(s)})).sort((a,b)=>a.naam.localeCompare(b.naam));
  for(const s of locations)$('station').add(new Option(s.naam,s.id));
  station=data.stations['260']?'260':locations[0].id;$('station').value=station;
  $('runtime').textContent='MOS/MIX-run '+format(data.run,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+' uur · Nederlandse tijd';
  const stale=Date.now()-Date.parse(data.run)>86400000;
  $('statusBadge').className='badge '+(stale?'oud':'ok');$('status').textContent=stale?'Verouderde run':'Actuele run';
  $('content').hidden=false;basemap();render();
}
for(const b of document.querySelectorAll('[data-route]')){
  b.onclick=()=>{
    if(window.parent!==window&&/\/beta_temperaturen(?:\.html)?$/.test(new URL(document.referrer||location.href).pathname))parent.location.hash=b.dataset.route;
    else location.href='beta_temperaturen.html#'+b.dataset.route;
  };
}
$('terugLink').hidden=window.self!==window.top;
try{const theme=localStorage.getItem('weerlab_theme');if(['dark','light'].includes(theme))document.documentElement.dataset.theme=theme}catch{}
$('themaBtn').onclick=()=>{
  const current=document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
  const next=current==='dark'?'light':'dark';document.documentElement.dataset.theme=next;
  try{localStorage.setItem('weerlab_theme',next)}catch{}
};
$('uitlegBtn').onclick=()=>$('uitleg').showModal();$('uitlegSluit').onclick=()=>$('uitleg').close();
$('station').onchange=()=>{hideTip();station=$('station').value;renderStation()};
for(const b of document.querySelectorAll('[data-layer]')){
  b.onclick=()=>{layer=b.dataset.layer;for(const btn of document.querySelectorAll('[data-layer]'))btn.setAttribute('aria-pressed',String(btn===b));if(period)render()};
}
for(const id of ['waarden','namen'])$(id).onchange=()=>{if(period)renderMap()};
$('kaart').onpointermove=e=>{
  if(pinned||e.pointerType==='touch')return;
  const match=atPointer(e);if(match)showTip(match.s,match.km,e);else hideTip();
};
$('kaart').onpointerleave=()=>{if(!pinned)hideTip()};
$('kaart').onclick=e=>{
  const match=atPointer(e);if(match)pin(match.s,match.km,e);else hideTip();
};
$('tipSluit').onclick=hideTip;document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip()});
load().catch(e=>{$('content').hidden=true;$('status').textContent='Geen gegevens';$('statusBadge').className='badge oud';$('melding').textContent='De windverwachting kon niet worden geladen ('+e.message+').';$('melding').hidden=false});
