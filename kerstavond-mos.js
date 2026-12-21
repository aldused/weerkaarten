// Gebruik dezelfde 2 m-temperaturen en roosterpunten als de speciale MOS/MIX-kaart.
const KerstMos = (() => {
  const uren = ['18','19','20','21','22','23','00'];
  const aliassen = {'De Kooy':'Den Helder', Hoorn:'Terschelling', Rotterdam:'Rotterdam Airport', Twente:'Twenthe'};
  let aanvraag, grafiek, selectie = 0;
  let controle=0;
  const verlopen = () => Date.now()>=controle;
  const graden = t => t.toFixed(1).replace('.',',')+' °C';
  const asNotatie = new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1,useGrouping:false});

  function lees(j, jaar, stations) {
    const {celVoor,temperatuur} = WeerlabMosStations;
    const rooster = j.rooster;
    const waarden = new Int16Array(Uint8Array.from(atob(j.velden.t2), c=>c.charCodeAt(0)).buffer);
    const tijden = j.tijden.map(Date.parse);
    const indices = uren.map((_,i)=>tijden.indexOf(Date.UTC(jaar,11,24,17+i)));
    const reeksen = {};
    for(const [nr,{naam,lat,lon}] of Object.entries(stations)) {
      const punt = j.stations.find(s=>s.naam===(aliassen[naam] || naam)) || {lat,lon};
      const cel = celVoor(rooster,punt.lat,punt.lon);
      if(cel===null) continue;
      const reeks = indices.map(i=>i<0 ? NaN : temperatuur(waarden[i*rooster.iy.length+cel]));
      if(Number.isFinite(reeks[5])) reeksen[nr] = {naam,reeks,temp:reeks[5]};
    }
    return {reeksen,run:j.analyse_utc};
  }

  function patroon(ctx) {
    const c=document.createElement('canvas');
    c.width=c.height=6;
    const p=c.getContext('2d');
    p.fillStyle='#ffedba';
    p.fillRect(0,0,6,6);
    p.strokeStyle='#995008';
    p.lineWidth=2;
    for(const x of [-6,0,6]) {
      p.moveTo(x,6);
      p.lineTo(x+6,0);
    }
    p.stroke();
    return ctx.createPattern(c,'repeat');
  }

  async function toon(station, archief, van, tot, tekenJaren) {
    const id=++selectie;
    const blok=document.getElementById('kerst-mos');
    const status=document.getElementById('kerst-mos-status');
    blok.hidden=status.hidden=true;
    if(grafiek) { grafiek.destroy(); grafiek=null; }
    const nu=Date.now(), jaar=new Date(nu).getUTCFullYear();
    const doel=Date.UTC(jaar,11,24,22);
    if(verlopen()) aanvraag=null;
    if(!archief || jaar<van || jaar>tot || nu>=doel || doel-nu>8*86400000) {
      controle=nu<doel ? doel-8*86400000 : Date.UTC(jaar+1,11,16,22);
      if(jaar<van || jaar>tot || !archief) controle=Infinity;
      aanvraag=null;
      return;
    }
    const alle=station==='__alle__';
    const nummers=alle ? Object.keys(archief.data) : [station];
    if(nummers.some(nr=>Number.isFinite(archief.data[nr]?.[jaar]))) {
      controle=Infinity;
      aanvraag=null;
      return;
    }
    if(!aanvraag) controle=Math.min(nu+15*60000,doel);
    status.hidden=false;
    status.textContent='Speciale MOS-verwachting laden…';
    try {
      aanvraag ??= fetch(WeerlabMosStations.WGT+'wgt_tx_latest.json',{cache:'no-cache'})
        .then(r=>{if(!r.ok) throw Error('TX-MOS'); return r.json();})
        .then(j=>lees(j,jaar,DATA.stations))
        .catch(e=>{aanvraag=null;throw e;});
      const {reeksen,run}=await aanvraag;
      if(id!==selectie || Date.now()>=doel) return;
      const punt=nummers.map(nr=>reeksen[nr]).filter(Boolean).sort((a,b)=>b.temp-a.temp)[0];
      if(!punt) {
        status.textContent='Nog geen MOS-verwachting beschikbaar voor 24 december om 23:00 uur.';
        return;
      }
      const {naam,reeks,temp}=punt;
      const tijd=new Date(run).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
      status.textContent='Speciale MOS · '+jaar+' om 23:00 uur · '+graden(temp)+' in '+naam+(alle?' (warmste om 23:00)':'');
      document.getElementById('kerst-mos-titel').textContent='Kerstavond '+jaar+' · '+naam;
      document.getElementById('kerst-mos-bron').textContent='TX-MOS van '+tijd+' uur · Nederlandse tijd · Verwachtingen tellen niet mee voor de records en het gemiddelde.';
      blok.hidden=false;
      if(typeof Chart==='undefined') return;
      tekenJaren({jaar,label:String(jaar),station:naam,temp,mos:true});
      grafiek=new Chart(document.getElementById('kerst-mos-uren'),{
        type:'line',
        data:{labels:uren.map(h=>h+':00'),datasets:[{
          data:reeks,label:'TX-MOS',borderColor:'#b2630d',backgroundColor:'#f6b54322',
          borderDash:[5,4],borderWidth:2,fill:true,pointBackgroundColor:'#a65304',
          pointRadius:uren.map(h=>h==='23'?6:3)
        }]},
        options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
          plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>'TX-MOS · '+graden(c.raw)}}},
          scales:{x:{ticks:{autoSkip:false,font:c=>({size:11,weight:c.index===5?'bold':'normal'})}},
            y:{grace:'15%',ticks:{callback:v=>asNotatie.format(Math.abs(v)<0.05 ? 0 : v)+'°'}}}}
      });
    } catch(e) {
      if(id===selectie) {
        status.textContent='De MOS-verwachting kon niet worden geladen. Nieuwe poging over een minuut.';
        controle=Math.min(Date.now()+60000,doel);
      }
      console.warn('Kerstavond TX-MOS',e);
    }
  }
  return {toon,patroon,lees,verlopen};
})();

// Hercontroleer de bron zolang de gebruiker de kerstverwachting bekijkt.
function verversKerstMos() {
  if(document.hidden || huidigView!=='kerstavond' || !DATA) return;
  if(KerstMos.verlopen()) {
    jwStationGetoond=null;
    jwRender();
  }
}
setInterval(verversKerstMos, 60000);
document.addEventListener('visibilitychange',verversKerstMos);
window.addEventListener('pageshow',verversKerstMos);
window.addEventListener('online',verversKerstMos);
