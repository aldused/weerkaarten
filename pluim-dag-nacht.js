/* Shared clock axis: Dutch civil time, independent of forecast sampling. */
(function(root){
'use strict';
const H=3600000,formatter=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
function local(t){const p=formatter.formatToParts(new Date(t)),get=k=>p.find(v=>v.type===k).value;return {hour:Number(get('hour')),weekday:get('weekday').replace('.',''),date:get('day')+'-'+get('month'),key:get('year')+get('month')+get('day')};}
function bands(start,end){const out=[];if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return out;for(let t=start;t<end;){const next=Math.min(end,(Math.floor(t/H)+1)*H),p=local(t),day=p.hour>=6&&p.hour<18,last=out.at(-1);if(last&&last.day===day&&last.local.key===p.key)last.end=next;else out.push({start:t,end:next,day,local:p});t=next;}return out;}
const COLORS={day:'#f1f3f5',night:'#a8b8c8',ink:'#344054',line:'#d0d7df'};
function axisData(start,end,width,large=false){
 const rows=bands(start,end),ticks=[],days=[];
 if(!(end>start)||!(width>0))return {rows,ticks,days,timeFont:10,dayFont:11};
 for(let t=Math.ceil(start/H)*H;t<=end;t+=H){const p=local(t);if(p.hour%6===0)ticks.push({time:t,local:p});}
 for(const b of rows){const last=days.at(-1);if(last&&last.local.key===b.local.key)last.end=b.end;else days.push({...b});}
 const gap=width*6*H/(end-start);
 return {rows,ticks,days,timeFont:Math.min(large?18:11,gap*.78),dayFont:Math.min(large?21:12,gap*1.35)};
}
function svg({start,end,x,y,width,large=false,labels=true,panelIndex=null}){
 if(!(end>start))return '';const {rows,ticks,days,timeFont,dayFont}=axisData(start,end,width,large),px=t=>x+(t-start)/(end-start)*width;
 const bandY=y+(large?4:3),bandH=large?8:5,timeY=y+(large?27:19),dayY=y+(large?47:35);
 let s='<g class="axis-daynight" aria-label="Nederlandse kloktijd: dag 06–18 uur, nacht 18–06 uur (geen zonsopkomst of -ondergang)">';
 for(const b of rows)s+=`<rect class="axis-daynight-band" data-period="${b.day?'day':'night'}" x="${px(b.start).toFixed(2)}" y="${bandY}" width="${(px(b.end)-px(b.start)).toFixed(2)}" height="${bandH}" fill="${b.day?COLORS.day:COLORS.night}" stroke="${COLORS.line}" stroke-width=".3"><title>${b.day?'Dag 06:00–18:00':'Nacht 18:00–06:00'} · Nederlandse kloktijd</title></rect>`;
 if(labels){
 s+=`<text class="axis-timezone" x="${x-(large?13:8)}" y="${timeY}" font-size="${large?13:9}" text-anchor="end" fill="${COLORS.ink}">NL-tijd</text>`;
 for(const tick of ticks){const p=tick.local,xx=px(tick.time),h=String(p.hour).padStart(2,'0'),f=timeFont; s+=`<line x1="${xx.toFixed(2)}" y1="${bandY}" x2="${xx.toFixed(2)}" y2="${bandY+bandH}" stroke="#728294" stroke-width=".5"/><text class="axis-time-label" data-hour-tick="${h}" x="${xx.toFixed(2)}" y="${timeY}" font-size="${f.toFixed(1)}" font-weight="${p.hour===0?700:500}" text-anchor="middle" fill="${COLORS.ink}">${h}</text>`;}
 for(const d of days){if(px(d.end)-px(d.start)<dayFont*2.7)continue;const xx=px((d.start+d.end)/2),label=d.local.weekday+' '+Number(d.local.date.slice(0,2));s+=`<text class="axis-day-label plot-day-label"${panelIndex==null?'':` data-panel-index="${panelIndex}"`} x="${xx.toFixed(2)}" y="${dayY}" font-size="${dayFont.toFixed(1)}" font-weight="600" text-anchor="middle" fill="${COLORS.ink}">${label}</text>`;}
 }
 return s+'</g>';
}
function canvas(ctx,start,end,left,y,width,options={}){
 const {rows,ticks,days,timeFont,dayFont}=axisData(start,end,width),x=t=>left+(t-start)/(end-start)*width;
 ctx.save();ctx.textAlign='center';ctx.textBaseline='alphabetic';
 for(const b of rows){ctx.fillStyle=b.day?COLORS.day:COLORS.night;ctx.fillRect(x(b.start),y+3,x(b.end)-x(b.start),6);}
 for(const tick of ticks){const xx=x(tick.time),p=tick.local,h=String(p.hour).padStart(2,'0');ctx.fillStyle='#728294';ctx.fillRect(xx,y+3,.6,6);if((width*6*H/(end-start)<9&&p.hour%12!==0)||(width*6*H/(end-start)<4.5&&p.hour!==0))continue;ctx.fillStyle=COLORS.ink;ctx.font=(p.hour===0?'700 ':'500 ')+timeFont+'px Arial';ctx.fillText(h,xx,y+21);}
 ctx.font='600 '+dayFont+'px Arial';ctx.fillStyle=COLORS.ink;
 for(const d of days){if(x(d.end)-x(d.start)<dayFont*2.7)continue;ctx.fillText(d.local.weekday+' '+Number(d.local.date.slice(0,2)),x((d.start+d.end)/2),y+37);}
 ctx.restore();
}
function chartPlugin(getTimes=null){return{id:getTimes?'sharedClockAxisTimes':'sharedClockAxisLinear',beforeUpdate(chart){const scale=chart.options.scales?.x;if(!scale)return;if(getTimes){const ts=getTimes(chart);if(!Array.isArray(ts)||ts.length<2)return;}scale.ticks=scale.ticks||{};scale.ticks.display=false;scale.afterFit=s=>{s.height=Math.max(s.height,43);};},afterDraw(chart){const scale=chart.scales.x,a=chart.chartArea;if(!scale||!a)return;let start,end;
 if(getTimes){const ts=getTimes(chart);if(!Array.isArray(ts)||ts.length<2)return;start=+new Date(ts[0]);end=+new Date(ts.at(-1));}
 else{start=scale.min;end=scale.max;}
 if(end>start){
  const n=getTimes?getTimes(chart).length:0;
  const left=n?scale.getPixelForValue(0):scale.left,right=n?scale.getPixelForValue(n-1):scale.right;
  if(Number.isFinite(left)&&right>left)canvas(chart.ctx,start,end,left,a.bottom,right-left);
 }
}};}
const key='<span style="display:inline-block;background:#f1f3f5;border:1px solid #d0d7df;padding:0 6px">Dag 06–18 uur</span> · <span style="display:inline-block;background:#a8b8c8;padding:0 6px">Nacht 18–06 uur</span> · Nederlandse kloktijd (geen zonsopkomst/-ondergang)';
const api={bands,svg,canvas,chartPlugin,axisData,local,key,COLORS};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.WeerlabDayNight=api;
if(root.document)root.document.addEventListener('DOMContentLoaded',()=>{const target=document.querySelector('.page-wrap,.comparison-card,.charts-stack,.panel-grid,.chart-wrap,#grafiek-wrap');if(target&&!document.querySelector('.daynight-key')){const el=document.createElement('div');el.className='daynight-key';el.style.cssText='padding:8px 20px;font:600 12px/1.6 Arial,sans-serif;color:#344054';el.innerHTML=key;target.before(el);}});
})(typeof globalThis!=='undefined'?globalThis:this);
