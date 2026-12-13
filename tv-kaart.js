/* TV kaart · bestaande MOS-vooruitzichten, met actuele Weerlab-bestanden.
   De in de ontwerpproef opgenomen uurwaarden worden hier niet geladen. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const fin = Number.isFinite;
  const zone = 'Europe/Amsterdam';
  const kalender = new Intl.DateTimeFormat('sv-SE',{timeZone:zone});
  const klok = new Intl.DateTimeFormat('nl-NL',{timeZone:zone,hour:'2-digit',hourCycle:'h23'});
  const datum = (dag, opties) => new Date(dag+'T12:00Z').toLocaleDateString('nl-NL',{timeZone:zone,...opties});
  const kort = dag => datum(dag,{weekday:'short',day:'numeric',month:'short'}).replaceAll('.','');
  const lang = dag => datum(dag,{weekday:'long',day:'numeric',month:'long'});
  const plus = (dag,n=1) => new Date(Date.parse(dag+'T12:00Z')+n*86400000).toISOString().slice(0,10);
  // Alle vensters gebruiken Nederlandse klokuren. Ook op dagen van 23 en 25 uur
  // wordt elk eindpunt apart omgerekend. De grenzen vallen buiten 02.00–03.00.
  function tijdstip(dag,uur){
    const basis=Date.parse(dag+'T00:00Z')+uur*3600000;
    const verschil=(Number(klok.format(basis))-uur+24)%24;
    return basis-verschil*3600000;
  }
  // Houd de zes vertrouwde tv-namen, met de stations van de uitgebreide kaarten.
  const plaatsen=[
    ['Den Helder','Den Helder','denhelder'], ['Eelde','Eelde','eelde'],
    ['Utrecht','De Bilt','debilt'], ['Enschede','Twenthe','enschede'],
    ['Vlissingen','Vlissingen','vlissingen'], ['Maastricht','Maastricht','maastricht']
  ].map(([naam,station,key])=>{
    const [,lat,lon]=WeerlabMosStations.KNMI.find(([id])=>id===station);
    return {naam,station,key,lat,lon};
  });
  const precies=v=>v.toFixed(1).replace('.',',');
  const {eigen,WIND_KUST:kust,DATA}=WeerlabMosStations;
  const richtingen='N NNO NO ONO O OZO ZO ZZO Z ZZW ZW WZW W WNW NW NNW'.split(' ');
  const gemiddelde=waarden=>waarden.length?waarden.reduce((a,b)=>a+b,0)/waarden.length:null;
  // Rond halve graden van nul af, ook bij vorst. Reken verder met de bronwaarde.
  const heleGraden=v=>Math.sign(v)*Math.round(Math.abs(v));
  const graden=v=>fin(v)?heleGraden(v)+'°':'–';
  const bronnen={...eigen,symbolen:DATA+'weatherpro_uur.json',klimaat:'normalen_1991_2020.json'};
  function temperaturen(bron,nacht){
    const velden=new Map(),r=bron?.rooster;
    if(!r?.iy?.length||r.ix?.length!==r.iy.length)return velden;
    const cellen=plaatsen.map(({lat,lon})=>WeerlabMosStations.celVoor(r,lat,lon));
    for(const rij of (nacht?bron.nachten:bron.dagen)||[]){
      const inhoud=nacht?rij?.tn:rij?.txmax;
      if(typeof inhoud!=='string'||!rij.label)continue;
      let bytes;
      try{bytes=Uint8Array.from(atob(inhoud),c=>c.charCodeAt(0));}catch{continue;}
      if(bytes.length!==2*r.iy.length)continue;
      const view=new DataView(bytes.buffer);
      const waarden=r.iy.map((_,i)=>WeerlabMosStations.temperatuur(view.getInt16(i*2,true)));
      velden.set(rij.label,{
        plaatsen:cellen.map(i=>i===null?null:waarden[i]),
        gemiddeld:gemiddelde(waarden.filter(fin)),gemeten:rij.gemeten_tot_utc
      });
    }
    return velden;
  }

  // Wind-MOS werkt per dagdeel. Voor de spreiding tellen alle geldige
  // windkrachten mee, voor de richting alleen paren met een bekende richting.
  function windband(bron,start,eind,regio){
    const snelheden=[],stations=new Set();
    let x=0,y=0;
    for(const p of bron?.perioden||[]){
      if(!(Date.parse(p.start)<eind && Date.parse(p.einde)>start))continue;
      for(const [id,w] of Object.entries(p.waarden||{})){
        const naam=bron.stations?.[id]?.naam;
        if(!naam || (regio && kust.has(naam)!==(regio==='zee')))continue;
        if(!Number.isInteger(w?.bft)||w.bft<0||w.bft>12)continue;
        stations.add(id);snelheden.push(w.bft);
        if(!fin(w.richting)||w.richting<0||w.richting>360)continue;
        const rad=w.richting*Math.PI/180;
        x+=Math.sin(rad)*w.bft;y+=Math.cos(rad)*w.bft;
      }
    }
    if(!snelheden.length)return {tekst:'–',aantal:0};
    const laag=Math.min(...snelheden),hoog=Math.max(...snelheden);
    const hoek=Math.hypot(x,y)>1e-8?(Math.atan2(x,y)*180/Math.PI+360)%360:null;
    const richting=fin(hoek)?richtingen[Math.round(hoek/22.5)%16]+' ':'';
    return {tekst:richting+(laag===hoog?laag:laag+'–'+hoog)+' Bft',hoek,aantal:stations.size};
  }
  function pijl(svg,w,kaart){
    svg.style.display=fin(w.hoek)?'':'none';
    const pad=svg.querySelector('path');
    if(fin(w.hoek))pad.setAttribute('transform','rotate('+(w.hoek-270).toFixed(1)+(kaart?'':' 24.5 24.5')+')');
    else pad.removeAttribute('transform');
  }
  // Van WeatherPro gaan uitsluitend de neerslag en bewolking naar de symboolkeuze.
  // De stationstemperatuur en wind blijven ook bij ontbrekende MOS-waarden gescheiden.
  function symboolGegevens(bron){
    const land=new Set(Object.values(bron?._meta?.stations||{}));
    if(!land.size)for(const {key} of plaatsen)land.add(key);
    const uren=new Map();
    for(const key of new Set([...land,...plaatsen.map(p=>p.key)])){
      const reeks=bron?.[key]?.data;
      if(Array.isArray(reeks))uren.set(key,reeks.filter(Boolean).map(({iso,rr,n})=>({iso,rr,n})));
    }
    return {land,uren,tijd:bron?._meta?.fetched};
  }
  // Uurdrempels uit het meegeleverde kaartenscript.
  function weer(uurwaarden,start,eind,nacht=false){
    const uren=(uurwaarden||[]).filter(r=>{
      const t=Date.parse(r?.iso);
      return t>=start&&t<eind&&fin(r.rr)&&r.rr>=0&&fin(r.n)&&r.n>=0&&r.n<=8;
    });
    if(uren.length<4)return null;
    const nat=uren.reduce((t,r)=>t+r.rr,0)>=.2;
    const helder=uren.filter(r=>r.n<=5).length>=uren.length*.3;
    if(nat)return helder&&!nacht?'sunrain':'rain';
    if(gemiddelde(uren.map(r=>r.n))<=3.5)return nacht?'moon':'sun';
    return helder?(nacht?'mooncloud':'partly'):'cloud';
  }
  const weertekst={sun:'zon',partly:'zon en wolken',sunrain:'zon en buien',rain:'regen of buien',
    cloud:'bewolkt',moon:'helder',mooncloud:'opklaringen'};
  function kaartIcoon(vak,type,id){
    vak.replaceChildren();
    if(!type)return;
    const bron=$('weersymbool').content.querySelector('svg');
    const g=bron.firstElementChild.cloneNode(true);
    const zon=g.querySelector('g[mask]'),masker=g.querySelector('mask');
    masker.id='wm-icon-mask-'+id;zon.setAttribute('mask','url(#'+masker.id+')');
    if(!['rain','sunrain'].includes(type))g.lastElementChild.remove();
    if(type==='moon'||type==='mooncloud')zon.replaceChildren(bron.querySelector('[data-maan]').cloneNode(true));
    if(type==='cloud'||type==='rain'){zon.remove();g.querySelector('defs').remove();}
    if(type==='sun'||type==='moon'){
      g.replaceChildren(zon.firstElementChild);
      g.firstElementChild.setAttribute('transform',type==='sun'?'translate(-25 20)':'translate(-26 18)');
    }
    vak.append(g);
  }
  function tabelIcoon(vak,type){
    if(!type){vak.textContent='–';return;}
    const svg=$('tabelsymbool').content.firstElementChild.cloneNode(true);
    const label=({rain:'Bewolkt met regen of buien',sunrain:'Zon en enkele buien',sun:'Zonnig',partly:'Zon en wolken',cloud:'Bewolkt'})[type];
    svg.setAttribute('aria-label',label);svg.querySelector('title').textContent=label;
    if(!['sunrain','rain'].includes(type))svg.lastElementChild.remove();
    if(type==='cloud'||type==='rain')svg.querySelector('g').remove();
    if(type==='sun'){svg.lastElementChild.remove();svg.querySelector('g').setAttribute('transform','translate(-7 8)');}
    vak.replaceChildren(svg);
  }
  // Zonsopkomst en -ondergang voor Utrecht, zoals in de oorspronkelijke proef.
  function zon(dag){
    const n=1+(Date.parse(dag)-Date.parse(dag.slice(0,4)+'-01-01'))/86400000;
    const g=2*Math.PI/365*(n-1),{sin,cos}=Math;
    const eq=229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g));
    const decl=.006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)-.002697*cos(3*g)+.00148*sin(3*g);
    const lat=52.091*Math.PI/180;
    const ha=Math.acos(cos(90.833*Math.PI/180)/(cos(lat)*cos(decl))-Math.tan(lat)*Math.tan(decl))*180/Math.PI;
    const middag=720-4*5.121-eq+(Date.parse(dag+'T12:00Z')-tijdstip(dag,12))/60000;
    const hm=t=>[Math.floor(Math.round(t)/60),Math.round(t)%60].map(k=>String(k).padStart(2,'0')).join(':');
    return '☀  ▲ '+hm(middag-4*ha)+'   ▼ '+hm(middag+4*ha);
  }
  function kaart(i,vandaag,morgen,data){
    const nacht=i===1,dag=i===2?morgen:vandaag;
    const paneel=$('wm-panel-'+i),svg=paneel.querySelector('svg');
    const titel=['Vandaag','Vannacht','Morgen'][i];
    const periode=nacht?kort(vandaag)+' → '+kort(morgen):kort(dag);
    const datumregel=nacht?periode+' '+morgen.slice(0,4):lang(dag);
    document.querySelector('[data-map="'+i+'"]').textContent=titel+' · '+periode;
    $('wm-title-'+i).textContent=titel+' · '+datumregel;
    const tekst=y=>svg.querySelector('text[y="'+y+'"]');
    tekst(206).textContent=titel.toLowerCase();
    tekst(237).textContent=datumregel;
    tekst(237).removeAttribute('textLength');
    if(tekst(237).getComputedTextLength()>326){
      tekst(237).setAttribute('textLength',326);tekst(237).setAttribute('lengthAdjust','spacingAndGlyphs');
    }
    const veld=(nacht?data.tn:data.tx).get(dag);
    const uitleg=nacht?'TN-MOS · minimum op 2 m tussen 18.00 en 09.00 uur':'TX-MOS · maximum op 2 m';
    tekst(1040).textContent='Weerlab · MOS/MIX  |  '+uitleg;
    paneel.querySelector('figcaption').textContent=titel+' · '+datumregel+' · '+uitleg;
    if(!nacht)tekst(932).textContent=zon(dag);
    const start=tijdstip(dag,nacht?18:9),eind=tijdstip(nacht?morgen:dag,nacht?9:18);
    let wind=windband(data.wind,start,eind);
    let gebied='Nederland';
    // Als overdag al uit de actuele run is verdwenen, benoem de avond expliciet.
    if(i===0&&!wind.aantal&&Date.now()>=tijdstip(dag,17)){
      const avond=windband(data.wind,eind,tijdstip(morgen,0));
      if(avond.aantal){wind=avond;gebied='Nederland · avond';}
    }
    pijl(svg.querySelector('g[transform="translate(466 321)"]'),wind,true);
    tekst(319).textContent=wind.tekst;tekst(348).textContent=gebied;
    const regels=paneel.querySelectorAll('li');
    svg.querySelectorAll('.wm-icon').forEach((vak,j)=>{
      const {naam,station,key}=plaatsen[j],v=veld?.plaatsen[j];
      const type=weer(data.symbolen.uren.get(key),start,eind,nacht);
      const waarde=fin(v)?precies(v)+' °C':'–';
      const regel=(naam===station?naam:naam+' ('+station+')')+': '+waarde+', '+(weertekst[type]||'geen weersymbool');
      vak.parentElement.dataset.station=station;
      vak.parentElement.querySelector('title').textContent=regel;
      vak.parentElement.querySelector('text[y="88"]').textContent=graden(v);
      regels[j].textContent=regel;
      kaartIcoon(vak,type,i+'-'+j);
    });
  }
  // Kleurenfunctie uit de oorspronkelijke proef.
  function rgb(scale,v){
    const n=scale.findIndex(([stop])=>v<=stop);
    if(n<=0) return scale[n<0?scale.length-1:0][1];
    const [a,c]=scale[n-1],[b,d]=scale[n], q=(v-a)/(b-a);
    return c.map((x,i)=>Math.round(x+q*(d[i]-x)));
  }
  // De bestaande gekleurde tabelvakken zijn gekoppeld aan afgeronde graden.
  const palet=[[-22,'f3e7f4'],[-14,'672080'],[-10,'232080'],[-4,'5393d6'],[0,'93cfed'],
    [2,'7de4a9'],[3,'6cdd91'],[4,'61d872'],[6,'6fda58'],[7,'7ed558'],[8,'8dd85f'],[9,'9fd665'],
    [10,'afd669'],[11,'b8d963'],[12,'c2dc5d'],[18,'f9e627'],[24,'ffa316'],[30,'ed291e'],[42,'9b23a7']]
    .map(([n,kleur])=>[n,kleur.match(/../g).map(c=>parseInt(c,16))]);
  function celkleur(vak,v){
    vak.textContent=graden(v);
    vak.style.background='';vak.style.color='';
    vak.title=fin(v)?v.toFixed(1).replace('.',',')+' °C':'Geen gegevens';
    if(!fin(v))return;
    const [r,g,b]=rgb(palet,heleGraden(v));
    vak.style.background='rgb('+[r,g,b].join(',')+')';
    if(.299*r+.587*g+.114*b<128)vak.style.color='white';
  }
  function klimaat(normaal,dagen){
    const maanden=['jan','feb','mar','apr','may','jun','jul','aug','sep','okt','nov','dec'];
    const stations=Object.entries(normaal?.stations||{}).filter(([id])=>!['LH05','320','348'].includes(id));
    // Neem bij een maandgrens het maandgemiddelde per getoonde kalenderdag.
    const waarden=stations.map(([,st])=>['TX_gemiddeld','TN_gemiddeld'].map(k=>{
      const reeks=dagen.map(d=>st.metrics?.[k]?.[maanden[Number(d.slice(5,7))-1]]);
      return reeks.every(fin)?gemiddelde(reeks):null;
    })).filter(paar=>paar.every(fin));
    const voet=document.querySelector('.out-table tfoot');
    celkleur(voet.querySelector('.out-max span'),gemiddelde(waarden.map(v=>v[0])));
    celkleur(voet.querySelector('.out-min span'),gemiddelde(waarden.map(v=>v[1])));
  }
  function landelijk(symbolen,start,eind){
    const uren=new Map();
    for(const key of symbolen.land){
      for(const rij of symbolen.uren.get(key)||[]){
        const t=Date.parse(rij?.iso);
        if(!(t>=start&&t<eind&&fin(rij.rr)&&rij.rr>=0&&fin(rij.n)&&rij.n>=0&&rij.n<=8))continue;
        if(!uren.has(t))uren.set(t,{iso:rij.iso,rr:[],n:[]});
        const groep=uren.get(t);groep.rr.push(rij.rr);groep.n.push(rij.n);
      }
    }
    return weer([...uren.values()].map(u=>({iso:u.iso,rr:gemiddelde(u.rr),n:gemiddelde(u.n)})),start,eind);
  }
  function vooruitzichten(vandaag,data){
    const dagen=Array.from({length:5},(_,i)=>plus(vandaag,i+1));
    document.querySelectorAll('.out-table tbody tr').forEach((rij,i)=>{
      const dag=dagen[i],tijd=rij.querySelector('time');
      tijd.dateTime=dag;tijd.title=dag.split('-').reverse().join('-');
      tijd.textContent=datum(dag,{weekday:'long'});
      celkleur(rij.querySelector('.out-max span'),data.tx.get(dag)?.gemiddeld);
      celkleur(rij.querySelector('.out-min span'),data.tn.get(plus(dag,-1))?.gemiddeld);
      const eind=tijdstip(dag,18);
      tabelIcoon(rij.cells[1],landelijk(data.symbolen,tijdstip(dag,9),eind));
      rij.querySelectorAll('.out-wind').forEach((vak,n)=>{
        const w=windband(data.wind,tijdstip(dag,6),eind,n===0?'land':'zee');
        vak.title=vak.querySelector('.out-region').textContent+' · Wind-MOS · '+(w.aantal?w.aantal+' stations':'geen gegevens');
        vak.querySelector('b').textContent=w.tekst;
        pijl(vak.querySelector('svg'),w,false);
      });
    });
    klimaat(data.klimaat,dagen);
  }
  const status=$('tv-bronnen');
  let laatste=null,volgnummer=0,timer;
  function toon(data){
    const vandaag=kalender.format(Date.now()),morgen=plus(vandaag);
    for(let i=0;i<3;i++)kaart(i,vandaag,morgen,data);
    vooruitzichten(vandaag,data);
    const tijden=[['TX-MOS',data.txRun],['TN-MOS',data.tnRun],['Wind-MOS',data.wind?.run],['Symbolen WeatherPro',data.symbolen.tijd]];
    status.textContent=tijden.map(([naam,t])=>naam+' '+(fin(Date.parse(t))?new Date(t).toLocaleString('nl-NL',{timeZone:zone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'–')).join(' · ');
    if(data.fouten.length)status.textContent+=' · Geen gegevens voor '+data.fouten.join(', ')+'.';
    document.body.dataset.dag=vandaag;
  }
  async function laad(){
    const nr=++volgnummer;
    const resultaten=await Promise.allSettled(Object.values(bronnen).map(async url=>{
      const antwoord=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!antwoord.ok)throw Error(String(antwoord.status));
      return antwoord.json();
    }));
    if(nr!==volgnummer)return;
    const data={},fouten=[];
    Object.keys(bronnen).forEach((k,i)=>{
      const r=resultaten[i];
      if(r.status==='fulfilled')data[k]=r.value;
      else fouten.push(({tx:'TX-MOS',tn:'TN-MOS',wind:'Wind-MOS',symbolen:'weersymbolen',klimaat:'klimaat'})[k]);
    });
    laatste={tx:temperaturen(data.tx,false),tn:temperaturen(data.tn,true),
      txRun:data.tx?.gemaakt_utc,tnRun:data.tn?.gemaakt_utc,wind:data.wind,symbolen:symboolGegevens(data.symbolen),klimaat:data.klimaat,fouten};
    toon(laatste);
  }
  function vernieuw(){
    clearTimeout(timer);
    const nu=Date.now(),dag=kalender.format(nu);
    if(laatste&&document.body.dataset.dag!==dag)toon(laatste);
    const totMiddernacht=tijdstip(plus(dag),0)-nu;
    timer=setTimeout(vernieuw,Math.min(300000,totMiddernacht+50));
    laad().catch(e=>{status.textContent='Kon de verwachting niet bijwerken.';console.error(e);});
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)vernieuw();});
  window.addEventListener('pageshow',e=>{if(e.persisted)vernieuw();});
  // Op kleine schermen staat Nederland bij openen midden in de verschuifbare kaart.
  function centreer(){
    const f=document.querySelector('.wm-panel:not([hidden]) .wm-frame');
    if(f)f.scrollLeft=(f.scrollWidth-f.clientWidth)/2;
  }
  document.querySelector('.wm-tabs').addEventListener('click',centreer);
  window.addEventListener('resize',centreer);
  vernieuw();centreer();
})();
