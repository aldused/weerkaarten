/* Browser counterpart to the native Weerlab App views. */
(() => {
 'use strict';
 const H=3600000, defaults=WP.SOURCES.slice(1).map(([id])=>id);
 let mode='week', span=24, metric='temp', chosen=new Set(defaults), day=null;
 const fields={temp:'Temperatuur',rain:'Neerslag',kn:'Wind',gust:'Windstoten',p:'Luchtdruk'};
 const html=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
 const format=(k,h)=>{
   const v=h?.[k];if(!Number.isFinite(v))return '–';
   if(k==='temp')return new Intl.NumberFormat('nl-NL',{minimumFractionDigits:1,maximumFractionDigits:1}).format(WP.tconv(v))+'°';
   if(k==='rain')return WP.fR(v);if(k==='p')return WP.fP(v);if(k==='gust')return WP.fG(v);
   return (Number.isFinite(h.dir)?WP.compass(h.dir)+' ':'')+WP.fW(v);
 };
 function index(f,k){
   return new Map((f?.hours||[]).filter(h=>Number.isFinite(h[k])&&(!['rain','gust'].includes(k)||h.interval===H))
      .map(h=>[+(f.sourceIssued?h.start:h.date),h]));
 }
 const fmtTime=(t,c)=>WP.hm(new Date(t),c.tz);
 function sourceStamp(f,c){
   if(f?.modelRun)return 'Run '+WP.hm(new Date(f.modelRun),'UTC')+' UTC';
   if(f?.sourceIssued)return 'Bron '+WP.hm(new Date(f.sourceIssued),c.tz);
   if(f?.wpPlace&&f.wpPlace!==c.name)return f.wpPlace;
   if(f?.fetched)return 'Opgehaald '+WP.hm(new Date(f.fetched),c.tz);
   return 'Ophalen…';
 }
 function compare(target,ctx){
   const {c}=ctx, sources=WP.SOURCES.filter(([id])=>chosen.has(id)), periodic=['rain','gust'].includes(metric);
   const models=sources.map(([id])=>ctx.forecast(id)), vals=models.map(f=>index(f,metric)),
     now=Math.floor(Date.now()/H)*H;
   const control=(name,body)=>'<div class="app-control"><span>'+name+'</span>'+body+'</div>';
   const old=target.querySelector('.app-scroll')?.scrollTop||0;
   target.innerHTML='<div class="app-mode-inner"><div class="app-controls"><strong>'+html(c.name)+'</strong>'+
     control('Element','<select id="app-element" aria-label="Weerelement">'+Object.entries(fields).map(([k,t])=>'<option value="'+k+'" '+(k===metric?'selected':'')+'>'+t+'</option>').join('')+'</select>')+
     control('Vooruit','<div class="app-segments">'+[12,24,48].map(n=>'<button data-span="'+n+'" aria-pressed="'+(span===n)+'">'+n+' uur</button>').join('')+'</div>')+
     '<details class="app-model-menu"><summary>Modellen</summary><div>'+WP.SOURCES.map(([id])=>'<label><input type="checkbox" value="'+id+'" '+(chosen.has(id)?'checked':'')+' '+(chosen.has(id)&&chosen.size<=2?'disabled':'')+'> '+html(WP.SHORT[id])+'</label>').join('')+
     '<button id="app-default">Standaardmodellen tonen</button></div></details><button id="app-reload" aria-label="Getoonde modellen vernieuwen">⟳</button></div>'+
     '<p class="app-note">'+html(fields[metric])+(periodic?' in het uur vóór de aangegeven tijd.':' op het aangegeven tijdstip.')+' Een streepje betekent: geen vergelijkbare waarde.</p>'+
     (metric!=='temp'&&chosen.has('specialeMOS')?'<p class="app-note">Speciale MOS/MIX: '+(metric==='kn'||metric==='gust'?'wind alleen per dagdeel.':'geen uurwaarden voor dit element.')+' <button id="app-to-temp">Toon temperatuur</button></p>':'')+
     '<div class="app-scroll"><table class="app-table" style="--model-count:'+sources.length+'"><thead><tr><th scope="col">Tijd<small>Lokale tijd</small></th>'+
     sources.map(([id],i)=>'<th scope="col" class="'+(id==='specialeMOS'?'app-mos':'')+'">'+html(WP.SHORT[id])+'<small>'+
       html(ctx.error(id)?(models[i]?'Vernieuwen mislukt':'Geen gegevens'):sourceStamp(models[i],c))+'</small>'+
       (id==='harmonie46'?'<small>Testmodel</small>':'')+(models[i]?.partial?'<small>Deels beschikbaar</small>':'')+'</th>').join('')+
     '</tr></thead><tbody>'+Array.from({length:span},(_,i)=>{const t=now+i*H, d=new Date(t);
      return '<tr><th scope="row">'+fmtTime(t,c)+'<small>'+WP.wdShort(d,c.tz)+' '+WP.ddmm(d,c.tz)+'</small></th>'+
       vals.map(col=>{const v=format(metric,col.get(t));return '<td class="'+(v==='–'?'app-missing':'')+'">'+html(v)+'</td>';}).join('')+'</tr>';
     }).join('')+'</tbody></table></div></div>';
   target.querySelector('.app-scroll').scrollTop=old;
   target.querySelector('#app-element').onchange=e=>{metric=e.target.value;ctx.draw();};
   target.querySelectorAll('[data-span]').forEach(b=>b.onclick=()=>{span=Number(b.dataset.span);ctx.draw();});
   target.querySelectorAll('.app-model-menu input').forEach(b=>b.onchange=()=>{
      if(b.checked)chosen.add(b.value);else if(chosen.size>2)chosen.delete(b.value);ctx.draw();ctx.load();
   });
   target.querySelector('#app-default').onclick=()=>{chosen=new Set(defaults);ctx.draw();ctx.load();};
   target.querySelector('#app-reload').onclick=()=>ctx.load(true);
   const reset=target.querySelector('#app-to-temp');if(reset)reset.onclick=()=>{metric='temp';ctx.draw();};
 }
 function daily(target,ctx){
   const {c,f}=ctx, time=Date.now(), tz=c.tz, today=WP.todayStart(tz), keys=[...new Set((f?.hours||[]).filter(h=>+h.date>=time).map(h=>WP.ymd(h.start,tz)))].sort();
   if(day&&!keys.includes(day))day=null;
   const start=day?+WP.todayStart(tz,new Date(day+'T12:00Z')):Math.floor(time/H)*H;
   const end=day?+WP.addDays(new Date(start),1,tz):start+24*H;
   const iv=new Map((f?.hours||[]).filter(h=>h.interval===H).map(h=>[+h.start,h])), tm=index(f,'temp'), wk=index(f,'kn'), pr=index(f,'p');
   const count=Math.round((end-start)/H), times=Array.from({length:count},(_,i)=>start+i*H);
   const mos=ctx.source==='specialeMOS', details=ctx.detail?.data;
   const sourceData=(t,k)=>details?.values.get(t)?.[k];
   const percent=v=>Number.isFinite(v)?Math.round(v)+'%':'–';
   const mosRows=[
     ['Luchttemperatuur · 2 m',t=>format('temp',tm.get(t))],
     ['Grondtemperatuur · 10 cm',t=>format('temp',{temp:sourceData(t,'t10')})],
     ['Kans op grondvorst',t=>percent(sourceData(t,'frost'))],
     ['Verwacht zicht',t=>sourceData(t,'visibility')??'–'],
     ['Kans op mist · zicht < 1 km',t=>percent(sourceData(t,'fog'))],
   ];
   const weather=ctx.forecast('weatherpro'),wpIntervals=new Map((weather?.hours||[]).filter(h=>h.interval===H).map(h=>[+h.start,h])), wpP=index(weather,'p');
   const supplements=[['Neerslag',t=>format('rain',wpIntervals.get(t))],['Neerslagkans',t=>percent(wpIntervals.get(t)?.prob)],['Luchtdruk',t=>format('p',wpP.get(t))]];
   function hourTable(rows){
     return '<table class="app-table app-hour-table"><thead><tr><th>Lokale tijd</th>'+
       times.map(t=>'<th scope="col">'+fmtTime(t,c)+'</th>').join('')+'</tr></thead><tbody>'+
       rows.map(([n,value])=>'<tr><th scope="row">'+html(n)+'</th>'+times.map(t=>{const v=value(t);return '<td class="'+(v==='–'?'app-missing':'')+'">'+html(v)+'</td>';}).join('')+'</tr>').join('')+'</tbody></table>';
   }
   const dayOptions='<option value="">Komende 24 uur</option>'+keys.map(k=>'<option value="'+k+'" '+(day===k?'selected':'')+'>'+WP.wdLong(new Date(k+'T12:00Z'),tz)+' '+WP.ddmm(new Date(k+'T12:00Z'),tz)+'</option>').join('');
   target.innerHTML='<div class="app-mode-inner"><div class="app-controls"><strong>'+html(c.name)+'</strong><label>Dag <select id="app-day">'+dayOptions+'</select></label></div>'+
     '<p class="app-note">'+(ctx.source==='weatherpro'?ctx.wpSource:html(WP.SHORT[ctx.source]||ctx.source))+' · '+html(sourceStamp(f,c))+' · Een streepje betekent: geen waarde beschikbaar.</p>'+
     (f?.sourceIssued&&f.periods?.length?'<div class="app-periods"><strong>Wind per dagdeel · '+html(f.station)+'</strong><div>'+
       f.periods.filter(w=>+w.start<end&&+w.end>start).map(w=>'<span>'+html(w.label)+' '+fmtTime(+w.start,c)+'–'+fmtTime(+w.end,c)+': '+html(WP.compass(w.richting))+' '+(w.bft??'–')+' Bft'+(Number.isFinite(w.stoot)?' · stoten '+w.stoot+' km/u':'')+'</span>').join('')+'</div></div>':'')+
     (mos?'<h3 class="app-source-heading">Speciale MOS/MIX · per uur</h3>'+
       '<div class="app-scroll app-horizontal">'+hourTable(mosRows)+'</div>'+
       '<p class="app-note">'+(ctx.detail?.loading?'Extra MOS-gegevens worden geladen…':details?.stamps.length?details.stamps.map(([label,stamp])=>html(label)+' bijgewerkt om '+fmtTime(Date.parse(stamp),c)).join(' · '):'Extra MOS-gegevens niet beschikbaar.')+'</p>'+
       '<h3 class="app-source-heading app-wp-heading">Aanvullend · '+ctx.wpSource+'</h3>'+
       '<p class="app-note">Neerslag en luchtdruk komen niet uit Speciale MOS/MIX. Hieronder staan de WeatherPro-waarden, apart vermeld.</p>'+
       (weather?'<div class="app-scroll app-horizontal">'+hourTable(supplements)+'</div>':'<p class="app-note">WeatherPro is nog niet beschikbaar voor deze plaats.</p>')
       :'<div class="app-scroll app-horizontal">'+hourTable([['Temperatuur',t=>format('temp',tm.get(t))],['Neerslag',t=>format('rain',iv.get(t))],['Wind',t=>format('kn',wk.get(t))],['Windstoten',t=>format('gust',iv.get(t))],['Luchtdruk',t=>format('p',pr.get(t))]])+'</div>')+
     '<p class="app-note">Neerslag hoort bij het uur dat in de kolom begint. Een langere neerslagperiode wordt niet als uurwaarde ingevuld.</p></div>';
   target.querySelector('#app-day').onchange=e=>{day=e.target.value||null;ctx.draw();};
 }
 window.WeerlabAppView={
   get mode(){return mode;},sources:()=>[...chosen],
   pick(next){mode=next;document.body.dataset.appMode=mode;document.querySelectorAll('[data-app-mode-btn]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.appModeBtn===mode)));},
   forDate(d,c){day=WP.ymd(d,c.tz);this.pick('hours');},
   render(target,ctx){if(mode==='compare')compare(target,ctx);else daily(target,ctx);}
 };
})();
