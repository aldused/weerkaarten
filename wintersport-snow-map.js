/* Static, independently refreshed map for the 96-hour snowfall total. */
(() => {
  const box = document.querySelector('#ws-snow-map');
  if (!box) return;
  const info=box.querySelector('[role=status]'), figure=box.querySelector('figure'),
    image=box.querySelector('img'), save=box.querySelector('a'), detail=box.querySelector('details'), rows=box.querySelector('tbody');
  const base='https://data.weerlab.nl/wintersport/video/';
  const fmt=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const utc=s=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|\+00:00)$/.test(s)?Date.parse(s):NaN;
  const unavailable=()=>{figure.hidden=true;detail.hidden=true;info.textContent='Er is op dit moment geen sneeuwkaart beschikbaar.'};
  image.addEventListener('error',unavailable);
  image.addEventListener('load',()=>{figure.hidden=false;detail.hidden=false});
  save.addEventListener('click',async ev=>{
    if(ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey||save.dataset.direct)return;
    ev.preventDefault();
    if(save.dataset.loading)return;
    save.dataset.loading='1';
    try{
      const response=await fetch(save.href,{credentials:'omit'});
      if(!response.ok)throw Error('PNG niet beschikbaar');
      const object=URL.createObjectURL(await response.blob());
      const a=document.createElement('a');a.href=object;a.download=save.download;a.click();
      setTimeout(()=>URL.revokeObjectURL(object),3000);
    }catch{save.dataset.direct='1';save.textContent='Open PNG om op te slaan ↗'}
    finally{delete save.dataset.loading}
  });
  fetch(base+'latest-map.json',{cache:'no-cache',credentials:'omit',redirect:'error'}).then(r=>{
    if(!r.ok)throw Error('Geen metadata');return r.json();
  }).then(data=>{
    const [publish,run,start,end]=[data.published_at,data.reference_utc,data.valid_start_utc,data.valid_end_utc].map(utc);
    if(![publish,run,start,end].every(Number.isFinite)||run>start||end-start!==96*3600000||
       !['kaart-a.png','kaart-b.png'].includes(data.image_file)||!/^[a-f0-9]{64}$/.test(data.sha256)||
       !/^\d{4}-\d{2}-\d{2}$/.test(data.date)||!/^ECMWF IFS 0\.(1|25)°$/.test(data.model)||
       !Array.isArray(data.places)||data.places.length!==16||data.places.some(p=>typeof p.name!=='string'||!p.name||p.name.length>60||!Number.isInteger(p.cm)||p.cm<0||p.cm>500))
      throw Error('Ongeldige metadata');
    info.textContent=fmt.format(start)+' uur t/m '+fmt.format(end)+' uur (Nederlandse tijd) · '+data.model+'.';
    if(end<Date.now())info.textContent+=' Laatst beschikbare kaart; de periode is voorbij.';
    rows.replaceChildren(...data.places.map(p=>{
      const row=document.createElement('tr'), name=document.createElement('th'), cm=document.createElement('td');
      name.scope='row';name.textContent=p.name;cm.textContent=p.cm+' cm';row.append(name,cm);return row;
    }));
    const url=base+data.image_file+'?v='+data.sha256.slice(0,16);
    save.href=url;save.download='Verse_sneeuw_Alpen_'+data.date+'.png';image.src=url;
  }).catch(unavailable);
})();