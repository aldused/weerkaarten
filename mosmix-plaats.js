/* De grafiek gebruikt de Weerlab-MOS-dagbestanden en dezelfde modelcellen als de kaarten. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const D=TemperaturePlaceData, {eigen,WGT,celVoor}=WeerlabMosStations;
  const fin=Number.isFinite, geldig=v=>fin(v)&&v>=-90&&v<=65;
  const graden=v=>fin(v)?v.toFixed(1).replace('.',',').replace('-','−')+'°':'–';
  const velden=['max','min','grass'];
  const labels={max:'Maximum',min:'Minimum',grass:'Grasminimum'};
  const formaat=opties=>new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',...opties});
  const heleDag=formaat({weekday:'long',day:'numeric',month:'long'}),dagKort=formaat({weekday:'short',day:'numeric',month:'short'});
  const tijd=formaat({day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  const weekdag=formaat({weekday:'short'});
  const datum=s=>new Date(s+'T12:00Z');
  const hoofdletter=s=>s[0].toUpperCase()+s.slice(1);
  const tekst=(id,s)=>{const el=$(id);el.textContent=s;el.hidden=!s;};
  const maak=(tag,s)=>{const el=document.createElement(tag);el.textContent=s;return el;};
  const json=async url=>{
    const r=await fetch(url,{cache:url.startsWith('temperature-places')?'default':'no-cache',signal:AbortSignal.timeout(25000)});
    if(!r.ok)throw Error('HTTP '+r.status);
    return r.json();
  };
  const zoekveld=$('plaats'),opties=$('opties');
  let locaties=[],suggesties=[],actief=-1,gekozen,bronnen={},rijen=[],index=0,bezig=false,dagNu,mc=0;
  let bereik=null,laatsteBreedte=0;
  const melding=()=>locaties.length?'Zoek in '+locaties.length.toLocaleString('nl-NL')+' Nederlandse plaatsen en locaties.':'Plaatsenlijst niet beschikbaar.';
  function thema(){
    let mode;
    try{mode=localStorage.getItem('weerlab_theme')}catch{}
    document.documentElement.dataset.theme=['dark','light'].includes(mode)?mode:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
    if(rijen.length)teken();
  }
  thema();
  window.addEventListener('storage',e=>{if(e.key==='weerlab_theme')thema()});
  function sluit(){
    actief=-1;opties.hidden=true;zoekveld.setAttribute('aria-expanded','false');
    zoekveld.removeAttribute('aria-activedescendant');
  }
  function selecteer(p,bewaar=true){
    if(!p)return;
    gekozen=p;sluit();zoekveld.value='';suggesties=[];
    if(bewaar)try{sessionStorage.setItem('weerlab_temperature_place',JSON.stringify({name:p.name,area:p.area,lat:p.lat,lon:p.lon}))}catch{}
    tekst('zoekstatus',melding());
    toon();
  }
  function zoek(){
    sluit();opties.replaceChildren();
    suggesties=D.search(locaties,zoekveld.value);
    const kort=zoekveld.value.trim().length<2;
    tekst('zoekstatus',kort?melding():suggesties.length?suggesties.length+' resultaten':'Geen plaats gevonden. Probeer een andere naam.');
    suggesties.forEach((p,i)=>{
      const li=maak('li',p.name);li.append(maak('small',p.area||''));
      li.id='optie-'+i;li.setAttribute('role','option');li.setAttribute('aria-selected','false');
      li.addEventListener('click',()=>selecteer(p));
      opties.append(li);
    });
    opties.hidden=!suggesties.length;zoekveld.setAttribute('aria-expanded',String(!opties.hidden));
  }
  zoekveld.addEventListener('input',zoek);
  zoekveld.addEventListener('keydown',e=>{
    if(e.key==='Escape'){sluit();return}
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();
    if(opties.hidden)zoek();
    if(!suggesties.length)return;
    actief=actief<0?(e.key==='ArrowDown'?0:suggesties.length-1):(actief+(e.key==='ArrowDown'?1:-1)+suggesties.length)%suggesties.length;
    Array.from(opties.children).forEach((el,i)=>el.setAttribute('aria-selected',String(i===actief)));
    zoekveld.setAttribute('aria-activedescendant',opties.children[actief].id);
    opties.children[actief].scrollIntoView({block:'nearest'});
  });
  document.addEventListener('pointerdown',e=>{if(!$('zoek').contains(e.target))sluit()});
  document.addEventListener('focusin',e=>{if(!$('zoek').contains(e.target))sluit()});
  $('zoek').onsubmit=e=>{
    e.preventDefault();const p=suggesties[actief]||D.search(locaties,zoekveld.value)[0];
    if(p){selecteer(p);zoekveld.blur()}else{zoekveld.focus();zoek()}
  };
  async function plaatsen(){
    try{
      const data=await json('temperature-places.json?v=20261124-plaatsen');
      locaties=D.catalogue(data.places);
      tekst('bron','Plaatsnamen uit '+data.source+'.');
      zoekveld.disabled=$('zoek').querySelector('button').disabled=false;
    }catch{tekst('bron','De plaatsenlijst kon niet worden geladen.')}
    tekst('zoekstatus',melding());
    let plaats;
    try{
      const oud=JSON.parse(sessionStorage.getItem('weerlab_temperature_place'));
      if(oud?.name && fin(oud.lat) && fin(oud.lon) && oud.lat>50 && oud.lat<54 && oud.lon>3 && oud.lon<8)plaats=oud;
    }catch{}
    gekozen=plaats||D.search(locaties,'De Bilt')[0]||{name:'De Bilt',lat:52.0989,lon:5.1797,area:'Utrecht'};
    toon();
  }
  function bron(soort,data){
    const src=D.source(soort,data);
    for(const p of src.periods)for(const k of velden)if(p[k]){
      for(let i=0;i<p[k].length;i++)if(!geldig(p[k][i]))p[k][i]=NaN;
    }
    return {...src,rooster:data.rooster,namen:data.plaats};
  }
  async function ververs(){
    if(bezig)return;
    bezig=true;
    const uit=await Promise.allSettled([['tx',eigen.tx],['night',eigen.tn]].map(async ([soort,url])=>bron(soort,await json(url))));
    const oude=bronnen;
    bronnen={tx:uit[0].value,night:uit[1].value};
    dagNu=D.dayKey(Date.now());
    if(oude.tx?.created!==bronnen.tx?.created||oude.night?.created!==bronnen.night?.created){
      bereik=null;mc++;
    }
    bezig=false;
    toon();
    if($('marges').checked&&!bereik)laadMarges();
  }
  function reeks(){
    const basis=bronnen.night||bronnen.tx;
    if(!basis||!gekozen)return [];
    const cel=celVoor(basis.rooster,gekozen.lat,gekozen.lon);
    const punt=basis.points[cel];
    if(!punt||D.distance(punt,gekozen)>12)return [];
    const reeks=D.series(bronnen,punt).rows;
    for(const r of reeks){
      for(const [soort,k] of [['tx','sigmaMax'],['night','sigmaGrass']]){
        const volledig=bereik?.[soort];
        const periode=volledig?.periods.find(p=>p.key===r.key);
        const v=periode?.sigma?.[cel];
        r[k]=fin(v)&&v>=0?v:NaN;
      }
    }
    return reeks.slice(0,1+reeks.findLastIndex(r=>velden.some(k=>fin(r[k]))));
  }
  async function laadMarges(){
    const nummer=++mc;
    tekst('margetekst','Foutmarges laden…');
    const data=await Promise.allSettled([['tx','wgt_tx_latest.json'],['night','wgt_latest.json']].map(async ([soort,bestand])=>{
      const kort=bronnen[soort];
      if(!kort)return null;
      const j=await json(WGT+bestand),r=j.rooster;
      // Geef alleen marges van dezelfde berekening, op precies hetzelfde rooster.
      if(j.gemaakt_utc!==kort.created||!['lat0','lon0','dlat','dlon'].every(k=>r[k]===kort.rooster[k])||
        !['ix','iy'].every(k=>r[k].length===kort.rooster[k].length&&r[k].every((v,i)=>v===kort.rooster[k][i])))return null;
      return D.source(soort,j);
    }));
    if(nummer!==mc)return;
    bereik={tx:data[0].value,night:data[1].value};toon();
  }
  function toon(){
    if(!gekozen)return;
    tekst('naam',gekozen.name);tekst('regio',gekozen.area);
    if(!dagNu)return;
    const oud=rijen[index]?.key;
    rijen=reeks();
    $('grafiek').hidden=!rijen.length;
    const ontbreekt=[];
    if(!bronnen.tx)ontbreekt.push('Het maximum is niet beschikbaar.');
    if(!bronnen.night)ontbreekt.push('De nachtminima zijn niet beschikbaar.');
    tekst('bericht',rijen.length?ontbreekt.join(' '):'Geen temperatuurgegevens beschikbaar voor deze plaats.');
    if(!rijen.length)return;
    const vorig=rijen.findIndex(r=>r.key===oud);
    const compleet=rijen.findIndex(r=>velden.every(k=>fin(r[k])));
    index=vorig>=0?vorig:Math.max(0,compleet);
    const buiten=rijen.find(r=>r.day?.buiten_training||r.night?.buiten_training);
    tekst('indicatie',buiten?'Indicatief vanaf '+dagKort.format(datum(buiten.key)):'');
    tekst('runs',[[bronnen.tx,'Maxima'],[bronnen.night,'Minima']].filter(([s])=>s?.created).map(([s,l])=>l+' bijgewerkt '+tijd.format(new Date(s.created))).join(' · '));
    $('rijen').replaceChildren(...rijen.map(r=>{
      const tr=document.createElement('tr');
      const th=maak('th',dagKort.format(datum(r.key)));th.scope='row';tr.append(th);
      for(const k of velden)tr.append(maak('td',graden(r[k])));
      tr.append(maak('td',nachttekst(r)));return tr;
    }));
    kies(index);
    teken();
  }
  function nachttekst(r){
    return r.night?tijd.format(new Date(r.night.start))+' – '+tijd.format(new Date(r.night.eind)):'–';
  }
  function uitersten(){
    const k=$('maat').value,nu=rijen[index];
    const serie=k==='max'?nu.day:nu.night;
    const bron=k==='max'?bronnen.tx:bronnen.night;
    let koud=-1,warm=-1;
    const waarden=serie?.[k];
    waarden?.forEach((v,i)=>{
      if(!fin(v))return;
      if(koud<0||v<waarden[koud])koud=i;
      if(warm<0||v>waarden[warm])warm=i;
    });
    for(const [id,label,cel] of [['koud','Koudste',koud],['warm','Zachtste',warm]]){
      const b=$(id);
      b.disabled=cel<0;
      b.replaceChildren(maak('span',label));
      if(cel<0){b.append('–');b.onclick=null;continue}
      const punt=bron.points[cel];
      const name=bronnen.night?.namen?.[cel]||punt.lat.toFixed(2)+'° N '+punt.lon.toFixed(2)+'° O';
      b.append(name+' '+graden(waarden[cel]));
      b.onclick=()=>selecteer({...punt,name,area:'Modelpunt bij '+name},false);
    }
  }
  function marge(r,k){
    const s=k==='max'?r.sigmaMax:r.sigmaGrass;
    return fin(s)&&fin(r[k])?1.28155*s:NaN;
  }
  function kies(i){
    if(!rijen[i])return;
    index=i;
    const r=rijen[i];
    tekst('dag',hoofdletter(heleDag.format(datum(r.key))));
    $('vorige').disabled=!index;$('volgende').disabled=index===rijen.length-1;
    for(const k of velden)tekst(k,graden(r[k]));
    tekst('nacht',r.night?'Nacht van '+nachttekst(r):'Voor de voorafgaande nacht zijn geen minima beschikbaar.');
    if($('marges').checked&&bereik){
      const regels=[];
      for(const k of ['max','grass']){
        if(k==='grass'&&!$('gras').checked)continue;
        const m=marge(r,k);
        if(fin(m))regels.push(labels[k]+' '+graden(r[k]-m)+' tot '+graden(r[k]+m));
      }
      tekst('margetekst',regels.length?'80%-interval · '+regels.join(' · ')+' · Geen aparte marge voor het minimum op 2 m.':'Geen foutmarges beschikbaar voor deze dag.');
    }
    Array.from($('rijen').children).forEach((tr,j)=>j===i?tr.setAttribute('aria-current','date'):tr.removeAttribute('aria-current'));
    uitersten();
    markeer($('plot').querySelector('svg'));
  }
  $('vorige').onclick=()=>kies(index-1);
  $('volgende').onclick=()=>kies(index+1);
  $('maat').onchange=uitersten;
  $('gras').onchange=()=>{teken();kies(index)};
  $('marges').onchange=()=>{
    if($('marges').checked&&!bereik)laadMarges();
    else{tekst('margetekst','');teken();kies(index)}
  };
  const ns='http://www.w3.org/2000/svg';
  function svg(ouder,soort,attrs={},inhoud){
    const n=document.createElementNS(ns,soort);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    if(inhoud!=null)n.textContent=inhoud;
    if(ouder)ouder.append(n);
    return n;
  }
  function markeer(s){
    if(!s)return;
    for(const node of s.querySelectorAll('[data-i]')){
      const aan=Number(node.dataset.i)===index;
      if(node.matches('circle'))node.setAttribute('r',aan?5:3.3);
      if(node.matches('rect'))node.setAttribute('opacity',aan?1:0);
      if(node.matches('text'))node.setAttribute('font-weight',aan?750:500);
      if(node.getAttribute('role')==='button'){
        node.setAttribute('tabindex',aan?0:-1);node.setAttribute('aria-pressed',String(aan));
      }
    }
  }
  function grafiek(w,h,uitvoer=false){
    const klein=w<640;
    const kleuren=getComputedStyle(document.documentElement);
    const kleur=(k,fallback)=>uitvoer?fallback:kleuren.getPropertyValue('--'+k).trim();
    const inkt=kleur('inkt','#142f40'),zacht=kleur('zacht','#526c7c'),lijn=kleur('lijn','#d7e3e8'),papier=kleur('papier','#fff');
    const verf={max:kleur('warm','#bc4128'),min:kleur('koud','#1569ac'),grass:kleur('groen','#08795f')};
    const s=svg(null,'svg',{viewBox:'0 0 '+w+' '+h,xmlns:ns,'font-size':klein?11:13,'font-family':'Arial, sans-serif',class:'curve'});
    const links=klein?26:42,rechts=klein?2:10,boven=25,onder=h-(klein?52:39);
    const stap=(w-links-rechts)/rijen.length;
    const x=i=>links+stap*(i+.5);
    const lijnen=$('gras').checked?velden:velden.slice(0,2);
    const margeAan=$('marges').checked;
    const reeks=rijen.flatMap(r=>lijnen.flatMap(k=>{
      if(!fin(r[k]))return [];
      const m=margeAan&&k!=='min'?marge(r,k):NaN;
      return fin(m)?[r[k]-m,r[k]+m]:[r[k]];
    }));
    if(!reeks.length){svg(s,'text',{x:w/2,y:h/2,'text-anchor':'middle',fill:zacht},'Geen waarden voor deze selectie');return s}
    const afstand=Math.max(...reeks)-Math.min(...reeks);
    const interval=[1,2,3,5,10,20,40].find(n=>afstand/n<=5)||40;
    const min=Math.floor((Math.min(...reeks)-.22*interval)/interval)*interval;
    const max=Math.ceil((Math.max(...reeks)+.22*interval)/interval)*interval;
    const y=v=>boven+(max-v)/(max-min)*(onder-boven);
    for(let i=0;i<rijen.length;i++){
      svg(s,'rect',{x:x(i)-.45*stap,y:4,width:.9*stap,height:h-7,rx:7,fill:kleur('selectie','#e7f4f4'),'data-i':i});
    }
    for(let t=min;t<=max;t+=interval){
      svg(s,'line',{x1:links,x2:w-rechts,y1:y(t),y2:y(t),stroke:t===0?zacht:lijn,'stroke-dasharray':t===0?'5 4':'none'});
      svg(s,'text',{x:links-6,y:y(t)+4,'text-anchor':'end',fill:zacht},String(t).replace('-','−')+'°');
    }
    const pad=(deel,fn)=>deel.map(({index:i,row:r})=>x(i)+','+y(fn(r))).join(' ');
    const vlak=(deel,a,b,fill,opacity)=>{
      svg(s,'polygon',{points:pad(deel,a)+' '+pad(deel.slice().reverse(),b),fill,opacity});
    };
    const verloop=svg(svg(s,'defs'),'linearGradient',{id:'temperaturen',x2:0,y2:1});
    svg(verloop,'stop',{offset:'0%','stop-color':verf.max});
    svg(verloop,'stop',{offset:'100%','stop-color':verf.min});
    if(!margeAan)for(const d of D.segments(rijen,['min','max']))vlak(d,r=>r.max,r=>r.min,'url(#temperaturen)',.085);
    for(const k of lijnen.slice().reverse()){
      if(margeAan&&k!=='min'){
        for(const d of D.segments(rijen,[k,k==='max'?'sigmaMax':'sigmaGrass'])){
          vlak(d,r=>r[k]-marge(r,k),r=>r[k]+marge(r,k),verf[k],.12);
        }
      }
      for(const d of D.segments(rijen,[k])){
        svg(s,'polyline',{points:pad(d,r=>r[k]),stroke:verf[k],fill:'none','stroke-width':klein?2.3:3,
          'stroke-dasharray':k==='grass'?'5 6':'none','stroke-linecap':'round','stroke-linejoin':'round'});
      }
    }
    rijen.forEach((r,i)=>{
      const punten=lijnen.filter(k=>fin(r[k])).sort((a,b)=>r[b]-r[a]);
      for(const k of punten){
        const xx=x(i),yy=y(r[k]);
        svg(s,'circle',{cx:xx,cy:yy,'data-i':i,stroke:verf[k],fill:papier,'stroke-width':klein?2:2.6});
        if(k==='grass'||stap<49||stap<graden(r[k]).length*8+9)continue;
        const bovenste=k==='max'&&(!fin(r.min)||r.max>=r.min)||k==='min'&&fin(r.max)&&r.max<r.min;
        let richting=bovenste?-1:1;
        const ruimte=punten.filter(a=>a!==k).map(a=>(y(r[a])-yy)*richting).filter(v=>v>0);
        let delta=Math.min(...ruimte);
        if(delta>=9&&delta<=27&&punten.every(a=>a===k||(y(r[a])-yy)*richting>=0||(y(r[a])-yy)*richting< -31)){
          richting*=-1;delta=Infinity;
        }
        if(delta>27||delta<9){
          const verschuif=delta<9?delta:0;
          svg(s,'text',{x:xx,y:yy+richting*(15+verschuif)+4,'text-anchor':'middle','font-weight':700,'font-size':stap>90?15:12,
            fill:verf[k],stroke:papier,'stroke-width':4,'stroke-linejoin':'round','paint-order':'stroke'},graden(r[k]));
        }
      }
      const d=datum(r.key),wd=weekdag.format(d),nr=d.getUTCDate();
      const schrijf=(v,dy)=>svg(s,'text',{x:x(i),y:onder+dy,'data-i':i,'text-anchor':'middle',fill:inkt},v);
      if(klein){schrijf(wd,21);schrijf(nr,36)}else schrijf(wd+' '+nr,25);
      if(!uitvoer){
        const knop=svg(s,'rect',{x:x(i)-stap/2+1,y:3,width:stap-2,height:h-6,rx:6,fill:'transparent',role:'button','data-i':i,
          'aria-label':dagKort.format(d)+' · '+lijnen.map(k=>labels[k]+' '+graden(r[k])).join(', ')});
        knop.onclick=()=>kies(i);
        knop.onkeydown=e=>{
          const j={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:rijen.length-1,Enter:i,' ':i}[e.key];
          if(!Number.isInteger(j))return;
          e.preventDefault();
          if(rijen[j]){kies(j);s.querySelector('[role=button][tabindex="0"]').focus({preventScroll:true})}
        };
      }
    });
    markeer(s);
    return s;
  }
  function teken(){
    if(!rijen.length)return;
    const w=$('plot').clientWidth;
    if(w>0){
      laatsteBreedte=w;
      $('plot').replaceChildren(grafiek(w,w<640?246:Math.min(350,Math.max(255,Math.round(w*.245)))));
    }
  }
  new ResizeObserver(()=>{if($('plot').clientWidth!==laatsteBreedte)teken()}).observe($('plot'));
  async function download(){
    const kaart=grafiek(1152,385,true);
    kaart.setAttribute('x',24);kaart.setAttribute('y',126);kaart.setAttribute('width',1152);kaart.setAttribute('height',385);
    const root=svg(null,'svg',{xmlns:ns,width:1200,height:600,'font-family':'Arial, sans-serif',fill:'#142f40'});
    svg(root,'rect',{width:1200,height:600,fill:'#fff'});
    const titel=svg(root,'text',{x:38,y:54,'font-size':32,'font-weight':700},gekozen.name);
    if(gekozen.name.length>34){titel.setAttribute('textLength',690);titel.setAttribute('lengthAdjust','spacingAndGlyphs')}
    svg(root,'text',{x:1160,y:52,'text-anchor':'end','font-size':19,'font-weight':700,fill:'#086c78'},'Weerlab-MOS · '+heleDag.format(datum(rijen[index].key)));
    let x=40;
    for(const [k,c] of [['max','#bc4128'],['min','#1569ac'],['grass','#08795f']]){
      if(k==='grass'&&!$('gras').checked)continue;
      svg(root,'text',{x,y:102,fill:c,'font-size':21,'font-weight':700},labels[k]+'  '+graden(rijen[index][k]));
      x+=265;
    }
    root.append(kaart);
    svg(root,'text',{x:38,y:548,'font-size':16},'Maximum op 2 m (00–24 UTC) · Minima in de voorafgaande nacht (18–09 uur)'+($('gras').checked?' · Grasminimum op 10 cm':''));
    svg(root,'text',{x:38,y:577,'font-size':15,fill:'#526c7c'},[$('runs').textContent,$('indicatie').textContent,'weerlab.nl'].filter(Boolean).join('   ·   '));
    const blob=new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'});
    const url=URL.createObjectURL(blob);
    try{
      const image=new Image();image.src=url;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=1200;
      canvas.getContext('2d').drawImage(image,0,0,2400,1200);
      const a=document.createElement('a');a.download='Weerlab-'+D.normalise(gekozen.name).replaceAll(' ','-')+'-'+dagNu+'.png';
      a.href=canvas.toDataURL('image/png');a.click();
    }finally{URL.revokeObjectURL(url)}
  }
  $('bewaar').onclick=async()=>{
    tekst('exportstatus','');
    try{await download()}catch{tekst('exportstatus','Opslaan van de grafiek is mislukt.')}
  };
  plaatsen();ververs();
  setInterval(ververs,300000);
  setInterval(()=>{if(dagNu!==D.dayKey(Date.now()))ververs()},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)ververs()});
})();
