'use strict';

function createWegdekForecastTable(root) {
  const select = root.querySelector('#forecast-province');
  const search = root.querySelector('#forecast-search');
  const scroller = root.querySelector('.forecast-scroll');
  const status = root.querySelector('.forecast-status');
  const pageLabel = root.querySelector('.forecast-page');
  const previous = root.querySelector('[data-page="-1"]');
  const next = root.querySelector('[data-page="1"]');
  const periods = [...root.querySelectorAll('[data-period]')];
  const weatherFields = [['Lucht °C', 'air'], ['Dauwpunt °C', 'dew'],
    ['Wind (Bft)', 'wind'], ['Neerslag mm/u', 'rain']];
  const pageSize = 12;
  const hoursPerPeriod = 24;
  const hour = 3600000;
  const number = new Intl.NumberFormat('nl-NL', {minimumFractionDigits:1, maximumFractionDigits:1});
  const day = new Intl.DateTimeFormat('nl-NL', {timeZone:'Europe/Amsterdam', day:'numeric', month:'short'});
  const clockText = new Intl.DateTimeFormat('nl-NL', {timeZone:'Europe/Amsterdam', hour:'2-digit', minute:'2-digit'});
  const clock = new Intl.DateTimeFormat('nl-NL', {timeZone:'Europe/Amsterdam', hour:'2-digit', minute:'2-digit', timeZoneName:'short'});
  const windLimits = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
  let feed, stations = [], page = 0, period = 0;

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function tableHeader(times) {
    const head = element('thead');
    const row = head.insertRow();
    const name = element('th', 'Weg / locatie');
    name.scope = 'col';
    row.append(name);
    for (const time of times) {
      const th = element('th');
      th.scope = 'col';
      th.append(element('div', day.format(time)), clockText.format(time));
      th.title = clock.format(time);
      row.append(th);
    }
    return head;
  }

  function stationRow(body, station, indices, data) {
    const row = body.insertRow();
    const name = element('th', station.label);
    name.scope = 'row';
    row.append(name);
    for (const i of indices) {
      const value = data.v[station.id][i];
      const cell = row.insertCell();
      if (!Number.isFinite(value)) {
        cell.textContent = '—';
        cell.className = 'forecast-missing';
        continue;
      }
      cell.textContent = number.format(value/10) + '°';
      cell.className = value < 0 ? 'forecast-frost' : value < 30 ? 'forecast-cold' :
        value < 100 ? 'forecast-mild' : 'forecast-warm';
      const dew = data.weather?.[station.id]?.dew?.[i];
      if (Number.isFinite(dew) && value <= dew) {
        cell.classList.add('forecast-dew');
        cell.title = 'Wegdek op of onder het verwachte dauwpunt (' + number.format(dew/10) + ' °C)';
        const accessible = element('span', ' · op of onder het dauwpunt');
        accessible.className = 'forecast-sr';
        cell.append(accessible);
      }
    }
  }

  function weatherRows(body, shown, indices, data) {
    const wx = data.weather;
    if (!wx || !shown.some(station => wx[station.id])) return;
    const name = element('th', shown.length === 1 ? 'Weer bij dit meetpunt' : 'Weer bij deze meetpunten');
    name.scope = 'rowgroup';
    const heading = body.insertRow();
    heading.className = 'forecast-weather-title';
    const strip = heading.insertCell();
    strip.colSpan = indices.length;
    heading.prepend(name);
    for (const [label, field] of weatherFields) {
      const row = body.insertRow();
      row.className = 'forecast-weather';
      const th = element('th', label);
      th.scope = 'row';
      row.append(th);
      for (const i of indices) {
        const values = shown.map(station => wx[station.id]?.[field]?.[i]).filter(Number.isFinite);
        const cell = row.insertCell();
        if (!values.length) {
          cell.textContent = '—';
          continue;
        }
        const mean = values.reduce((sum,value) => sum+value, 0)/values.length/10;
        if (field === 'wind') {
          cell.textContent = windLimits.filter(limit => mean >= limit).length;
        } else if (field === 'rain' && mean < 0.05) {
          cell.textContent = '–';
        } else {
          cell.textContent = number.format(mean);
          if (field === 'rain') cell.className = 'forecast-rain';
        }
      }
    }
  }

  function render() {
    const data = feed?.rs;
    const first = Date.parse(data?.t0);
    const age = Date.now() - Date.parse(data?.observed || data?.run);
    const ready = stations.length > 0 && Number.isFinite(first) && age >= -300000 && age <= 2*hour;
    const query = search.value.trim().toLocaleLowerCase('nl');
    const selected = ready ? stations.filter(station =>
      (!select.value || station.province === select.value) &&
      (!query || station.searchText.includes(query))) : [];
    const pages = Math.max(1, Math.ceil(selected.length/pageSize));
    page = Math.min(page, pages-1);
    const from = page*pageSize;
    pageLabel.textContent = selected.length ? `${from+1}–${Math.min(from+pageSize, selected.length)} van ${selected.length}` : '';
    previous.disabled = page === 0;
    next.disabled = page+1 >= pages;
    for (const button of periods) {
      button.disabled = !ready;
      button.setAttribute('aria-pressed', Number(button.dataset.period) === period);
    }
    select.disabled = search.disabled = !ready;
    scroller.hidden = !selected.length;
    if (!selected.length) {
      scroller.replaceChildren();
      status.textContent = ready ? 'Geen meetpunten gevonden. Pas je zoekopdracht of provincie aan.' :
        'Er is momenteel geen actuele wegdekverwachting beschikbaar.';
      return;
    }
    const start = Math.ceil(Date.now()/hour)*hour + period*hoursPerPeriod*hour;
    const times = Array.from({length:hoursPerPeriod}, (_, i) => start+i*hour);
    const indices = times.map(time => (time-first)/hour);
    const complete = selected.filter(station => indices.every(i => Number.isFinite(data.v[station.id][i]))).length;
    status.textContent = `${selected.length} meetpunten · ${complete} met alle 24 uurwaarden in dit tijdvak`;
    const table = element('table');
    table.setAttribute('aria-label', 'Uurlijkse RoadSurf-wegdektemperaturen');
    table.append(tableHeader(times));
    const body = table.createTBody();
    const shown = selected.slice(from, from+pageSize);
    for (const station of shown) stationRow(body, station, indices, data);
    weatherRows(table.createTBody(), shown, indices, data);
    scroller.replaceChildren(table);
  }

  select.addEventListener('change', () => { page = 0; render(); });
  search.addEventListener('input', () => { page = 0; render(); });
  for (const button of [previous, next]) button.addEventListener('click', () => {
    page += Number(button.dataset.page);
    render();
  });
  for (const button of periods) button.addEventListener('click', () => {
    period = Number(button.dataset.period);
    render();
    scroller.scrollLeft = 0;
  });

  return {
    update(snapshot) {
      feed = snapshot;
      stations = [];
      for (const [id, values] of Object.entries(feed?.rs?.v || {})) {
        if (!feed.st?.[id] || !Array.isArray(values)) continue;
        const [,,road, place, province] = feed.st[id];
        const label = [id, road, place || province].filter(Boolean).join(' · ');
        stations.push({id, label, province, searchText:[label, province].join(' ').toLocaleLowerCase('nl')});
      }
      stations.sort((a,b) => (a.province || '').localeCompare(b.province || '', 'nl') ||
        a.label.localeCompare(b.label, 'nl'));
      const chosen = select.value;
      const provinces = [...new Set(stations.map(station => station.province).filter(Boolean))];
      select.replaceChildren(new Option('Heel Nederland', ''), ...provinces.map(name => new Option(name, name)));
      select.value = provinces.includes(chosen) ? chosen : '';
      render();
    }
  };
}
