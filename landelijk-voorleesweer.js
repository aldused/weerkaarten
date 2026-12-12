'use strict';
const editions=[['vroeg','Vroege editie','05.00 uur'],['ochtend07','Ochtendeditie','07.00 uur'],['laat','Eind van de ochtend','rond 11.00 uur'],['middag13','Middageditie','13.00 uur'],['middag','Eind van de middag','16.30 uur'],['avond18','Avondeditie','18.00 uur']];
const root=document.querySelector('#edities'),form=document.querySelector('#unlock'),input=document.querySelector('#code'),notice=document.querySelector('#login-status'),btn=form.querySelector('button');
const dayNL=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam'}).format(new Date());
const fmt=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
const sourceDay=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',day:'numeric',month:'long'});
function editionHeading(stamp){
 const parts=/^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d)/.exec(stamp);
 if(!parts)return 'Weerbericht - door Buienradar';
 const date=new Date(parts[1]+'T12:00:00Z');
 return Number.isFinite(date.getTime())?'Weerbericht '+sourceDay.format(date)+', '+parts[2]+' uur - door Buienradar':'Weerbericht - door Buienradar';
}
const elem=(tag,cls,t)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(t)a.textContent=t;return a;};
const valid=(x,slot)=>x && x.version===1 && x.slot===slot && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isFinite(Date.parse(x.published_at)) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(x.source_published) && Array.isArray(x.paragraphs) && x.paragraphs.length===3 && x.paragraphs.every(p=>typeof p==='string' && p.trim() && p.length<=550);
let code='';
function render(ed){
 root.replaceChildren();
 for(const [slot,name,time] of editions){
  const box=elem('article','card'),head=elem('div','card-head'),group=elem('div');group.append(elem('h2','',name),elem('p','sub',time));head.append(group);box.append(head);
  const x=ed[slot];
  if(!valid(x,slot))box.append(elem('p','status','Voor deze editie is nog geen bericht beschikbaar.'));
  else{
   const stale=x.date!==dayNL();box.classList.toggle('outdated',stale);
   const inner=elem('div','text');
   inner.append(elem('h3','edition-title',editionHeading(x.source_published)),...x.paragraphs.map(p=>elem('p','',p)));
   box.append(elem('p','status',stale?'Laatste beschikbare editie ('+fmt.format(new Date(x.published_at))+'). Niet gebruiken als actueel weerbericht.':'Bijgewerkt '+fmt.format(new Date(x.published_at))+'.'),inner);
   if(!stale){const copy=elem('button','','Kopieer tekst');copy.type='button';head.append(copy);copy.onclick=async()=>{try{await navigator.clipboard.writeText(x.paragraphs.join('\n\n'));copy.textContent='Gekopieerd';setTimeout(()=>{copy.textContent='Kopieer tekst';},2000);}catch{copy.textContent='Selecteer de tekst om te kopiëren';}};}
  }
  root.append(box);
 }
}
async function load(value){
 if(!value)return;
 btn.disabled=true;
 try{
  const response=await fetch('https://weerlab-landelijk-voorleesweer.dawn-term-a69f.workers.dev/editions',{headers:{Authorization:'Bearer '+value},cache:'no-store',signal:AbortSignal.timeout(9000)});
  if(response.status===401){code='';root.replaceChildren();root.hidden=true;form.hidden=false;notice.textContent='Deze inlogcode klopt niet.';return;}
  if(response.status===429){notice.textContent='Te veel pogingen. Wacht even en probeer het opnieuw.';return;}
  if(!response.ok)throw Error('fetch');
  render(await response.json());code=value;root.hidden=false;form.hidden=true;notice.textContent='';
 }catch{notice.textContent='De edities konden niet worden geladen. Probeer het zo nog eens.';}finally{btn.disabled=false;}
}
form.addEventListener('submit',event=>{event.preventDefault();notice.textContent='';const value=input.value.trim();input.value='';load(value);});
setInterval(()=>{if(code&&!document.hidden)load(code);},180000);
