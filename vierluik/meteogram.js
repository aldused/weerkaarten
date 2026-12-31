import {loadMeteogram,beaufort} from './meteogram-data.js?v=20261231-cloudbars';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),hourFmt=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),days=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric'});
const utc=new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),num=(v,d=1)=>Number.isFinite(v)?v.toLocaleString('nl-NL',{maximumFractionDigits:d}):'—';
const colors=['#c5393e','#2776b2','#147a80','#75889b','#79864b','#132f4b'];
const windUnits={ms:{label:'m/s',f:v=>v},kmh:{label:'km/u',f:v=>Number.isFinite(v)?v*3.6:null},bft:{label:'Bft',f:beaufort}};
const finite=v=>Number.isFinite(v);
const compass=d=>finite(d)?['N','NNO','NO','ONO','O','OZO','ZO','ZZO','Z','ZZW','ZW','WZW','W','WNW','NW','NNW'][Math.round(d/22.5)%16]:'—';
export function domain(values,includeZero=false,minRange=1){let vs=values.filter(finite);if(includeZero)vs.push(0);let lo=vs.length?Math.min(...vs):0,hi=vs.length?Math.max(...vs):1;if(hi-lo<minRange){hi+=minRange/2;lo-=minRange/2;}const q=Math.pow(10,Math.floor(Math.log10((hi-lo)/6)));const s=[1,2,2.5,5,10].map(n=>n*q).find(n=>n>=((hi-lo)/6))||q*10;return [includeZero?0:Math.floor(lo/s)*s,Math.ceil(hi/s)*s,s];}
export function timeTicks(min,max){
 const hours=(max-min)/3600000,major=hours<=72?3:6,minor=hours<=72?1:3,ticks=[];
 for(let t=Math.ceil(min/3600000)*3600000;t<=max;t+=3600000){
 const hhmm=hourFmt.format(t),hour=Number(hhmm.slice(0,2));if(hour%minor)continue;
 ticks.push({t,hour,day:hour===0,show:hour%major===0,label:hhmm.slice(0,2),date:hour===0?days.format(t):''});
 }
 return ticks;
}
function timeGrid(min,max,x,top,bottom,H,left,right){
 return timeTicks(min,max).map(a=>{const xx=x(a.t),anchor=xx<left+12?'start':xx>800-right-12?'end':'middle';
 return `<path d="M${xx} ${top}V${bottom}" stroke="${a.day?'#869eac':a.show?'#cedce4':'#edf2f5'}" stroke-width="${a.day?1.3:1}"${a.day?' data-midnight="true"':''}/>`+(a.show?`<text class="${a.hour%6?'mg-extra-hour':'mg-major-hour'}" x="${xx}" y="${H-16}" text-anchor="${anchor}">${a.label}</text>`:'')+(a.day?`<text class="mg-day-label" x="${xx}" y="${H-3}" text-anchor="${anchor}" font-weight="700">${esc(a.date)}</text>`:'');
 }).join('');
}
export function graph(rows,selected,config){
 const W=800,H=180,left=54,right=54,top=10,bottom=34,ww=W-left-right,hh=H-top-bottom;
 const min=rows[0].t,max=rows.at(-1).t,x=t=>left+(t-min)/(max-min)*ww;
 const arrays=config.series.map(s=>rows.map(r=>s.get(r))),d=config.domain||domain(arrays.filter((_,i)=>!config.series[i].secondary).flat(),config.zero,config.minRange||1),d2=config.secondary?.domain||domain(arrays.filter((_,i)=>config.series[i].secondary).flat(),true);
 const Y=(v,sec=false)=>{const [lo,hi]=sec?d2:d;return top+hh*(1-(v-lo)/(hi-lo));};
 let s=`<svg class="mg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(config.title)}, klik voor tijdstip" data-chart="${esc(config.id)}"><rect x="${left}" y="${top}" width="${ww}" height="${hh}" fill="#fff" stroke="#d7e2e8"/>`;
 for(let i=0;i<24;i++){const t=d[0]+i*d[2]/2;if(t>d[1]+1e-8)break;const y=Y(t),major=i%2===0,zero=Math.abs(t)<1e-8;s+=`<path d="M${left} ${y}H${W-right}" stroke="${zero&&config.id==='temperature'?'#9eb2bd':major?'#dce7ec':'#f0f4f6'}"/>`+(major?`<text x="${left-7}" y="${y+4}" text-anchor="end">${num(Math.abs(t)<1e-8?0:t,2)}</text>`:'');}
 if(config.secondary)for(let t=d2[0],i=0;t<=d2[1]+1e-8&&i<12;t+=d2[2],i++){s+=`<text x="${W-right+6}" y="${Y(t,true)+4}">${num(t,2)}</text>`;}
 s+=`<text x="12" y="${H/2}" transform="rotate(-90 12 ${H/2})" text-anchor="middle">${esc(config.unit)}</text>`;if(config.secondary)s+=`<text x="${W-8}" y="${H/2}" transform="rotate(90 ${W-8} ${H/2})" text-anchor="middle">${esc(config.secondary.unit)}</text>`;
 s+=timeGrid(min,max,x,top,top+hh,H,left,right);
 const clip=`clip-${config.id}`;s+=`<defs><clipPath id="${clip}"><rect x="${left}" y="${top}" width="${ww}" height="${hh}"/></clipPath></defs><g clip-path="url(#${clip})">`;
 config.series.forEach((v,j)=>{const values=arrays[j];if(v.bar){const bw=Math.max(2,ww/rows.length*.72);values.forEach((n,i)=>{if(finite(n)&&n>=0)s+=`<rect x="${x(rows[i].t)-bw/2}" y="${Y(n,v.secondary)}" width="${bw}" height="${Math.max(0,Y(0,v.secondary)-Y(n,v.secondary))}" fill="${v.color}" opacity=".8"/>`;});}else{let path='',open=false;values.forEach((n,i)=>{if(!finite(n)){open=false;return;}path+=`${open?'L':'M'}${x(rows[i].t).toFixed(2)} ${Y(n,v.secondary).toFixed(2)} `;open=true;});if(path)s+=`<path d="${path}" fill="none" stroke="${v.color}" stroke-width="2" ${v.dash?'stroke-dasharray="5 4"':''} vector-effect="non-scaling-stroke"/>`;}});
 const sel=rows[selected];s+=`<path d="M${x(sel.t)} ${top}V${top+hh}" stroke="#067c82" stroke-width="1.7" stroke-dasharray="4 3"/>`;config.series.forEach((v,j)=>{const n=arrays[j][selected];if(finite(n))s+=`<circle cx="${x(sel.t)}" cy="${Y(n,v.secondary)}" r="3" fill="${v.color}" stroke="white"/>`;});s+='</g>';
 if(config.id==='wind'){for(let i=0;i<rows.length;i+=Math.max(1,Math.ceil(rows.length/24))){const a=rows[i].direction;if(finite(a))s+=`<path d="M0 -4V4M-2 1L0 4 2 1" transform="translate(${x(rows[i].t)} ${top+hh-7}) rotate(${a})" fill="none" stroke="#294259" stroke-width="1.4"/>`;}}
 return s+'</svg>';
}
// Each layer has the same 0–100% grey scale; no data is hatched, not clear.
export function cloudShade(n){
 if(!finite(n)||n<0||n>100)return 'url(#mg-cloud-missing)';
 const c=Math.round(250-192*n/100).toString(16).padStart(2,'0');return '#'+c.repeat(3);
}
export function cloudGraph(rows,selected,baseLabel='Wolkenbasis'){
 const W=800,left=54,right=54,top=10,ww=W-left-right,band=26,gap=3,bottom=34;
 const hasBase=rows.some(r=>finite(r.base)),bandsBottom=top+3*band+2*gap,baseTop=bandsBottom+10,baseHeight=56,H=(hasBase?baseTop+baseHeight:bandsBottom)+bottom;
 const min=rows[0].t,max=rows.at(-1).t,x=t=>left+(t-min)/(max-min)*ww;
 const layers=[['H','Hoog','high'],['M','Midden','mid'],['L','Laag','low']];
 let s=`<svg class="mg-chart mg-cloud-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bewolking hoog, midden en laag, klik voor tijdstip" data-chart="cloud"><defs><pattern id="mg-cloud-missing" patternUnits="userSpaceOnUse" width="5" height="5"><rect width="5" height="5" fill="#f3f5f6"/><path d="M0 5L5 0" stroke="#bec9cf" stroke-width="1"/></pattern></defs>`;
 layers.forEach(([abbr,label,key],j)=>{
 const y=top+j*(band+gap);s+=`<text x="${left-7}" y="${y+band/2+4}" text-anchor="end" font-weight="700" aria-label="${label}">${abbr}</text><rect x="${left}" y="${y}" width="${ww}" height="${band}" fill="#fafafa" stroke="#d7e2e8"/>`;
 rows.forEach((r,i)=>{
 const start=i===0?min:(rows[i-1].t+r.t)/2,end=i===rows.length-1?max:(r.t+rows[i+1].t)/2,xx=x(start),w=x(end)-xx;
 const v=r[key];s+=`<rect data-layer="${key}" x="${(xx+.3).toFixed(2)}" y="${y+1}" width="${Math.max(.3,w-.6).toFixed(2)}" height="${band-2}" fill="${cloudShade(v)}"><title>${esc(dt.format(r.t))} · ${label}: ${finite(v)?num(v,0)+'%':'geen data'}</title></rect>`;
 });
 });
 if(hasBase){
 const d=domain(rows.map(r=>r.base),true,1000),Y=v=>baseTop+baseHeight*(1-(v-d[0])/(d[1]-d[0]));s+=`<rect x="${left}" y="${baseTop}" width="${ww}" height="${baseHeight}" fill="#fff" stroke="#d7e2e8"/><text x="${left-7}" y="${baseTop+baseHeight/2+4}" text-anchor="end">Basis (m)</text><text x="${W-right+6}" y="${baseTop+4}">${num(d[1],0)}</text><text x="${W-right+6}" y="${baseTop+baseHeight}">0</text>`;
 let path='',open=false;rows.forEach(r=>{if(!finite(r.base)){open=false;return;}path+=`${open?'L':'M'}${x(r.t).toFixed(2)} ${Y(r.base).toFixed(2)} `;open=true;});if(path)s+=`<path d="${path}" fill="none" stroke="#466075" stroke-width="1.6" vector-effect="non-scaling-stroke" aria-label="${esc(baseLabel)}"/>`;if(finite(rows[selected].base))s+=`<circle cx="${x(rows[selected].t)}" cy="${Y(rows[selected].base)}" r="3" fill="#466075" stroke="white"/>`;
 }
 const plotBottom=hasBase?baseTop+baseHeight:bandsBottom;
 s+=timeGrid(min,max,x,top,plotBottom,H,left,right);
 s+=`<path d="M${x(rows[selected].t)} ${top}V${plotBottom}" stroke="#067c82" stroke-width="1.7" stroke-dasharray="4 3"/></svg>`;
 return s;
}
export function meteogramExportSVG({label,location,period,summary,panels,footnote}){
 const width=1000,header=134,pad=24,chartWidth=952;
 let y=header,body='';
 for(const p of panels){
 const h=Number(p.height)||42,scale=chartWidth/800,block=p.svg?Math.ceil(h*scale)+55:85;
 body+=`<rect x="${pad}" y="${y}" width="${chartWidth}" height="${block}" rx="7" stroke="#d5e0e6" fill="#fff"/><text x="${pad+14}" y="${y+22}" font-size="17" font-weight="700">${esc(p.title)}</text><text x="${pad+14}" y="${y+39}" font-size="12" fill="#466075">${esc(p.legend)}</text>`;
 if(p.svg){const svg=p.svg.replace(/^<svg[^>]*>/,`<svg x="${pad}" y="${y+46}" width="${chartWidth}" height="${h*scale}" viewBox="0 0 800 ${h}">`);body+=svg;}else body+=`<text x="${pad+14}" y="${y+64}" font-size="13" fill="#627c8d">Niet beschikbaar in deze modelrun.</text>`;
 y+=block+9;
 }
 const height=y+58;
 return {width,height,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>text{font-family:Arial,sans-serif;fill:#18364a}svg svg text{font-size:10px;fill:#4d6377}.mg-day-label{font-weight:bold}.mg-extra-hour{display:inline}</style><rect width="${width}" height="${height}" fill="#eaf1f5"/><rect width="${width}" height="124" fill="#10243e"/><rect y="124" width="${width}" height="3" fill="#47b4cc"/><text x="24" y="25" style="fill:#6ec7d9" font-size="13" font-weight="700" letter-spacing="2">WEERLAB.NL · MODELVERWACHTING</text><text x="24" y="54" style="fill:#fff" font-size="24" font-weight="700">${esc(label)}</text><text x="24" y="76" style="fill:#dce7f1" font-size="14">${esc(location)}</text><text x="24" y="96" style="fill:#dce7f1" font-size="13">${esc(period)}</text><text x="24" y="115" style="fill:#b5e7ee" font-size="12">${esc(summary)}</text>${body}<text x="24" y="${y+12}" font-size="11">${esc(footnote)}</text><rect y="${height-30}" width="${width}" height="30" fill="#10243e"/><text x="24" y="${height-10}" style="fill:white" font-size="13" font-weight="700">Weerlab.nl · © Ed Aldus</text><text x="${width-24}" y="${height-10}" style="fill:#b8d5e4" font-size="12" text-anchor="end">Nederlandse lokale tijd</text></svg>`};
}
async function downloadPNG(data,name){
 const object=URL.createObjectURL(new Blob([data.svg],{type:'image/svg+xml;charset=utf-8'}));
 try{const img=new Image();await new Promise((ok,fail)=>{img.onload=ok;img.onerror=fail;img.src=object;});const canvas=document.createElement('canvas');canvas.width=data.width*2;canvas.height=data.height*2;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,canvas.width,canvas.height);const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png'));if(!blob)throw Error('PNG generatie mislukt');const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.style.display='none';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}finally{URL.revokeObjectURL(object);}
}
export function createMeteogram({dialog,onTime,loader=loadMeteogram}){
 const $=id=>dialog.querySelector('#'+id);let controller,result,index=0,unit='ms',generation=0,request;
 const tip=document.createElement('div');tip.className='mg-tooltip';tip.hidden=true;tip.setAttribute('aria-hidden','true');dialog.append(tip);
 const series=(label,key,color,extra={})=>({label,get:r=>r[key],color,...extra});
 function configs(){const u=windUnits[unit];return [
 {id:'temperature',title:'Temperatuur',unit:'°C',series:[series('Temperatuur 2 m','temp',colors[0]),series('Dauwpunt 2 m','dew',colors[1])]},
 {id:'wind',title:'Wind',unit:u.label,zero:true,series:[{label:'Wind 10 m',get:r=>u.f(r.wind),color:colors[2]},{label:'Windstoten',get:r=>u.f(r.gust),color:colors[5],dash:true}]},
 {id:'rain',title:'Neerslag',unit:result?.periodic?'mm/stap':'mm/u',zero:true,secondary:{unit:'mm'},series:[series(result?.periodic?'Per modelstap':'Per uur','rain',colors[1],{bar:true}),series('Som getoonde uren','total',colors[5],{secondary:true})]},
 {id:'cloud',title:'Bewolking',unit:'%',series:[series('H · Hoog','high','#8b8b8b'),series('M · Midden','mid','#8b8b8b'),series('L · Laag','low','#8b8b8b'),series(result?.ceiling?'Ceiling-indicatie':'Wolkenbasis','base','#466075',{secondary:true})]},
 {id:'pressure',title:'Luchtdruk',unit:'hPa',minRange:5,series:[series('Zeeniveau','pressure',colors[5])]}
 ];}
 function render(){if(!result)return;const rows=result.rows,r=rows[index];$('mg-selected').textContent=dt.format(r.t);$('mg-summary').textContent=`${num(r.temp)} °C · wind ${compass(r.direction)} ${num(windUnits[unit].f(r.wind))} ${windUnits[unit].label} · stoten ${num(windUnits[unit].f(r.gust))} ${windUnits[unit].label} · ${num(r.rain,2)} ${result.periodic?'mm/stap':'mm/u'} · ${num(r.pressure)} hPa`;
 $('mg-charts').innerHTML=configs().map(c=>{const any=c.series.some(v=>rows.some(r=>finite(v.get(r))));const missing=c.series.filter(v=>!rows.some(r=>finite(v.get(r)))).map(v=>v.label);return `<section class="mg-panel"><div class="mg-panel-head"><h3>${c.title}</h3><div class="mg-legend">${c.series.filter(v=>!missing.includes(v.label)).map(v=>`<span><i style="background:${v.color}"></i>${esc(v.label)} <b>${num(v.get(r),c.id==='rain'?2:c.id==='cloud'?0:1)}${c.id==='cloud'&&finite(v.get(r))?(v.secondary?' m':'%'):''}</b></span>`).join('')}</div></div>${c.id==='cloud'&&any?'<div class="mg-cloud-scale"><span>0% helder</span><i></i><span>100% bewolkt</span><span class="mg-cloud-nodata">▧ geen data</span></div>'+cloudGraph(rows,index,result.ceiling?'Ceiling-indicatie':'Wolkenbasis'):any?graph(rows,index,c):'<p class="mg-empty">Dit veld is voor deze run niet beschikbaar.</p>'}${missing.length&&any?`<p class="mg-missing">${esc(missing.join(', '))}: ${c.id==='cloud'&&result.cloudBasePending?'wordt geladen…':'niet beschikbaar in deze run'}</p>`:''}</section>`;}).join('');
 $('mg-time').max=rows.length-1;$('mg-time').value=index;$('mg-range').textContent=`${dt.format(rows[0].t)} – ${dt.format(rows.at(-1).t)} · Nederlandse tijd · ${rows.length} tijdstappen`;
 $('mg-note').textContent='Dichtstbijzijnde punt per oorspronkelijk bronrooster. Temperatuur en wind: detailraster waar beschikbaar. Wolkenlagen uit dezelfde modelrun; wolkenbasis ontbreekt bij wolkenvrije uren of wanneer de bron deze niet levert. Geen invulling met andere modellen.';
 }
 function select(i){index=Math.max(0,Math.min(result.rows.length-1,i));render();onTime?.(result.rows[index].t);}
 function pointAt(e,svg){const b=svg.getBoundingClientRect(),xx=(e.clientX-b.left)/b.width*800,frac=(xx-54)/(800-54-54),t=result.times[0]+Math.max(0,Math.min(1,frac))*(result.times.at(-1)-result.times[0]);return result.times.reduce((a,v,i)=>Math.abs(v-t)<Math.abs(result.times[a]-t)?i:a,0);}
 $('mg-unit').onchange=e=>{unit=e.target.value;render();};$('mg-time').oninput=e=>{if(result)select(+e.target.value);};
 $('mg-charts').addEventListener('click',e=>{const svg=e.target.closest('svg');if(!svg||!result)return;tip.hidden=true;select(pointAt(e,svg));});
 $('mg-charts').addEventListener('pointermove',e=>{const svg=e.target.closest('svg');if(!svg||!result||e.pointerType==='touch'){tip.hidden=true;return;}const r=result.rows[pointAt(e,svg)],c=configs().find(v=>v.id===svg.dataset.chart);if(!c)return;
 tip.innerHTML=`<strong>${esc(dt.format(r.t))} NL</strong>`+c.series.map(v=>`<div>${esc(v.label)} <b>${num(v.get(r),c.id==='rain'?2:c.id==='cloud'?0:1)} ${finite(v.get(r))?esc(v.secondary?(c.id==='cloud'?'m':c.secondary?.unit||''):c.unit):''}</b></div>`).join('')+(c.id==='wind'?`<div>Richting <b>${compass(r.direction)} ${num(r.direction,0)}°</b></div>`:'');
 tip.hidden=false;tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-8,e.clientX+14))+'px';tip.style.top=Math.max(8,Math.min(innerHeight-tip.offsetHeight-8,e.clientY+14))+'px';
 });$('mg-charts').addEventListener('pointerleave',()=>tip.hidden=true);
 $('mg-download').onclick=async()=>{if(!result)return;const button=$('mg-download');button.disabled=true;const original=button.textContent;button.textContent='PNG maken…';try{const panels=[...$('mg-charts').querySelectorAll('.mg-panel')].map(p=>{const svg=p.querySelector('svg'),vb=svg?.viewBox.baseVal;return {title:p.querySelector('h3').textContent,legend:[...p.querySelectorAll('.mg-legend span')].map(v=>v.textContent).join(' · ')+(p.querySelector('.mg-cloud-scale')?' · Grijs: 0–100% (arcering = geen data)':'')+(p.querySelector('.mg-missing')?' · '+p.querySelector('.mg-missing').textContent:''),svg:svg?.outerHTML,height:vb?.height};});const data=meteogramExportSVG({label:$('mg-title').textContent,location:$('mg-location').textContent,period:$('mg-range').textContent,summary:$('mg-selected').textContent+' · '+$('mg-summary').textContent,panels,footnote:'Modelverwachting op het dichtstbijzijnde punt; geen invulling uit andere modellen.'});const name='weerlab-meteogram-'+result.model+'-'+result.lat.toFixed(3)+'-'+result.lon.toFixed(3)+'-'+new Date(result.run).toISOString().slice(0,13).replace(/[-T]/g,'')+'Z.png';await downloadPNG(data,name);button.textContent='PNG opgeslagen';}catch{button.textContent='PNG mislukt';}finally{button.disabled=false;setTimeout(()=>button.textContent=original,1800);}};
 $('mg-close').onclick=()=>dialog.close();$('mg-map').onclick=()=>{if(result)onTime?.(result.rows[index].t);dialog.close();};dialog.addEventListener('close',()=>{tip.hidden=true;generation++;controller?.abort();});
 return async function open(req){controller?.abort();controller=new AbortController();const g=++generation;request=req;result=null;$('mg-title').textContent=`${req.label} · Meteogram`;$('mg-location').textContent=`${num(req.lat,3)}° NB · ${num(req.lon,3)}° OL · run ${utc.format(req.run)} UTC`;$('mg-charts').replaceChildren();$('mg-range').textContent='';$('mg-note').textContent='';$('mg-summary').textContent='';$('mg-selected').textContent='';$('mg-status').textContent='Puntverwachting laden…';$('mg-map').disabled=true;$('mg-download').disabled=true;$('mg-time').disabled=true;if(!dialog.open)dialog.showModal();
 const display=data=>{if(g!==generation)return;const first=!result,prior=result?.times[index];result=data;if(first)index=data.times.reduce((a,t,i)=>Math.abs(t-req.time)<Math.abs(data.times[a]-req.time)?i:a,0);else index=Math.max(0,data.times.indexOf(prior));$('mg-status').textContent=data.cloudBasePending?'Wolkenbasis wordt opgehaald…':'';$('mg-map').disabled=false;$('mg-download').disabled=false;$('mg-time').disabled=false;render();};
 try{display(await loader({...req,signal:controller.signal,onCore:display}));}catch(e){if(g===generation&&!controller.signal.aborted)$('mg-status').textContent=e.message||'Puntverwachting momenteel niet beschikbaar.';}
 };
}
