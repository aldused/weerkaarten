'use strict';

function createRoadWeatherChart(root) {
  const styleId = 'road-weather-chart-style';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      .road-chart{min-width:0;border:1px solid #dae3ec;border-radius:14px;padding:clamp(12px,2.5vw,24px);margin:12px 0;background:#fff;color:#163049}
      .road-chart[hidden],.road-chart [hidden]{display:none!important}
      .road-chart h3{margin:0;font-size:1.2rem;line-height:1.3;color:#163049}
      .road-chart p{margin:4px 0 0}.road-chart .rc-muted{color:#53667a;font-size:.85rem}
      .rc-head,.rc-controls,.rc-time-label{display:flex;align-items:center;justify-content:space-between;gap:8px 14px;flex-wrap:wrap}
      .rc-station{max-width:100%;min-height:38px;padding:5px 9px;border:1px solid #c5d1dd;border-radius:8px;background:#fff;color:#163049}
      .rc-min{margin-top:14px}.rc-min output,.rc-values output{display:block;font-weight:700;font-size:clamp(1rem,3vw,1.45rem);color:#146ca7}
      .rc-plot{width:100%;overflow:hidden}.rc-plot svg{display:block;width:100%;height:auto;margin:6px 0}
      .rc-controls{justify-content:flex-start}.rc-controls label{display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-size:.85rem}
      .rc-controls i{width:12px;height:3px;display:inline-block;border-radius:2px;background:var(--rc-color,#146ca7)}
      .rc-time{border-top:1px solid #dae3ec;margin-top:14px;padding-top:10px}
      .rc-time input{width:100%;margin:7px 0;accent-color:#146ca7}.rc-time-label output{font-weight:700;font-size:.85rem}
      .rc-values{display:flex;flex-wrap:wrap;gap:8px 20px;margin-bottom:6px}.rc-values div{min-width:78px}.rc-values span{font-size:.82rem;color:#53667a}
      .rc-status{font-size:.8rem;color:#53667a}.rc-status[data-frost]{color:#974044;font-weight:700}
      .rc-missing{font-size:.85rem;color:#53667a}
    `;
    document.head.append(style);
  }

  root.classList.add('road-chart');
  root.innerHTML = `<div class="rc-head">
    <div><h3>RoadSurf · 48-uursgrafiek</h3><p class="rc-muted" data-run></p></div>
    <select class="rc-station" aria-label="Meetpunt voor 48-uursgrafiek"></select>
  </div>
  <p class="rc-missing" role="status">Verwachting laden…</p>
  <div class="rc-body" hidden>
    <div class="rc-min"><span class="rc-muted">Laagste wegdektemperatuur</span><output data-min></output></div>
    <div class="rc-plot"></div>
    <div class="rc-controls" role="group" aria-label="Lijnen in de verwachting">
      <span class="rc-muted"><i aria-hidden="true"></i> Wegdek</span>
      <label data-control="air" style="--rc-color:#9b5712"><input type="checkbox" checked><i aria-hidden="true"></i><span></span></label>
      <label data-control="dew" style="--rc-color:#0b7667"><input type="checkbox"><i aria-hidden="true"></i><span>Dauwpunt</span></label>
    </div>
    <div class="rc-time">
      <label class="rc-time-label"><span>Verwacht tijdstip</span><output data-time></output>
        <input type="range" min="0" max="47" value="0" aria-label="Verwacht tijdstip binnen 48 uur"></label>
      <div class="rc-values">
        <div><span>Wegdek</span><output data-value="road"></output></div>
        <div data-reading="air"><span>Lucht</span><output data-value="air"></output></div>
        <div data-reading="dew"><span>Dauwpunt</span><output data-value="dew"></output></div>
      </div>
      <p class="rc-status"></p>
    </div>
    <p class="rc-muted">Bruggen en viaducten en een onzekerheidsband vragen aparte gevalideerde reeksen.</p>
  </div>`;
  const find = selector => root.querySelector(selector);
  const station = find('.rc-station');
  const slider = find('input[type="range"]');
  const plot = find('.rc-plot');
  const controls = {air: find('[data-control="air"]'), dew: find('[data-control="dew"]')};
  const ns = 'http://www.w3.org/2000/svg';
  const hour = 3600000;
  const format = new Intl.NumberFormat('nl-NL', {minimumFractionDigits:1, maximumFractionDigits:1});
  const date = new Intl.DateTimeFormat('nl-NL', {timeZone:'Europe/Amsterdam', weekday:'short', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
  const tick = new Intl.DateTimeFormat('nl-NL', {timeZone:'Europe/Amsterdam', weekday:'short', hour:'2-digit'});
  const fmt = v => Number.isFinite(v) ? format.format(v) + ' °C' : '—';
  const colours = {road:'#146ca7', air:'#9b5712', dew:'#0b7667'};
  let data, entries = [], renderedWidth;

  function svg(name, attributes, text) {
    const node = document.createElementNS(ns, name);
    for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function draw() {
    const record = data?.stations.find(row => row.id === station.value);
    const visible = Boolean(record && entries.length);
    find('.rc-body').hidden = !visible;
    find('.rc-missing').hidden = visible;
    station.hidden = !visible;
    if (!visible) {
      find('.rc-missing').textContent = 'Er is momenteel geen actuele 48-uursgrafiek beschikbaar.';
      find('[data-run]').textContent = '';
      return;
    }
    const values = key => entries.map(({index}) => record[key]?.[index]);
    const road = values('road');
    const finite = road.filter(Number.isFinite);
    find('[data-min]').textContent = finite.length ? fmt(Math.min(...finite)) : '—';
    find('[data-run]').textContent = `Berekend ${date.format(new Date(data.run))} · ${finite.length} uurwaarden`;
    const current = Number(slider.value);
    const time = new Date(entries[current].time);
    find('[data-time]').textContent = date.format(time);
    slider.setAttribute('aria-valuetext', date.format(time) + ', wegdek ' + fmt(road[current]));
    const series = {road};
    find('[data-value="road"]').textContent = fmt(road[current]);
    for (const key of ['air','dew']) {
      const line = values(key);
      const available = line.some(Number.isFinite);
      controls[key].hidden = !available;
      if (available && controls[key].querySelector('input').checked) series[key] = line;
      find(`[data-reading="${key}"]`).hidden = !available;
      find(`[data-value="${key}"]`).textContent = fmt(line[current]);
    }
    find('[data-control="air"] span').textContent = record.airLabel || 'Luchttemperatuur';
    find('[data-reading="air"] span').textContent = record.airLabel || 'Lucht';
    const status = find('.rc-status');
    const v = road[current];
    status.toggleAttribute('data-frost', Number.isFinite(v) && v<=0);
    status.textContent = !Number.isFinite(v) ? 'Wegdektemperatuur ontbreekt voor dit uur.' :
      v<0 ? 'Wegdektemperatuur onder 0 °C.' : v===0 ? 'Wegdektemperatuur op 0 °C.' :
      'Wegdektemperatuur boven 0 °C.';
    drawPlot(series,current,record.label);
  }

  function drawPlot(series,current,label) {
    const width = Math.max(280,Math.round(plot.clientWidth||400));
    renderedWidth = width;
    const height = width < 520 ? 242 : 320;
    const top=12, bottom=height-34, left=38, right=width-14;
    const numbers=Object.values(series).flat().filter(Number.isFinite);
    const low=Math.min(-1,...numbers), high=Math.max(1,...numbers);
    const step=high-low>18 ? 5 : high-low>8 ? 2 : 1;
    const min=Math.floor(low/step)*step, max=Math.ceil(high/step)*step;
    const x=i=>left+i*(right-left)/Math.max(1,entries.length-1);
    const y=v=>bottom-(v-min)*(bottom-top)/(max-min);
    const graph=svg('svg',{viewBox:`0 0 ${width} ${height}`,role:'img','aria-label':'48-uurs wegdekverwachting '+label});
    for(let v=min;v<=max;v+=step){
      const frozen=v===0;
      graph.append(svg('line',{x1:left,x2:right,y1:y(v),y2:y(v),stroke:frozen?'#b9575b':'#dae3ec',
        'stroke-dasharray':frozen?'5 4':''}));
      graph.append(svg('text',{x:left-6,y:y(v)+4,'text-anchor':'end',fill:'#53667a','font-size':11},v+'°'));
    }
    const tickEvery=width<520?12:6;
    for(let i=0;i<entries.length;i+=tickEvery){
      graph.append(svg('text',{x:x(i),y:bottom+20,'text-anchor':i===0?'start':'middle',fill:'#53667a','font-size':11},
        tick.format(new Date(entries[i].time)).replace(',', '')));
    }
    graph.append(svg('line',{x1:x(current),x2:x(current),y1:top,y2:bottom,stroke:'#788c9f','stroke-dasharray':'3 4'}));
    for(const [name,line] of Object.entries(series)){
      let active=false,d='';
      line.forEach((value,i)=>{
        if (!Number.isFinite(value)) {active=false;return;}
        d+=`${active?'L':'M'}${x(i).toFixed(2)} ${y(value).toFixed(2)} `;
        active=true;
      });
      graph.append(svg('path',{d,fill:'none',stroke:colours[name],'stroke-width':name==='road'?3:2,
        'stroke-dasharray':name==='road'?'':'5 4','data-series':name}));
      if(Number.isFinite(line[current]))graph.append(svg('circle',{cx:x(current),cy:y(line[current]),
        r:name==='road'?5:3,fill:colours[name],stroke:'#fff','stroke-width':1.5}));
    }
    plot.replaceChildren(graph);
  }

  station.addEventListener('change',draw);
  slider.addEventListener('input',draw);
  for(const control of Object.values(controls))control.addEventListener('change',draw);
  new ResizeObserver(()=>{
    if(plot.clientWidth && Math.max(280,Math.round(plot.clientWidth))!==renderedWidth)draw();
  }).observe(plot);

  return {
    update(source, preferredStation) {
      data = source;
      const now=Date.now();
      const age=now-Date.parse(data?.observed || data?.run);
      const current=age>=-300000 && age<=2*hour && data && Number.isFinite(Date.parse(data.run));
      const active = current ? data.stations.filter(row => row.road.some(Number.isFinite)) : [];
      entries=(active.length ? data.times : []).map((time,index)=>({time:new Date(time).getTime(),index}))
        .filter(row => row.time>=Math.ceil(now/hour)*hour).slice(0,48);
      const chosen=preferredStation || station.value;
      station.replaceChildren(...active.map(row=>new Option(row.label,row.id)));
      if(active.some(row=>row.id===chosen))station.value=chosen;
      slider.max=Math.max(0,entries.length-1);
      slider.value=Math.min(Number(slider.value),Number(slider.max));
      draw();
    },
    select(id){
      if([...station.options].some(option=>option.value===id)){station.value=id;draw();}
    }
  };
}
