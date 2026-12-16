/* Point forecasts on the existing Weerlab vector basemap; no interpolated snowline. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else factory().install(root);
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const cfg={
    'Oostenrijk en Zwitserland':[
      ['Oostenrijk','at-alpen','lech-zuers ischgl pitztal stubai hintertux kitzbuehel kaprun obertauern hinterstoder bad-kleinkirchheim nassfeld'],
      ['Zwitserland','ch-alpen','champery gstaad zermatt saas-fee grindelwald-wengen engelberg andermatt airolo davos-klosters st-moritz scuol']
    ],
    'Franse Alpen':[['Franse Alpen','fr-alpen','avoriaz chamonix la-clusaz tignes val-thorens alpe-dhuez serre-chevalier vars-risoul isola-2000']],
    'Italiaanse Alpen':[['Italiaanse Alpen','it-alpen','courmayeur breuil-cervinia sestriere limone livigno solda madonna-di-campiglio val-gardena cortina']],
    'Ardennen':[['Ardennen','ardennen','baraque-de-fraiture val-de-wanne ovifat signal-de-botrange baraque-michel manderfeld']],
    'Sauerland':[['Sauerland','sauerland','winterberg willingen altastenberg postwiese bodefeld']]
  };
  const BANDS=['< 1.000','1.000–1.499','1.500–1.999','2.000–2.499','2.500–2.999','≥ 3.000'];
  const numbers=new Intl.NumberFormat('nl-NL',{useGrouping:'always'});
  const fmt=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const hours=3*3600000;
  function classify(m,i,field){
    if(!m||i<0)return {state:'missing'};
    if(field==='snow'){
      const [a,b]=[m.neerslag_cum?.[i-1],m.neerslag_cum?.[i]];
      if(i<1||Date.parse(m.tijden[i])-Date.parse(m.tijden[i-1])!==hours||![a,b].every(Number.isFinite)||b<a-0.01)return {state:'missing'};
      if(b-a<0.0999)return {state:'dry'};
    }
    const value=(field==='snow'?m.sneeuwgrens:m.nulgraden)?.[i];
    if(!Number.isFinite(value)||value<0||value>12000)return {state:'missing'};
    if(Number.isFinite(m.z_orog)&&Math.abs(m.z_orog-value)<=3)
      return {state:'floor',meters:Math.ceil(m.z_orog/50)*50};
    return {state:'value',meters:Math.round(value/50)*50};
  }
  function sameRun(m,run){
    const t=Date.parse(run);
    return !!m&&Array.isArray(m.tijden)&&Number.isFinite(t)&&Date.parse(m.tijden[0])===t;
  }
  function short(v){
    if(v.state==='dry')return 'Droog';
    if(v.state==='missing')return '—';
    return (v.state==='floor'?'≤ ':'')+numbers.format(v.meters)+' m';
  }
  function band(v){
    return Number.isFinite(v.meters)?Math.max(0,Math.min(5,Math.floor((v.meters-500)/500))):6;
  }
  function node(tag,copy,className){
    const n=document.createElement(tag);if(copy!=null)n.textContent=copy;if(className)n.className=className;return n;
  }
  function install(w){
    const root=w.document.getElementById('ws-redactie');
    if(!root)return;
    const siteData=(new URLSearchParams(location.search).get('data')||'https://data.weerlab.nl/wintersport').replace(/\/$/,'');
    const read=path=>fetch(siteData+'/'+path,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Weather feed');return r.json()});
    const areaCache=new Map();
    let catalog;
    const load=()=>catalog||(catalog=read('wintersport_latest.json').catch(e=>{catalog=null;throw e;}));
    const area=id=>{
      if(!areaCache.has(id))areaCache.set(id,read('gebied/'+id+'.json').catch(e=>{areaCache.delete(id);throw e;}));
      return areaCache.get(id);
    };
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(es=>{
      for(const e of es)if(e.isIntersecting){observer.unobserve(e.target);e.target.loadWeatherMap();}
    },{rootMargin:'180px'}):null;
    function build([label,region,idString]){
      const wrap=node('section',null,'ws-height-map');
      wrap.setAttribute('aria-label',label+': nulgradenniveau en sneeuwvalgrens');
      const heading=node('h4',label);
      const controls=node('div',null,'ws-height-controls');
      const timeLabel=node('label','Geldig op ');const times=node('select');timeLabel.append(times);
      const modes=node('div',null,'ws-height-modes');modes.setAttribute('aria-label','Kaartlaag');
      const zero=node('button','0 °C-niveau'),snow=node('button','Sneeuwvalgrens');zero.type=snow.type='button';modes.append(zero,snow);
      controls.append(timeLabel,modes);controls.hidden=true;
      const meta=node('p','Modelkaart laden…','meta ws-height-meta');meta.setAttribute('role','status');
      const panel=node('div',null,'ws-height-canvas');panel.hidden=true;panel.setAttribute('aria-label','Verwachtingskaart '+label);
      const legend=node('div',null,'ws-height-legend');legend.hidden=true;
      BANDS.forEach((s,i)=>legend.append(node('span',s,'ws-height-band-'+i)));
      legend.append(node('span','Droog / geen waarde','ws-height-band-6'));
      const key=node('p','Hoogte boven zee, afgerond op 50 m. Sneeuwvalgrens alleen bij neerslag in de voorafgaande drie uur; ≤ betekent tot op of onder het modelterrein.','meta');
      key.hidden=true;
      const tableWrap=node('details',null,'ws-height-details');tableWrap.hidden=true;
      const tab=node('table');const thead=node('thead'), headrow=node('tr'), body=node('tbody');
      for(const col of ['Plaats','0 °C-niveau','Sneeuwvalgrens']){const th=node('th',col);th.scope='col';headrow.append(th);}
      thead.append(headrow);tab.append(thead,body);tableWrap.append(node('summary','Bekijk beide hoogtes per plaats'),tab);
      const note=node('div',null,'ws-height-foot');
      const status=node('span','','ws-height-grid-status');status.setAttribute('role','status');
      const toggler=node('label',null,'ws-height-grid-toggle'), pointCheckbox=node('input');pointCheckbox.type='checkbox';
      toggler.append(pointCheckbox,node('span','Modelpunten'));toggler.hidden=true;
      note.append(status,toggler);note.hidden=true;
      const reading=node('output','','ws-height-pointer');reading.hidden=true;
      panel.append(reading);
      tableWrap.append(key);
      wrap.append(heading,controls,panel,note,legend,tableWrap,meta);
      let mode='zero', pointRows=[], map=null, layer=null, overlay=null, grid=null, request=0, selectedRun;
      function paint(){
        const stamp=Number(times.value);
        zero.setAttribute('aria-pressed',String(mode==='zero'));snow.setAttribute('aria-pressed',String(mode==='snow'));
        if(layer)layer.clearLayers();body.replaceChildren();
        const pins=[];
        let count=0;
        for(const row of pointRows){
          const i=row.index.get(stamp)??-1, z=classify(row.m,i,'zero'), s=classify(row.m,i,'snow'), v=mode==='zero'?z:s;
          if(v.state!=='missing')count++;
          const name=node('th',row.name);name.scope='row';
          const snowcell=node('td',short(s));
          if(s.state==='value'&&Number.isFinite(row.top)&&s.meters>row.top+50)
            snowcell.append(node('small','Boven de top van het skigebied'));
          const tr=node('tr');tr.append(name,node('td',short(z)),snowcell);body.append(tr);
          if(!layer||(mode==='zero'&&grid))continue;
          const popup=node('div',null,'ws-height-popup');
          popup.append(node('strong',row.name),node('div','0 °C-niveau: '+short(z)),node('div','Sneeuwvalgrens: '+short(s)));
          if(i>=0&&Number.isFinite(row.m.neerslag_cum?.[i-1])&&Number.isFinite(row.m.neerslag_cum?.[i]))
            popup.append(node('small','Neerslag voorafgaande 3 uur: '+new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1}).format(Math.max(0,row.m.neerslag_cum[i]-row.m.neerslag_cum[i-1]))+' mm'));
          const icon=w.L.divIcon({className:'ws-height-pin ws-height-band-'+band(v),html:short(v),iconSize:[57,21],iconAnchor:[28,16]});
          const pin=w.L.marker(row.coords,{icon,alt:row.name+': '+short(v),title:row.name+' · '+short(v)}).bindPopup(popup).addTo(layer);
          pins.push(pin);
        }
        const warn=map?'':' · Kaart niet beschikbaar; zie de tabel.';
        const skipped=idString.split(' ').length-pointRows.length;
        const runFmt=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
        meta.textContent='ECMWF IFS · '+runFmt.format(Date.parse(selectedRun))+' UTC'+
          (skipped?' · '+count+'/'+idString.split(' ').length+' punten beschikbaar':'')+warn;
        legend.hidden=mode!=='snow';
        if(!map)tableWrap.open=true;
      }
      const meters=new Intl.NumberFormat('nl-NL',{useGrouping:'always'});
      function resetPointer(){reading.hidden=true;reading.textContent='';}
      function redraw(){
        if(!grid||!overlay||mode!=='zero')return;
        const stats=w.WSFreezingGrid.draw(w.L,map,overlay,grid,{points:pointCheckbox.checked});
        toggler.hidden=!stats;
        if(!stats){status.textContent='Geen geldige waarden in dit kaartbeeld.';return;}
        const round=n=>meters.format(Math.round(n/50)*50);
        const range=round(stats.min)===round(stats.max)?'Rond '+round(stats.min)+' m':round(stats.min)+'–'+round(stats.max)+' m in beeld';
        status.textContent=stats.drawn?'Contouren om de '+stats.interval+' m':range;
      }
      function inspect(e){
        if(!grid||mode!=='zero')return;
        const v=w.WSFreezingGrid.nearest(grid,e.latlng.lat,e.latlng.lng);
        if(!v){resetPointer();return;}
        reading.textContent=meters.format(Math.round(v.meters/50)*50)+' m · modelpunt';
        reading.hidden=false;
      }
      pointCheckbox.addEventListener('change',redraw);
      function change(){
        const token=++request;grid=null;if(overlay)overlay.clearLayers();
        status.textContent='';note.hidden=mode!=='zero'||!overlay;toggler.hidden=true;resetPointer();paint();
        if(mode!=='zero'||!w.WSFreezingGrid||!overlay)return;
        status.textContent='Contouren laden…';
        w.WSFreezingGrid.fetchField(selectedRun,Number(times.value)).then(frame=>{
          if(token!==request||mode!=='zero')return;
          grid=frame;paint();redraw();
        }).catch(()=>{
          if(token===request)status.textContent='Geen contouren voor dit tijdstip; plaatswaarden blijven zichtbaar.';
        });
      }
      zero.addEventListener('click',()=>{mode='zero';change()});
      snow.addEventListener('click',()=>{mode='snow';change()});
      times.addEventListener('change',change);
      wrap.loadWeatherMap=async()=>{
        try{
          const d=await load();
          selectedRun=d?.bronnen?.ecmwf?.run;
          if(d?.bronnen?.ecmwf?.ok!==true||!Number.isFinite(Date.parse(selectedRun)))throw Error('Modelrun');
          const ids=idString.split(' ');
          const outcomes=await Promise.allSettled(ids.map(area));
          pointRows=outcomes.map((item,k)=>{
            if(item.status!=='fulfilled')return null;
            const r=item.value,g=r.gebied,m=r.modellen?.ecmwf, a=g?.punten?.dal,b=g?.punten?.berg;
            if(g?.id!==ids[k]||g?.regio!==region||typeof g.naam!=='string'||!sameRun(m,selectedRun)||
               ![a?.lat,a?.lon,b?.lat,b?.lon].every(Number.isFinite))return null;
            return {name:g.naam,coords:[(a.lat+b.lat)/2,(a.lon+b.lon)/2],top:b.hoogte,m,index:new Map(m.tijden.map((s,i)=>[Date.parse(s),i]))};
          }).filter(Boolean);
          if(!pointRows.length)throw Error('Geen modelpunten');
          const now=Date.now(), soon=now+96*3600000;
          const valid=[...new Set(pointRows.flatMap(p=>[...p.index.keys()]))].filter(t=>t>=now-3*3600000&&t<=soon).sort((a,b)=>a-b);
          if(!valid.length)throw Error('Oude modeldata');
          for(const t of valid){const o=node('option',fmt.format(t)+' uur');o.value=String(t);times.append(o);}
          times.value=String(valid.find(t=>t>=now)??valid[0]);
          controls.hidden=key.hidden=tableWrap.hidden=false;
          if(w.L&&w.WSFreezingGrid){
            panel.hidden=false;
            try{
              map=w.L.map(panel,{scrollWheelZoom:false,zoomSnap:.25,zoomDelta:.5,maxZoom:12});
              map.fitBounds(pointRows.map(p=>p.coords),{padding:[42,30],maxZoom:9});
              w.WSFreezingGrid.basemap(w.L,map).catch(()=>{map?.getContainer().classList.add('ws-height-missing-base');});
              layer=w.L.layerGroup().addTo(map);
              overlay=w.L.layerGroup().addTo(map);
              map.on('moveend',()=>{resetPointer();redraw();});
              map.on('mousemove click',inspect);map.on('mouseout',resetPointer);
              if(typeof ResizeObserver==='function')new ResizeObserver(()=>map?.invalidateSize({pan:false})).observe(panel);
            }catch{if(map)map.remove();map=null;layer=null;panel.hidden=true;}
          }
          change();
        }catch{meta.textContent='Voor deze regio zijn op dit moment geen actuele hoogtegegevens beschikbaar.';}
      };
      return wrap;
    }
    function attach(){
      root.querySelectorAll('[data-digest] > h3').forEach(h=>{
        const specs=cfg[h.textContent], sibling=h.nextElementSibling;
        if(!specs||!sibling||sibling.dataset.heightMaps)return;
        sibling.dataset.heightMaps='1';
        const cards=specs.map(build);sibling.after(...cards);
        for(const c of cards)if(observer)observer.observe(c);else c.loadWeatherMap();
      });
    }
    w.document.addEventListener('ws-editorial-ready',attach);
    attach();
  }
  return {classify,sameRun,short,band,install};
});