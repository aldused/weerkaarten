'use strict';
// Render the same Dutch clock axis as the public plumes, as SVG elements so the
// Kaartenstudio's existing SVG-to-PNG exporter preserves the exact time scale.
function renderEditorClock(r, start, end, left, width, top, height, font, mode) {
  const clock = globalThis.WeerlabDayNight;
  if (!clock || !(end > start)) return null;
  const { rows, ticks, days, timeFont, dayFont } = clock.axisData(start, end, width);
  const x = t => left + (t - start) / (end - start) * width, bottom = top + height;
  const grid = mode === 'labels' ? [] : ticks.map(({time,local}) => r.jsx('line', {
    x1:x(time),x2:x(time),y1:top,y2:bottom,stroke:local.hour===0?'rgba(148,163,184,.34)':'rgba(148,163,184,.15)',strokeWidth:local.hour===0?1.2:.7,
  },'grid-'+time));
  if (mode === 'grid') return r.jsxs('g',{children:grid});
  const bands = rows.map(b => r.jsx('rect', {x:x(b.start),y:bottom+4,width:x(b.end)-x(b.start),height:6,fill:b.day?clock.COLORS.day:clock.COLORS.night,'data-period':b.day?'day':'night'},'band-'+b.start));
  const labels = ticks.map(({time,local}) => r.jsxs('g',{children:[
    r.jsx('line',{x1:x(time),x2:x(time),y1:bottom+4,y2:bottom+10,stroke:'#728294',strokeWidth:.5}),
    local.hour%12===0?r.jsx('text',{x:x(time),y:bottom+23,textAnchor:'middle',fontSize:Math.min(timeFont,width*6*3600000/(end-start)*.68),fontFamily:font,fontWeight:local.hour===0?800:500,fill:'#E2E8F0','data-hour-tick':String(local.hour).padStart(2,'0'),children:String(local.hour).padStart(2,'0')}):null,
  ]},'tick-'+time));
  const dates = days.filter(d=>x(d.end)-x(d.start)>=dayFont*2.7).map(d=>r.jsx('text',{x:x((d.start+d.end)/2),y:bottom+36,textAnchor:'middle',fontFamily:font,fontSize:dayFont,fontWeight:700,fill:'#B8D9EA','data-day-label':d.local.key,children:d.local.weekday+' '+Number(d.local.date.slice(0,2))},'day-'+d.local.key));
  return r.jsxs('g',{'aria-label':'Nederlandse kloktijd: dag 06–18 uur, nacht 18–06 uur (geen daglichtindeling)',className:'axis-daynight',children:[...grid,...bands,r.jsx('text',{x:left-8,y:bottom+23,textAnchor:'end',fontFamily:font,fontSize:9,fill:'#94A3B8',children:'NL-tijd'}),...labels,...dates]});
}
const fn = '(' + renderEditorClock.toString() + ')';
function replaceOnce(source, old, updated, label){
  if(source.includes(updated))return source;
  const count=source.split(old).length-1;
  if(count===1)return source.replace(old,updated);
  throw Error(label+': verwacht een exacte treffer, kreeg '+count);
}
function replaceSlice(source,start,end,replacement,label){
  if(source.includes(replacement))return source;
  if(source.split(start).length!==2)throw Error(label+': beginanker niet uniek');
  const a=source.indexOf(start),b=source.indexOf(end,a);
  if(b<0||b-a>3500)throw Error(label+': eindanker niet veilig');
  return source.slice(0,a)+replacement+source.slice(b);
}
function patchEditorPlumeClock(source,national){
  if(national){
    source=replaceSlice(source,'days=(P,o)=>dayParts.map((q,v)=>{',',unavailable=(P,o,q)=>','days=(P,o)=>'+fn+'(r,b,J,B,y,P,o,Q,"all")','landelijke pluim klokas');
    source=replaceOnce(source,'panels.map((P,o)=>renderPanel(top+o*gap,panelHeight,P)),r.jsx("text",{x:C+52,y:k+w-25','panels.map((P,o)=>renderPanel(top+o*gap,panelHeight,P)),r.jsx("text",{x:C+52,y:k+w-42,fontSize:11,fontWeight:600,fill:"#B8D9EA",fontFamily:Q,children:"NL-tijd · lichte balk: dag 06–18 uur · blauwgrijs: nacht 18–06 uur (klokindeling)"}),r.jsx("text",{x:C+52,y:k+w-25','landelijke legenda');
  }else{
    source=replaceSlice(source,'Ft=(Y,xA)=>LA.map((wA,GA)=>',';return r.jsxs("g",{onMouseDown:t','Ft=(Y,xA)=>'+fn+'(r,b,J,B,y,Y,xA,R,"grid"),An=(Y,xA)=>'+fn+'(r,b,J,B,y,Y,xA,R,"labels")','regionale pluim klokas');
    source=replaceOnce(source,'height:xA+94,rx:22','height:xA+110,rx:22','regionale paneelmarge');
    source=replaceOnce(source,'r.jsxs("text",{x:C+52,y:k+w-24,fontSize:14,fontWeight:600,fill:"#64748B",fontFamily:R,children:["Bron: ECMWF IFS-ENS','r.jsx("text",{x:C+52,y:k+w-43,fontSize:11,fontWeight:600,fill:"#B8D9EA",fontFamily:R,children:"NL-tijd · lichte balk: dag 06–18 uur · blauwgrijs: nacht 18–06 uur (klokindeling)"}),r.jsxs("text",{x:C+52,y:k+w-24,fontSize:14,fontWeight:600,fill:"#64748B",fontFamily:R,children:["Bron: ECMWF IFS-ENS','regionale legenda');
  }
  return source;
}
module.exports={patchEditorPlumeClock};
