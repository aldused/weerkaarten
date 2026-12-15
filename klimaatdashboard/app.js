const url=f=>new URL(f,import.meta.url).href
function asset(file){
  return new Promise((ok,fail)=>{
    const css=file.endsWith('.css'),el=document.createElement(css?'link':'script')
    if(css){el.rel='stylesheet';el.href=url(file)}else el.src=url(file)
    el.onload=ok;el.onerror=fail;document.head.append(el)
  })
}
let resources
async function load(){
  const response=await fetch(url('temperatuur.gz'),{cache:'no-cache'})
  if(!response.ok)throw Error(response.status)
  const raw=await response.arrayBuffer()
  const body=new Blob([raw]).stream()
  const data=await new Response(new Uint8Array(raw)[0]===31?body.pipeThrough(new DecompressionStream('gzip')):body).json()
  if(!data.processed||!data.day?.length)throw Error('Onvolledige klimaatreeks')
  return data
}
export async function start(root){
  root.style.cssText="position:fixed;inset:0;z-index:10000;background-color:#0b2138;color:white";root.textContent='Klimaatgegevens laden…'
  try{
    resources??=Promise.all([asset('style.css'),asset('plotly.min.js').then(()=>asset('nl.js'))])
    const [,data]=await Promise.all([resources,load()])
    root.removeAttribute("style");if(root.isConnected) dashboard(root,data)
  }catch(error){resources=null;console.error(error);root.innerHTML='<a href="/">← Weerlab</a> · Klimaatgegevens laden mislukt. Vernieuw de pagina.'}
}
const months='januari februari maart april mei juni juli augustus september oktober november december'.split(' ')
const fmt=(x,n=2)=>x.toFixed(n).replace('.',',')
const date=s=>new Date(s).toLocaleDateString('nl-NL',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
const col=(a,i)=>a.slice(1).map(r=>r[i])
const last=a=>a.at(-1)
const source='https://dashboard.theclimatebrink.com/'
function dashboard(root,d){
  const [stamp,latest]=last(d.day),yr=+stamp.slice(0,4),month=months[+stamp.slice(5,7)-1],day=+stamp.slice(8)
  const [,,ytd,forecast,lo,hi]=last(d.annual),m=last(d.month),ni=d.nino[3]
  const status=d.preliminary.includes(stamp)?'voorlopig':'definitief'
  const ranks=d.rank.slice(1),probs=ranks.map(r=>r[2]),best=probs.indexOf(Math.max(...probs))+1
  const rank=v=>1+d.month.slice(1,-1).filter(r=>r[1]>v).length
  const dayrank=1+d.day.slice(1).filter(r=>r[0].slice(5)===stamp.slice(5)&&r[1]>latest).length
  let prefs={}
  try{prefs=JSON.parse(localStorage.getItem('wl-klimaat')||'{}')}catch{}
  const plots=new Map()
  let observer,unit,factor,hot,cool,gold,dim,edge,panel,table,labels
  const t=(v,sign=true)=>(sign&&v>0?'+':'')+fmt(v*factor)+' °'+unit
  const button=(key,title,symbol)=>`<button data-key="${key}" aria-label="${title}" title="${title}" aria-pressed="${!!prefs[key]}">${symbol}</button>`
  const toggle=(key,a,b)=>`<div class="buttons">${[a,b].map((s,i)=>`<button data-key="${key}" data-choice="${i}" aria-pressed="${!!prefs[key]===!!i}">${s}</button>`).join('')}</div>`
  const card=(a,b,c)=>`<div><small>${a}</small><strong>${b}</strong>${c}</div>`
  const section=(i,title,tag,desc)=>`<section><div class="row"><h2><em>0${i}</em>${title}</h2><small>${tag}</small></div><p>${desc}</p>`
  const graph=(i,caption,controls='',cls='')=>`<article class="${cls}"><div class="controls"><h3>${labels[i]}</h3>${controls}</div><div class="plot" data-i="${i}" aria-label="${labels[i]}"></div><div class="row caption">${caption}<div><button data-png="${i}">↓ PNG</button><button data-csv="${i}">↓ CSV</button></div></div></article>`
  function render(){
    const scroll=root.scrollTop
    observer?.disconnect()
    for(const el of plots.values())Plotly.purge(el)
    plots.clear()
    root.classList.toggle('light',!!prefs.light)
    ;[hot,cool,gold,dim,edge,panel]=['hot','cool','gold','dim','edge','card'].map(k=>getComputedStyle(root).getPropertyValue('--'+k).trim())
    unit=prefs.f?'F':'C';factor=prefs.f?1.8:1
    labels=['','Wereldwijde temperatuurafwijking ten opzichte van 1850–1900','Het lopende jaar in historisch perspectief',month[0].toUpperCase()+month.slice(1)+' '+yr+' · Maandverwachting','Jaarlijkse temperatuurafwijking en verwachting voor '+yr,'Kans op een plaats in de ranglijst van warmste jaren','Hoe de verwachting voor '+yr+' is veranderd','Alle dagen sinds 1940','De temperatuurverdeling verschuift naar warmer weer']
    table=[null,prefs.year?d.year:d.day,prefs.abs?d.absolute:d.context,d.month,d.annual,d.rank,d.history,prefs.heat?d.matrix:d.day,d.day]
    root.innerHTML=`<header><a class="logo" href="/" title="Terug naar Weerlab"><img src="${url('../weerlab_logo.svg')}" alt="Weerlab"><span>Klimaatdashboard</span></a>
    <nav><button data-top class="active">Temperatuur</button>${[['enso','ENSO-verwachting'],['impacts','Invloed van El Niño'],['map','Opwarmingskaart'],['models','Modellen en waarnemingen']].map(([id,name])=>`<a href="${source}#${id}" title="Open bij The Climate Brink" target="_blank" rel="noopener">${name} ↗</a>`).join('')}</nav>
    <div class="tools"><small>ERA5 · dagelijks</small><small>● ${date(stamp)}</small>${button('light','Lichte modus','☀')}${button('fixed','Statische grafieken',prefs.fixed?'▧':'⌁')}${button('f','Wissel tussen Celsius en Fahrenheit','°'+unit)}</div></header>
    <div class="wrap">${Date.now()-Date.parse(stamp)>5*864e5?'<p role="status">De gegevens lopen achter. Laatste geldige dag: '+date(stamp)+'.</p>':''}
    <div class="hero"><div><div class="label">Jaarverwachting · ${yr}</div>
    <h1>Dit jaar wordt naar verwachting <em>${t(forecast,false)}</em> <span>±${t((hi-lo)/2,false)}</span> warmer dan in 1850‑1900.</h1>
    <p>Tot nu toe ligt het jaargemiddelde <b>${t(ytd,false)}</b> boven het pre-industriële niveau. De verwachting combineert ERA5 met de ENSO-verwachtingen van meerdere modellen.</p></div>
    <div><div class="row meta"><b>Verwachte plek · ${best}e</b>Monte Carlo · ENSO</div>
    <div class="bar">${[probs[0],probs[1],Math.max(0,1-probs[0]-probs[1])].map(p=>`<div style="width:${p*100}%">${p>.08?fmt(100*p,0)+'%':''}</div>`).join('')}</div>
    <div class="row meta"><span>● Warmste jaar</span><span>● Tweede</span><span>● Derde of lager</span></div></div></div>
    <div class="stats">${card('Laatste dag · '+date(stamp),t(latest)+' <span>'+status+'</span>',dayrank===1?'Warmste ooit op deze datum':dayrank+'e warmste op deze datum')}
    ${card(month+' · prognose',t(m[3])+' <span>('+fmt(m[4]*factor)+' – '+fmt(m[7]*factor)+')</span>',day+' dagen · plek '+rank(m[3])+' ('+rank(m[7])+'–'+rank(m[4])+')')}
    ${card('Gemiddelde · 365 dagen',t(mean(col(d.day,1).slice(-365))),'Ten opzichte van 1850–1900')}
    ${card('ENSO · dagelijkse index',(ni>=.5?'El Niño':ni<=-.5?'La Niña':'Neutraal')+' '+t(ni),'Niño 3.4 · '+date(d.nino[0])+' · OISSTv2.1')}</div>
    ${section(1,'De actuele situatie','ERA5 · 1940–heden','Vergelijk de dagelijkse wereldtemperatuur met eerdere jaren. Het gemiddelde over 365 dagen dempt de invloed van het weer en de seizoenen.')}
    ${graph(1,prefs.year?'Kalenderjaren, inclusief het gemiddelde tot nu toe.':'Grijs toont de dagwaarden. De gekleurde lijn is het gecentreerde 365-daags gemiddelde.',toggle('year','Dagelijks','Jaarlijks')+toggle('enso','Waargenomen','Zonder ENSO-invloed'))}
    ${graph(2,'De banden tonen het 5e tot 95e percentiel per periode, gladgestreken over zeven dagen.'+(prefs.abs?'':' De stippellijn toont de EC46-verwachting.'),toggle('abs','Afwijking','Absolute temperatuur'))}</section>
    ${section(2,'Waar stevenen we dit jaar op af?','Prognoses · '+yr,'De maand- en jaarverwachting combineren de beschikbare dagwaarden met modeluitkomsten. De verticale lijnen geven de onzekerheid aan.')}
    <div class="pair">${graph(3,`Tot nu toe ${t(m[2])}. Verwacht ${t(m[3])} (${t(m[4])} tot ${t(m[7])}, 90% bereik), plek ${rank(m[3])}.`)}
    ${graph(4,`Verwacht ${t(forecast)} (95% interval van ${t(lo)} tot ${t(hi)}). Meest waarschijnlijke plek: ${best}.`)}</div>
    ${graph(5,'Kansen uit simulaties met de ENSO-modellen en regressiefouten. In december resteert alleen de regressieonzekerheid.','','rank')}
    ${graph(6,'De band geeft het 95%-interval aan. Nieuwe ENSO-verwachtingen kunnen de prognose plotseling veranderen.')}</section>
    ${section(3,'De ontwikkeling op lange termijn','1940–heden','Elke dag als kleurvak en elk jaar als verdeling van de dagelijkse temperatuurafwijkingen.')}
    ${graph(7,'Elke kolom is een jaar. Elke rij is een dagnummer, inclusief dag 366 in schrikkeljaren.',toggle('heat','Afwijking','Absolute temperatuur'))}
    ${graph(8,'Elke curve toont de kansdichtheid van één jaar. De stippellijn geeft het onvolledige jaar aan.','','ridge')}</section>
    <footer><small>ERA5 · laatste dag ${date(stamp)} · verwerkt ${new Date(d.processed).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam'})} Nederlandse tijd</small>
    <p>Bronnen en ontwerp naar <a href="${source}">The Climate Brink</a>. De vier externe tabbladen openen daar in het Engels. De CSV-bestanden van <a href="https://github.com/hausfath/climate-dashboard">Climate Dashboard</a> leveren de berekende reeksen, intervallen en rangkansen. CSV-downloads behouden de oorspronkelijke kolommen in °C.</p>
    <details><summary>Gegevens en berekeningen</summary>
    <p><a href="https://pulse.climate.copernicus.eu/">Copernicus Climate Pulse</a> levert het wereldwijde oppervlaktegewogen gemiddelde op twee meter uit ECMWF ERA5. Deze heranalyse combineert metingen met modelinformatie. Weerlab vergelijkt elke dag met het <a href="https://sites.ecmwf.int/data/climatepulse/data/series/era5_daily_series_2t_global.csv">ERA5-dagbestand</a> en neemt de voorlopige of definitieve status daaruit over.</p>
    <p>De <a href="https://climate.copernicus.eu/climate-bulletin-about-data-and-analysis">C3S-omrekening</a> van 1991–2020 naar 1850–1900 varieert per dag van 0,79 tot 0,97 °C. Maandwaarden gebruiken afzonderlijke maandcorrecties en een maandklimatologie. Zonder ENSO trekt de bron de geschatte ONI-bijdrage af met exponentieel afnemende gewichten, gemiddeld acht maanden vertraging en in totaal 0,19 °C per ONI-eenheid. De dagelijkse Niño 3.4-index van NOAA is geen officiële seizoensclassificatie.</p>
    <p>De maandprognose gebruikt bij beschikbare EC46-gegevens het gekalibreerde ECMWF-ensemble en de verstreken dagen. De jaarregressie gebruikt jaar, vorig jaargemiddelde, waargenomen en verwachte ENSO, de laatste 30 dagen en het lopende jaargemiddelde. De kansverdeling komt uit Monte Carlo-simulaties. Weerlab controleert deze bronuitkomsten en berekent de jaarcurven met een Gaussische kern en de bandbreedte van Scott.</p></details></footer></div>`
    observer=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
      if(isIntersecting&&target.isConnected){observer.unobserve(target);draw(target)}
    }),{root,rootMargin:'350px'})
    root.querySelectorAll('.plot').forEach(el=>observer.observe(el))
    root.scrollTop=scroll
  }
  function draw(el){
    const i=+el.dataset.i,a=table[i],mobile=el.clientWidth<540
    plots.set(i,el)
    const abs=i===2&&prefs.abs||i===7&&prefs.heat
    const scale=v=>v==null?null:v*factor+(abs&&prefs.f?32:0)
    const values=j=>col(a,j).map(scale)
    const x=col(a,0),traces=[],axis={gridcolor:edge,zeroline:false,automargin:true,nticks:mobile?5:10}
    const layout={paper_bgcolor:panel,plot_bgcolor:panel,margin:{l:mobile?42:66,r:24,t:22,b:45},font:{family:'DM Sans, sans-serif',color:dim,size:mobile?10:12},separators:',.',showlegend:true,legend:{x:.02,y:.98,bgcolor:panel+'db',font:{size:mobile?9:11}},xaxis:{...axis},yaxis:{...axis,title:{text:mobile?'°'+unit:(abs?'Temperatuur':'Afwijking')+' (°'+unit+')'}},shapes:[],annotations:[]}
    const line=(name,x,y,color,width=2,extra={})=>traces.push({type:'scatter',name,x,y,mode:'lines',line:{color,width},hovertemplate:'%{x} · %{y:.2f} °'+unit+'<extra>'+name+'</extra>',...extra})
    function band(name,x,l,h,color,showlegend=true){
      line(name,x.concat([...x].reverse()),l.concat([...h].reverse()),color,0,{fill:'toself',fillcolor:color,hoverinfo:'skip',hovertemplate:null,showlegend})
    }
    function threshold(){
      layout.shapes.push({type:'line',xref:'paper',x0:0,x1:1,y0:scale(1.5),y1:scale(1.5),line:{color:gold,dash:'dash',width:1.5}})
      layout.annotations.push({xref:'paper',x:0,y:scale(1.5),text:fmt(scale(1.5),1)+' °'+unit,showarrow:false,yshift:10,font:{color:gold}})
    }
    const ticks={tickmode:'array',tickvals:[1,32,60,91,121,152,182,213,244,274,305,335],ticktext:months.map(s=>s.slice(0,3))}
    if(i===1){
      const j=prefs.enso?2:1
      threshold()
      if(prefs.year)line('Jaargemiddelde',x,values(j),hot,2,{mode:'lines+markers'})
      else{
        line('Dagwaarde',x,values(j),prefs.light?'rgba(36,119,178,.32)':'rgba(107,184,240,.42)',.75)
        line('365 dagen',x,values(j+2),hot,2.5)
      }
      Object.assign(layout.legend,{y:1.12,orientation:'h'})
      layout.margin.t=44
      if(!prefs.year){const k=a.length-184;layout.annotations.push({x:x[k],y:values(j+2)[k],text:'365 dagen<br>'+t(a[k+1][j+2]),font:{color:hot},showarrow:false,xanchor:'left',xshift:5});layout.margin.r=mobile?65:95}
    }else if(i===2){
      Object.assign(layout.xaxis,ticks,{range:[1,366]})
      const start=ticks.tickvals[+stamp.slice(5,7)-1]
      layout.shapes.push({type:'rect',x0:start,x1:ticks.tickvals[+stamp.slice(5,7)]||366,yref:'paper',y0:0,y1:1,fillcolor:edge,line:{width:0},layer:'below'})
      ;['#6389c43d','#a1b7df40','#eaac8745'].forEach((color,k)=>band(a[0][1+k*2].slice(4,13).replace('_','–'),x,values(1+k*2),values(2+k*2),color))
      a[0].forEach((key,j)=>{
        if(/^\d{4}$/.test(key))line(key,x,values(j),[cool,'#ff9f43','#ff6b6b','#a29bfe'][j-7]||hot,2.5,{customdata:x.map(n=>new Date(Date.UTC(+key,0,n)).toISOString().slice(0,10)),hovertemplate:'%{customdata} · %{y:.2f} °'+unit+'<extra></extra>'})
      })
      if(!abs)threshold()
      const j=a[0].indexOf('ec46_mean')
      if(j>0){
        const ids=x.map((_,k)=>k).filter(k=>k>=last(d.year)[3]&&a[k+1][j]!=null)
        const series=n=>ids.map(k=>scale(a[k+1][j+n])),xx=ids.map(k=>x[k])
        band('EC46 · 90%',xx,series(1),series(4),'#a29bfe25',false)
        band('EC46 · 50%',xx,series(2),series(3),'#a29bfe38',false)
        line('EC46',xx,series(0),hot,2,{line:{dash:'dash',color:'#a29bfe'}})
      }
      Object.assign(layout.legend,mobile?{orientation:'h',y:-.18}:{y:.02,yanchor:'bottom'})
    }else if(i===3||i===4){
      const r=last(a),upper=r[i===3?7:5]
      line('Historisch',x,values(1),getComputedStyle(root).getPropertyValue('--history').trim(),1.8,{mode:'lines+markers',marker:{size:5}})
      line('Tot nu toe',[yr],[scale(r[2])],gold,0,{mode:'markers',marker:{color:gold,size:9,symbol:'diamond'}})
      line('Prognose',[yr],[scale(r[3])],hot,0,{mode:'markers',marker:{color:hot,size:11},error_y:{type:'data',array:[(upper-r[3])*factor],arrayminus:[(r[3]-r[4])*factor],symmetric:false,color:hot}})
      layout.xaxis.range=[1989.2,yr+2]
      layout.yaxis.range=[Math.min(...values(1).slice(50,-1))-.15*factor,Math.max(...values(1).slice(50,-1),scale(upper),scale(r[2]))+.22*factor]
      threshold()
    }else if(i===5){
      const names=ranks.map(([n,,p,y,v])=>(n===1?'Warmste':n+'e warmste')+(mobile?'<br>':'　　 ')+y+' ('+t(v)+')')
      const pct=probs.map(p=>p<.001?'&lt;0,1%':fmt(p*100,1)+'%')
      traces.push({type:'bar',orientation:'h',x:probs,y:names,marker:{color:hot},hovertemplate:'%{y} · %{x:.2%}<extra></extra>'})
      layout.shapes=names.map(y=>({type:'line',x0:0,x1:1,y0:y,y1:y,line:{width:5,color:edge},layer:'below'}))
      layout.annotations=names.map((y,j)=>({xref:'paper',x:1,xshift:9,y,text:pct[j],font:{color:dim,size:12},showarrow:false,xanchor:'left'}))
      Object.assign(layout.yaxis,{title:null,autorange:'reversed',showgrid:false,nticks:0})
      layout.xaxis={range:[0,1],visible:false}
      layout.margin={l:mobile?110:226,r:70,t:8,b:8}
      layout.bargap=.84;layout.showlegend=false
    }else if(i===6){
      band('95% interval',x,values(3),values(4),'#ff8a4725')
      line('Prognose',x,values(1),hot,2.5)
      line('Tot nu toe',x,values(5),gold,1.4)
      layout.xaxis.tickformat='%d %b'
      threshold()
    }else if(i===7){
      const years=col(d.year,0),z=Array.from({length:366},()=>years.map(()=>null)),dates=z.map(row=>row.slice())
      let j=0
      for(const [stamp,v] of d.day.slice(1)){
        const k=+stamp.slice(0,4)-1940
        if(stamp.endsWith('01-01'))j=0
        z[j][k]=scale(abs?a[j+1][k+1]:v);dates[j++][k]=stamp+(d.preliminary.includes(stamp)?' (voorlopig)':'')
      }
      traces.push({type:'heatmap',x:years,y:z.map((_,j)=>j+1),z,customdata:dates,colorscale:['#053061','#2166ac','#4393c3','#92c5de','#d1e5f0','#f7f7f7','#fddbc7','#f4a582','#d6604d','#b2182b','#67001f'].map((c,k)=>[k/10,c]),zmid:scale(abs?14.5:0),hoverongaps:false,hovertemplate:'%{customdata} · %{z:.3f} °'+unit+'<extra></extra>',colorbar:{thickness:12,title:{text:'°'+unit}}})
      layout.xaxis.dtick=mobile?20:10
      layout.yaxis={...ticks,autorange:'reversed'}
    }else{
      const data=col(d.day,1),min=Math.min(...data),max=Math.max(...data)
      const grid=Array.from({length:300},(_,j)=>min-.5+j*(max-min+1)/299)
      const groups=d.day.slice(1).reduce((groups,r)=>{(groups[r[0].slice(0,4)]??=[]).push(r);return groups},{})
      const colors=['#3b4cc0','#6688ed','#9ebeff','#dddcdc','#f7b89c','#dc5d4a','#b40426']
      layout.showlegend=false
      layout.margin.b=84
      colors.forEach((c,j)=>layout.shapes.push({type:'rect',xref:'paper',yref:'paper',x0:j/7,x1:(j+1)/7,y0:-.021,y1:-.005,fillcolor:c,line:{width:0}}))
      for(const [year,rows] of Object.entries(groups)){
        const v=rows.map(r=>r[1]),mu=mean(v),n=v.length
        if(n<2)continue
        const bw=Math.sqrt(v.reduce((s,z)=>s+(z-mu)**2,0)/(n-1))*n**(-.2)
        if(!bw)continue
        const offset=(yr-year)*.4
        const density=grid.map(x=>v.reduce((s,z)=>s+Math.exp(-.5*((x-z)/bw)**2),0)/(bw*n*Math.sqrt(2*Math.PI)))
        line(year,[...grid,min-.5].map(scale),[...density.map(y=>offset+y),offset],'#ffffff88',.7,{fill:'toself',fillgradient:{type:'horizontal',start:scale(min),stop:scale(max),colorscale:colors.map((c,k)=>[k/6,c])},line:{color:'#ffffff99',width:.8,dash:+year===yr?'dash':'solid'},customdata:density.map(y=>y/factor),hovertemplate:year+' · %{x:.2f} °'+unit+'<br>Dichtheid %{customdata:.2f}<extra></extra>'})
      }
      const years=col(d.year,0).filter(y=>(y%5===0&&yr-y>1)||y===yr)
      layout.yaxis={tickvals:years.map(y=>(yr-y)*.4),ticktext:years,showgrid:false,zeroline:false}
      layout.xaxis={range:[scale(min),scale(max)],title:{text:'Afwijking (°'+unit+') t.o.v. 1850–1900'}}
    }
    Plotly.newPlot(el,traces,layout,{locale:'nl',locales:{nl:{dictionary:{'Zoom in':'Inzoomen','Zoom out':'Uitzoomen','Pan':'Verschuiven','Autoscale':'Automatisch schalen','Reset axes':'Assen herstellen','Zoom':'Zoomen','Double-click to zoom back out':'Dubbelklik om uit te zoomen'}}},responsive:true,staticPlot:!!prefs.fixed,displaylogo:false,modeBarButtons:[['zoom2d','pan2d','zoomIn2d','zoomOut2d','autoScale2d','resetScale2d']],doubleClick:'reset'}).catch(console.error)
  }
  root.onclick=e=>{
    const b=e.target.closest('button')
    if(!b)return
    const {key,choice,csv,png,top}=b.dataset
    if(top!=null)root.scrollTop=0
    if(key){
      prefs[key]=choice!=null?!!+choice:!prefs[key]
      try{localStorage.setItem('wl-klimaat',JSON.stringify(prefs))}catch{}
      render()
    }
    if(png)Plotly.downloadImage(plots.get(+png),{format:'png',filename:labels[png],scale:2})
    if(csv){
      const text=table[csv].map(r=>r.map(v=>typeof v==='string'?'"'+v.replaceAll('"','""')+'"':v).join(',')).join('\r\n')
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([text],{type:'text/csv'}))
      a.download=labels[csv]+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
    }
  }
  const boundary=matchMedia('(max-width: 600px)')
  boundary.addEventListener('change',render)
  let checking=false
  async function refresh(){
    if(checking||document.hidden||!root.isConnected)return
    checking=true
    try{
      const updated=await load()
      if(root.isConnected&&root.cleanup===cleanup&&updated.processed>d.processed){
        cleanup()
        dashboard(root,updated)
      }
    }catch(error){console.warn('Laatste geldige klimaatwaarden blijven zichtbaar',error)}
    finally{checking=false}
  }
  const timer=setInterval(refresh,30*60*1000)
  document.addEventListener('visibilitychange',refresh)
  const cleanup=root.cleanup=()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);boundary.removeEventListener('change',render);observer.disconnect();plots.forEach(el=>Plotly.purge(el))}
  render()
}
