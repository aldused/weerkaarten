'use strict';
const editions=[['vroeg','Vroege editie','05.00 uur'],['laat','Eind van de ochtend','rond 11.00 uur'],['middag','Eind van de middag','16.30 uur']];
const root=document.querySelector('#edities');
const dayNL=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam'}).format(new Date());
const fmt=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
const elem=(tag,cls,t)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(t)a.textContent=t;return a;};
const valid=(x,slot)=>x && x.version===1 && x.slot===slot && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isFinite(Date.parse(x.published_at)) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(x.source_published) && Array.isArray(x.paragraphs) && x.paragraphs.length===3 && x.paragraphs.every(p=>typeof p==='string' && p.trim() && p.length<=550);
async function update(slot,box,status,copy,inner){
  try{
    const r=await fetch('https://data.weerlab.nl/landelijk-voorleesweer/'+slot+'.json',{cache:'no-cache',signal:AbortSignal.timeout(7000)});
    if(!r.ok)throw Error('fetch');
    const x=await r.json();if(!valid(x,slot))throw Error('format');
    const stale=x.date!==dayNL();box.classList.toggle('outdated',stale);
    status.textContent=stale?'Laatste beschikbare editie ('+fmt.format(new Date(x.published_at))+'). Niet gebruiken als actueel weerbericht.':'Bijgewerkt '+fmt.format(new Date(x.published_at))+'. Buienradar-versie: '+x.source_published.slice(0,16).replace('T',' ')+'.';
    inner.replaceChildren(...x.paragraphs.map(p=>elem('p','',p)));
    copy.hidden=stale;
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(x.paragraphs.join('\n\n'));copy.textContent='Gekopieerd';setTimeout(()=>{copy.textContent='Kopieer tekst';},2000);}catch{copy.textContent='Selecteer de tekst om te kopiëren';}};
  }catch{status.textContent='Voor deze editie is nog geen bericht beschikbaar.';inner.replaceChildren();copy.hidden=true;}
}
root.replaceChildren();
const refresh=editions.map(([slot,name,time])=>{
 const box=elem('article','card');const head=elem('div','card-head');const group=elem('div');group.append(elem('h2','',name),elem('p','sub',time));const copy=elem('button','','Kopieer tekst');copy.type='button';copy.hidden=true;head.append(group,copy);const status=elem('p','status','Editie laden…');status.setAttribute('aria-live','polite');const inner=elem('div','text');box.append(head,status,inner);root.append(box);return ()=>update(slot,box,status,copy,inner);
});
refresh.forEach(run=>run());setInterval(()=>{if(!document.hidden)refresh.forEach(run=>run());},180000);
