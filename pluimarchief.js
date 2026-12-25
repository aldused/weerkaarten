'use strict';
(function(){
const H=3600000, root=location.hostname==='localhost'||location.hostname==='127.0.0.1'?'./':'https://data.weerlab.nl/';
const core=['temperature_2m','precipitation','wind_speed_10m','wind_gusts_10m','snowfall'];
const el=id=>document.getElementById(id);
const fmtDate=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'});
const shortDate=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
const timeParts=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric',hour:'2-digit',hourCycle:'h23'});
let entries=[],active,controller;const qp=new URLSearchParams(location.search);
const token=r=>r.slice(0,10).replaceAll('-','')+'T00';
function validEntry(r){return /^\d{4}-\d{2}-\d{2}T00:00:00Z$/.test(r?.run||'')&&r.hours===360&&r.path==='pluimarchief/'+token(r.run)+'/debilt.json'&&core.every(f=>r.fields?.includes(f))}
function verify(d,r){
 const t=Date.parse(r.run);
 if(d.schema!==1||d.run!==r.run||d.latitude!==52||d.longitude!==5.25||d.times_ms?.length!==361||!d.times_ms.every((v,i)=>v===t+i*H))throw Error('De modelrun of het roosterpunt komt niet overeen.');
 for(const f of core){const a=d.members?.[f];if(a?.length!==51||a.some(row=>row?.length!==361||row.some(v=>!Number.isFinite(v))))throw Error('Onvolledige modelreeks: '+f)}
 return d;
}
function status(s,bad=false){el('status').textContent=s;el('status').classList.toggle('error',bad)}
function buttons(v){for(const id of ['png','raw','copy'])el(id).disabled=v}
async function load(){
 controller?.abort();controller=new AbortController();const local=controller,r=entries.find(x=>x.run===el('date').value);
 active=null;buttons(true);el('frame').hidden=true;el('horizon').textContent='—';
 if(!r){status('Geen volledige 00 UTC-run op deze datum.',true);return}
 status('De oorspronkelijke 00 UTC-modeldata laden…');
 try{const response=await fetch(root+r.path,{signal:local.signal});if(!response.ok)throw Error('Archiefbestand niet beschikbaar.');
 const d=verify(await response.json(),r);if(local!==controller)return;
 active={d,r};draw(d,r);el('frame').hidden=false;buttons(false);el('horizon').textContent='15 dagen';
 status('De Bilt · '+fmtDate.format(new Date(r.run))+' · 00 UTC · 51 reeksen');}
 catch(e){if(e.name!=='AbortError'&&local===controller)status('Deze pluim kon niet worden geladen. '+e.message,true)}
}
function cumulative(a){return a.map(row=>{let sum=0;return row.map(v=>sum+=v)})}
function rain6(d){return {times:d.times_ms.filter((_,i)=>i>0&&i%6===0),a:d.members.precipitation.map(row=>{let out=[];for(let i=6;i<row.length;i+=6)out.push(row.slice(i-5,i+1).reduce((a,b)=>a+b,0));return out})}}
function stats(a){let mean=[],median=[];for(let i=0;i<a[0].length;i++){const v=a.slice(1).map(row=>row[i]).sort((a,b)=>a-b);mean.push(v.reduce((a,b)=>a+b,0)/50);median.push((v[24]+v[25])/2)}return {mean,median}}
function range(a,kind){let lo=Infinity,hi=-Infinity;for(const row of a)for(const v of row){lo=Math.min(lo,v);hi=Math.max(hi,v)}
 if(kind==='temp')return [Math.min(-5,Math.floor(lo/5)*5),Math.max(15,Math.ceil(hi/5)*5),5];
 if(kind==='snow'){let step=hi<=5?1:hi<=30?5:10;return [0,Math.max(step,Math.ceil(hi/step)*step),step]}
 if(kind==='rain'){let step=hi<=8?1:hi<=24?2:5;return [0,Math.max(8,Math.ceil(hi/step)*step),step]}
 let step=hi<=40?5:hi<=100?10:20;return [0,Math.max(10,Math.ceil(hi/step)*step),step];
}
function draw(d,r){
 const canvas=el('chart'),ctx=canvas.getContext('2d'),CW=2970,CH=2100,S=1.2;canvas.width=Math.round(CW*S);canvas.height=Math.round(CH*S);ctx.scale(S,S);ctx.fillStyle='white';ctx.fillRect(0,0,CW,CH);
 const ts=d.times_ms,start=ts[0],end=ts.at(-1),m=d.members,rr=rain6(d);
 const panels=[
 {title:'Temperatuur (°C)',kind:'temp',a:m.temperature_2m,t:ts},
 {title:'Windsnelheid (km/uur)',kind:'wind',a:m.wind_speed_10m,t:ts},
 {title:'Neerslag (mm, voorafgaande 6 uur)',kind:'rain',a:rr.a,t:rr.times},
 {title:'Windstoten (km/uur)',kind:'wind',a:m.wind_gusts_10m,t:ts},
 {title:'Neerslagsom (mm)',kind:'sum',a:cumulative(m.precipitation),t:ts},
 {title:'Sneeuwsom (cm)',kind:'snow',a:cumulative(m.snowfall),t:ts}];
 const clocks=ts.map(t=>{const p=Object.fromEntries(timeParts.formatToParts(t).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));return {t,h:+p.hour,day:p.weekday+' '+p.day}});
 const txt=(s,x,y,font='400 17px Arial',color='#303030',align='left')=>{ctx.font=font;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(s,x,y)};
 const drawLine=(x,y,x2,y2,c,w=1,dash=[])=>{ctx.strokeStyle=c;ctx.lineWidth=w;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();ctx.setLineDash([])};
 txt('Ensemblepluim De Bilt',CW/2,58,'700 42px Arial','#3b3b3b','center');
 txt('ECMWF IFS-ENS · 50 verstoorde leden + oper./controle (51 berekeningen) · '+fmtDate.format(new Date(r.run))+' · 00 UTC · 15 dagen',CW/2,92,'400 22px Arial','#414141','center');
 const gap=16,margin=30,top=140,W=(CW-2*margin-gap)/2,PH=(CH-top-70-2*gap)/3;
 panels.forEach((p,i)=>{
 const ox=margin+(i%2)*(W+gap),oy=top+Math.floor(i/2)*(PH+gap),L=ox+75,R=ox+W-85,Y=oy+118,B=oy+PH-84,PW=R-L,PY=B-Y;
 const [min,max,step]=range(p.a,p.kind),px=t=>L+(t-start)/(end-start)*PW,py=v=>B-(v-min)/(max-min)*PY;
 ctx.strokeStyle='#c9c9c9';ctx.lineWidth=1;ctx.strokeRect(ox,oy,W,PH);
 txt(p.title,L,oy+38,'700 31px Arial','#3b3b3b');txt('De Bilt · '+fmtDate.format(new Date(r.run))+' · ENS-run 00 UTC',R,oy+69,'400 19px Arial','#888','right');
 let lx=L;const legend=[[p.kind==='snow'?'#2525bb':'#c72f31',5,[],p.kind==='snow'?'Controle':'Oper. / controle'],['#72bb4d',2,[],'Leden'],['#222',4,[3,5],'gemiddelde'],['#d000ee',4,[12,6],'mediaan (middelste waarde)']];
 for(const [color,w,dash,name] of legend){drawLine(lx,oy+94,lx+36,oy+94,color,w,dash);txt(name,lx+45,oy+101,'400 19px Arial','#222');lx+=name.length*10+74}
 ctx.save();ctx.beginPath();ctx.rect(L,Y,PW,PY);ctx.clip();ctx.fillStyle='#fff';ctx.fillRect(L,Y,PW,PY);
 if(p.kind==='temp'){ctx.fillStyle='#e7f2fc';ctx.fillRect(L,py(0),PW,B-py(0));ctx.fillStyle='#fff1f1';ctx.fillRect(L,Y,PW,py(10)-Y)}
 for(let j=0;j<clocks.length-1;j++){let c=clocks[j];if(c.h<6||c.h>=18){ctx.fillStyle='rgba(123,158,181,.055)';ctx.fillRect(px(c.t),Y,px(clocks[j+1].t)-px(c.t),PY)}}
 for(let v=min;v<=max;v+=step)drawLine(L,py(v),R,py(v),v===0&&p.kind==='temp'?'#171717':'#d7d7d7',v===0&&p.kind==='temp'?3:1.2);
 for(const c of clocks){if(c.h%6===0)drawLine(px(c.t),Y,px(c.t),B,c.h===0?'#777':'#ddd',c.h===0?2:1)}
 const line=(row,color,weight,dash=[])=>{ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.setLineDash(dash);ctx.beginPath();row.forEach((v,j)=>{if(j)ctx.lineTo(px(p.t[j]),py(v));else ctx.moveTo(px(p.t[j]),py(v))});ctx.stroke();ctx.setLineDash([])};
 for(let j=1;j<51;j++)line(p.a[j],'rgba(94,172,54,.36)',1.55);const {mean,median}=stats(p.a);line(mean,'#222',4,[3,5]);line(median,'#d000ee',4,[12,6]);line(p.a[0],p.kind==='snow'?'#2525bb':'#c72f31',5);
 ctx.restore();ctx.strokeStyle='#222';ctx.lineWidth=2;ctx.strokeRect(L,Y,PW,PY);
 for(let v=min;v<=max;v+=step){txt(String(v),L-12,py(v)+6,'400 20px Arial','#252525','right');if(i!==1)txt(String(v),R+12,py(v)+6,'400 20px Arial','#252525','left')}
 if(i===1){const ranges=[[2,8],[3,15],[4,24],[5,33],[6,44],[7,55],[8,66],[9,82],[10,96],[11,110]];for(const [b,v] of ranges)if(v<=max)txt(b+' Bft',R+10,py(v)+5,'400 17px Arial','#303030');}
 for(let j=0;j<clocks.length-1;j++){const c=clocks[j];if(c.h<6||c.h>=18){ctx.fillStyle='#b8c5d0';ctx.fillRect(px(c.t),B+4,px(clocks[j+1].t)-px(c.t)+.5,8)}}
 for(const c of clocks){if(c.h!==0&&c.h!==12)continue;const x=px(c.t);if(c.h===12){txt(c.day,x,B+48,'700 19px Arial','#374752','center');txt('12',x,B+28,'400 16px Arial','#374752','center')}else txt('00',x,B+28,'400 16px Arial','#374752','center')}
 txt('NL-tijd',L-16,B+28,'400 12px Arial','#435763','right');txt('Weerlab.nl · oorspronkelijke ECMWF-run',ox+20,oy+PH-16,'italic 15px Arial','#888');txt('Bron: ECMWF IFS-ENS · 52,00°N / 5,25°E',ox+W-20,oy+PH-16,'italic 15px Arial','#888','right');
 });
 txt('© Weerlab.nl · ECMWF IFS-ENS · Nederlandse tijd · modelrun 00 UTC · 15 dagen vooruit',CW/2,CH-15,'400 18px Arial','#566976','center');
}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function basename(){return 'De-Bilt-zesluik-'+active.r.run.slice(0,10)+'-00UTC'}
el('png').addEventListener('click',()=>{if(active){const name=basename();el('chart').toBlob(b=>{if(b)download(b,name+'.png')},'image/png')}});
el('raw').addEventListener('click',()=>{if(active)download(new Blob([JSON.stringify(active.d)],{type:'application/json'}),basename()+'.json')});
el('copy').addEventListener('click',async()=>{if(!active)return;const u=new URL('pluimarchief.html',location.href);u.searchParams.set('run',active.r.run);try{await navigator.clipboard.writeText(u.href);status('Link gekopieerd: '+shortDate.format(new Date(active.r.run))+' · 00 UTC')}catch(e){status('Directe link: '+u.href)}});
el('date').addEventListener('change',load);
(async()=>{try{const res=await fetch(root+'pluimarchief/debilt-00-index.json',{cache:'no-store'});if(!res.ok)throw Error('Archiefindex niet beschikbaar.');const index=await res.json();if(index.schema!==1||index.station!=='debilt'||index.cycle!=='00')throw Error('Ongeldige archiefindex.');entries=index.runs.filter(validEntry).sort((a,b)=>b.run.localeCompare(a.run));if(!entries.length)throw Error('Geen complete runs.');for(const r of entries){const opt=document.createElement('option');opt.value=r.run;opt.textContent=shortDate.format(new Date(r.run));el('date').appendChild(opt)}const request=qp.get('run');if(entries.some(r=>r.run===request))el('date').value=request;el('date').disabled=false;el('oldest').textContent=shortDate.format(new Date(entries.at(-1).run));el('count').textContent=entries.length+' dagen';load()}catch(e){status('Archief niet bereikbaar. '+e.message,true)}})();
})();
