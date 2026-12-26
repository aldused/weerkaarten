/* Weerkaart voor socials · kern (geen DOM).
 *
 * Leidt per plaats en dagdeel symbool, temperatuur en wind af uit dezelfde bestanden en met dezelfde
 * regels als de kaarten Vandaag / Vannacht / Morgen van Speciale MOS/MIX (speciale-mosmix.js):
 *   temperatuur dag   wgt_tx_dagen.json   → txmax van de 5 km-cel van het station (TX-MOS)
 *   temperatuur nacht wgt_nachten.json    → tn van de nacht die op die dag om 18:00 begint (TN-nacht-MOS)
 *   wind              wgt_wind.json       → Wind-MOS per dagdeel, hoogste windkracht binnen het tijdvak
 *   symbool           mosmix_nl.json      → weerCode() van het Weerbeeld (bewolking, neerslag, buien, mist, onweer, sneeuw)
 * Er wordt niets aangevuld: wat de bron niet levert, komt terug als null met een melding.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SocialKern = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const TZ = 'Europe/Amsterdam';
  const fin = v => typeof v === 'number' && Number.isFinite(v);

  // Zes vaste plaatsen. `dwd` = naam in mosmix_nl.json (coördinaat + symbool, zoals de bestaande kaart),
  // `knmi` = naam in wgt_wind.json. lon/lat = de coördinaat uit mosmix_nl.json `stations` (kaartpositie en 5 km-cel). `off` = standaardverschuiving van het weerblok in blokeenheden.
  const LOCATIES = [
    { id: 'groningen', naam: 'Groningen', dwd: 'Eelde', knmi: 'Eelde', lon: 6.586, lat: 53.123, off: [0, 0] },
    { id: 'denhelder', naam: 'Den Helder', dwd: 'Den Helder', knmi: 'Den Helder', lon: 4.789, lat: 52.928, off: [0, 0] },
    { id: 'twente', naam: 'Twente', dwd: 'Enschede', knmi: 'Twenthe', lon: 6.889, lat: 52.275, off: [-0.08, 0] },
    { id: 'debilt', naam: 'De Bilt', dwd: 'De Bilt', knmi: 'De Bilt', lon: 5.178, lat: 52.101, off: [0, 0] },
    { id: 'vlissingen', naam: 'Vlissingen', dwd: 'Vlissingen', knmi: 'Vlissingen', lon: 3.596, lat: 51.442, off: [0.1, 0] },
    { id: 'maastricht', naam: 'Maastricht', dwd: 'Maastricht', knmi: 'Maastricht', lon: 5.77, lat: 50.911, off: [0, -0.3] },
  ];
  const FRAMES = ['vandaag', 'vannacht', 'morgen'];
  const REEKSEN = { 1: ['vandaag'], 2: ['vandaag', 'vannacht'], 3: ['vandaag', 'vannacht', 'morgen'] };
  const FORMATEN = {
    '4x5': { id: '4x5', w: 1080, h: 1350, naam: '4:5', doel: 'Facebook-feed' },
    '1x1': { id: '1x1', w: 1080, h: 1080, naam: '1:1', doel: 'Facebook en X' },
    '16x9': { id: '16x9', w: 1600, h: 900, naam: '16:9', doel: 'X liggend' },
  };
  const SYMBOLEN = [
    ['zonnig', 'Zonnig / helder'], ['licht-bewolkt', 'Licht bewolkt'], ['half-bewolkt', 'Half bewolkt'], ['bewolkt', 'Bewolkt'],
    ['mist', 'Mist'], ['lichte-regen', 'Lichte regen'], ['regen', 'Regen'], ['zware-regen', 'Veel regen'], ['buien', 'Buien'],
    ['onweer', 'Onweer'], ['natte-sneeuw', 'Natte sneeuw'], ['winterse-buien', 'Winterse buien'], ['sneeuw', 'Sneeuw'], ['sneeuwbuien', 'Sneeuwbuien'],
  ];
  const RICHTINGEN = ['N', 'NNO', 'NO', 'ONO', 'O', 'OZO', 'ZO', 'ZZO', 'Z', 'ZZW', 'ZW', 'WZW', 'W', 'WNW', 'NW', 'NNW'];
  const RICHTINGEN8 = ['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'];

  // ── Tijd ───────────────────────────────────────────────────────────────────
  function delen(ms) {
    const p = {};
    for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = x.value;
    return p;
  }
  function localDay(ms) { const p = delen(ms); return p.year + '-' + p.month + '-' + p.day; }
  function localUur(ms) { return Number(delen(ms).hour); }
  const plusDag = (d, n = 1) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const fmtDag = (d, o) => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, ...o }).format(typeof d === 'string' ? new Date(d + 'T12:00:00Z') : new Date(d));
  const weekdag = d => fmtDag(d, { weekday: 'long' });
  const fmtTijd = ms => { const p = delen(ms); return p.day + '-' + p.month + ' ' + p.hour + ':' + p.minute; };
  /** 'JJJJ-MM-DDTUU:MM' zonder zone = Nederlandse wandkloktijd (zoals mosmix_nl.json `bijgewerkt`). */
  function parseTijd(s) {
    if (typeof s !== 'string' || !s) return NaN;
    if (/[zZ]$|[+-]\d\d:?\d\d$/.test(s)) return Date.parse(s);
    const gok = Date.parse(s + 'Z'); if (!Number.isFinite(gok)) return NaN;
    for (const uur of [1, 2]) { const ms = gok - uur * 36e5, p = delen(ms); if ((p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute) === s.slice(0, 16)) return ms; }
    return gok - 36e5;
  }

  // ── Wind ───────────────────────────────────────────────────────────────────
  const kompas8 = d => fin(d) ? RICHTINGEN8[Math.round((((d % 360) + 360) % 360) / 45) % 8] : null;
  const gradenVan = naam => { const i = RICHTINGEN.indexOf(naam); return i < 0 ? null : i * 22.5; };
  /** Hoek (graden, met de klok mee vanaf noord) waarheen de pijl wijst: wind uit ZW (225°) → pijl naar NO (45°). */
  const pijlHoek = dd => fin(dd) ? (((dd + 180) % 360) + 360) % 360 : null;
  function windTekst(w) {
    if (!w || !fin(w.bft)) return null;
    if (w.bft === 0) return 'Windstil';
    return (w.richting ? w.richting + ' ' : '') + w.bft + ' Bft';
  }

  // ── Rooster (identiek aan celVoor in speciale-mosmix.js) ───────────────────
  function celIndex(R) { const m = new Map(); for (let c = 0; c < R.iy.length; c++) m.set(R.iy[c] * 1000 + R.ix[c], c); return m; }
  function celVoor(R, index, lat, lon) {
    const iy = Math.floor((lat - R.lat0) / R.dlat), ix = Math.floor((lon - R.lon0) / R.dlon);
    let best = null, bd = Infinity;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const c = index.get((iy + dy) * 1000 + ix + dx);
      if (c == null) continue;
      const d = dy * dy + dx * dx; if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function int16(b64) {
    const s = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return new Int16Array(u.buffer);
  }
  const v16 = v => Number.isFinite(v) && v !== -32768 ? v / 10 : NaN;
  const heleGraad = v => { if (!fin(v)) return null; const r = Math.round(v); return r === 0 ? 0 : r; };

  // ── Symbool (weerCode 1:1 uit speciale-mosmix.js; `rrVeld` = 'RR' voor de dag, 'RR_N' voor de nacht) ──
  function weerCode(dwdDag, naam, rrVeld) {
    if (!dwdDag) return null;
    const g = k => dwdDag[k] ? dwdDag[k][naam] : undefined;
    const neff = g('Neff'), rr = g(rrVeld || 'RR'), buien = g('wwCh'), mist = g('wwM'), onweer = g('wwT'), sneeuw = g('Sad'), motregen = g('wwZ');
    if (!fin(neff) && !fin(rr)) return null;
    let cloud = !fin(neff) ? 2 : neff <= 12 ? 0 : neff <= 40 ? 1 : neff <= 75 ? 2 : 3;
    let rain = !fin(rr) ? 0 : rr < 0.3 ? 0 : rr < 2 ? 1 : rr < 6 ? 2 : rr < 15 ? 3 : 4;
    const snow = fin(sneeuw) && sneeuw >= 0.5 ? (sneeuw >= 3 ? 3 : 2) : 0;
    if (rain === 0 && fin(motregen) && motregen >= 60 && fin(rr) && rr >= 0.1) rain = 1;
    const thunder = fin(onweer) && onweer >= 30, mistig = !rain && !snow && fin(mist) && mist >= 50;
    if ((rain || snow) && cloud < 2) cloud = 2;
    const bui = (rain || snow) && fin(buien) && buien >= 60 && fin(neff) && neff < 85;
    if (bui) cloud = 2;
    return { sky: cloud < 3, cloud, rain, snow, thunder, mist: mistig, bui: !!bui };
  }
  /** Symboolcode → symboolnaam van de editor. Zon/maan zichtbaar (sky) bij neerslag = buiensymbool, zoals het bestaande pictogram. */
  function symboolUit(c) {
    if (!c) return null;
    if (c.thunder) return 'onweer';
    if (c.rain && c.snow) return c.sky ? 'winterse-buien' : 'natte-sneeuw';
    if (c.snow) return c.sky ? 'sneeuwbuien' : 'sneeuw';
    if (c.rain) return c.sky ? 'buien' : c.rain === 1 ? 'lichte-regen' : c.rain >= 4 ? 'zware-regen' : 'regen';
    if (c.mist) return 'mist';
    return ['zonnig', 'licht-bewolkt', 'half-bewolkt', 'bewolkt'][c.cloud];
  }

  // ── Basis: de MOS/MIX-waarden van één uitgifte voor de drie beelden ────────
  const TIJDVAK = { vandaag: ['ochtend', 'middag'], vannacht: ['avond', 'nacht'], morgen: ['ochtend', 'middag'] };
  function windVoor(wind, id, frame, dag) {
    if (!wind || !id) return null;
    const volgend = plusDag(dag);
    const kandidaten = wind.perioden.filter(p => {
      if (!p.waarden || !p.waarden[id] || !fin(p.waarden[id].bft)) return false;
      const d = localDay(Date.parse(p.start));
      if (frame === 'vannacht') return (p.dagdeel === 'avond' && d === dag) || (p.dagdeel === 'nacht' && d === volgend);
      return d === dag && TIJDVAK[frame].includes(p.dagdeel);
    });
    if (!kandidaten.length) return null;
    // Zelfde keuze als 'Hoogste van de dag' op de windkaart: hoogste windkracht, bij gelijke stand het vroegste dagdeel.
    const keuze = kandidaten.reduce((a, b) => b.waarden[id].bft > a.waarden[id].bft ? b : a);
    const w = keuze.waarden[id];
    return { bft: w.bft, graden: fin(w.richting) ? w.richting : null, richting: w.bft === 0 ? null : kompas8(w.richting), dagdeel: keuze.dagdeel, dagdelen: kandidaten.map(p => p.dagdeel) };
  }

  function uitgifteVan(b) {
    const t = {
      tx: b.tx ? Date.parse(b.tx.gemaakt_utc) : NaN, nacht: b.nacht ? Date.parse(b.nacht.gemaakt_utc) : NaN,
      wind: b.wind ? Date.parse(b.wind.run) : NaN, dwd: b.dwd ? parseTijd(b.dwd.bijgewerkt) : NaN, dwdRun: b.dwd ? Date.parse(b.dwd.run) : NaN,
    };
    const mos = [t.tx, t.nacht].filter(Number.isFinite);
    const ms = mos.length ? Math.max(...mos) : NaN;
    return {
      key: [b.tx && b.tx.gemaakt_utc, b.nacht && b.nacht.gemaakt_utc, b.wind && b.wind.run, b.dwd && b.dwd.bijgewerkt].map(x => x || '-').join('|'),
      ms: Number.isFinite(ms) ? ms : null, label: Number.isFinite(ms) ? fmtTijd(ms) : 'onbekend', tijden: t,
    };
  }
  // Maximale leeftijd per bron (uren). TX/TN-MOS draaien elk uur, Wind-MOS en DWD MOSMIX per modelrun.
  const MAX_UUR = { tx: 4, nacht: 4, wind: 14, dwdRun: 14 };
  const BRONNAAM = { tx: 'TX-MOS (maximum)', nacht: 'TN-nacht-MOS (minimum)', wind: 'Wind-MOS', dwd: 'DWD MOSMIX (symbolen)', dwdRun: 'DWD MOSMIX (symbolen)' };

  /**
   * @param bronnen {tx, nacht, wind, dwd} (ontbrekend bestand = null) + optioneel fouten {tx:'…'}
   * @param nuMs    huidige tijd
   */
  function bouwBasis(bronnen, nuMs) {
    const b = bronnen, vandaag = localDay(nuMs), morgen = plusDag(vandaag);
    const meldingen = [];
    for (const k of ['tx', 'nacht', 'wind', 'dwd']) if (!b[k]) meldingen.push({ soort: 'fout', tekst: BRONNAAM[k] + ' kon niet worden geladen' + (b.fouten && b.fouten[k] ? ' (' + b.fouten[k] + ')' : '') + '.' });
    const uitgifte = uitgifteVan(b);
    for (const k of Object.keys(MAX_UUR)) {
      const t = uitgifte.tijden[k]; if (!Number.isFinite(t)) continue;
      const uur = (nuMs - t) / 36e5;
      if (uur > MAX_UUR[k]) meldingen.push({ soort: 'verouderd', tekst: BRONNAAM[k] + ' is verouderd: laatste uitgifte ' + fmtTijd(t) + ' (' + Math.round(uur) + ' uur oud).' });
    }
    const rooster = (b.tx && b.tx.rooster) || (b.nacht && b.nacht.rooster) || null;
    const index = rooster ? celIndex(rooster) : null;
    const windId = {};
    if (b.wind) for (const [id, s] of Object.entries(b.wind.stations)) windId[s.naam] = id;
    const txDag = d => b.tx ? b.tx.dagen.find(x => x.label === d) || null : null;
    const nachtNa = d => b.nacht ? b.nacht.nachten.find(x => x.label === d) || null : null;
    const dagVan = { vandaag, vannacht: vandaag, morgen };
    const decoded = new Map();
    const arr = s => { if (!decoded.has(s)) decoded.set(s, int16(s)); return decoded.get(s); };

    const frames = {};
    for (const frame of FRAMES) {
      const dag = dagVan[frame], nacht = frame === 'vannacht';
      const waarden = {};
      const tx = nacht ? null : txDag(dag), nn = nacht ? nachtNa(dag) : null, dwdDag = b.dwd && b.dwd.data ? b.dwd.data[dag] || null : null;
      for (const L of LOCATIES) {
        const w = { sym: null, temp: null, bft: null, richting: null, graden: null, dagdeel: null, ontbreekt: [] };
        const coord = (b.dwd && b.dwd.stations && b.dwd.stations[L.dwd]) || [L.lon, L.lat];
        const cel = coord && rooster ? celVoor(rooster, index, coord[1], coord[0]) : null;
        const bronArr = nacht ? (nn && nn.tn) : (tx && tx.txmax);
        if (bronArr && cel != null) w.temp = heleGraad(v16(arr(bronArr)[cel]));
        if (w.temp == null) w.ontbreekt.push('temp');
        // weerCode() neemt bij ontbrekende bewolking 'half bewolkt' en bij ontbrekende neerslag 'droog' aan.
        // Hier niet: zonder bewolking of neerslagsom in de bron blijft het symbool leeg.
        const rrVeld = nacht ? 'RR_N' : 'RR', heeft = k => dwdDag && dwdDag[k] && fin(dwdDag[k][L.dwd]);
        w.sym = heeft('Neff') && heeft(rrVeld) ? symboolUit(weerCode(dwdDag, L.dwd, rrVeld)) : null;
        if (w.sym == null) w.ontbreekt.push('sym');
        const wind = windVoor(b.wind, windId[L.knmi], frame, dag);
        if (wind) { w.bft = wind.bft; w.richting = wind.richting; w.graden = wind.graden; w.dagdeel = wind.dagdeel; if (wind.bft > 0 && !wind.richting) w.ontbreekt.push('richting'); }
        else w.ontbreekt.push('wind');
        waarden[L.id] = w;
      }
      frames[frame] = {
        frame, dag, nacht,
        titel: frame === 'vandaag' ? 'Vandaag' : frame === 'vannacht' ? 'Vannacht' : 'Morgen',
        ondertitel: nacht ? weekdag(dag) + ' op ' + weekdag(plusDag(dag)) : weekdag(dag),
        datum: nacht ? fmtDag(dag, { day: 'numeric', month: plusDag(dag).slice(5, 7) === dag.slice(5, 7) ? undefined : 'long' }) + '–' + fmtDag(plusDag(dag), { day: 'numeric', month: 'long', year: 'numeric' })
          : fmtDag(dag, { day: 'numeric', month: 'long', year: 'numeric' }),
        onvolledig: !nacht && tx ? !!tx.onvolledig : false,
        waarden,
      };
      if (frames[frame].onvolledig) meldingen.push({ soort: 'ontbreekt', tekst: frames[frame].titel + ': TX-MOS meldt een onvolledige dag.' });
    }
    return { datum: vandaag, gemaakt: nuMs, uitgifte, frames, meldingen, nachtelijk: localUur(nuMs) < 6 };
  }

  const VELDEN = ['sym', 'temp', 'richting', 'bft'];
  const VELDNAAM = { sym: 'symbool', temp: 'temperatuur', richting: 'windrichting', bft: 'windkracht', wind: 'wind' };
  /** Waarden zoals ze op de kaart komen: MOS/MIX met de handmatige wijzigingen eroverheen. */
  function effectief(basis, overrides, frame, loc) {
    const m = basis.frames[frame].waarden[loc], o = (overrides && overrides[frame] && overrides[frame][loc]) || {};
    const uit = { sym: m.sym, temp: m.temp, bft: m.bft, richting: m.richting, graden: m.graden, aangepast: {}, ontbreekt: [] };
    for (const v of VELDEN) if (Object.prototype.hasOwnProperty.call(o, v)) { uit[v] = o[v]; uit.aangepast[v] = true; }
    // Handmatige richting: pijl volgt de gekozen kompasrichting; anders de exacte graden uit de Wind-MOS.
    if (uit.aangepast.richting) uit.graden = gradenVan(uit.richting);
    if (uit.bft === 0) { uit.richting = null; uit.graden = null; }
    if (uit.sym == null) uit.ontbreekt.push('sym');
    if (uit.temp == null) uit.ontbreekt.push('temp');
    if (uit.bft == null) uit.ontbreekt.push('bft');
    else if (uit.bft > 0 && !uit.richting) uit.ontbreekt.push('richting');
    return uit;
  }
  /** Alle ontbrekende waarden van de gekozen reeks, na handmatige aanvulling. */
  function ontbrekend(basis, overrides, frames) {
    const uit = [];
    for (const f of frames) for (const L of LOCATIES) for (const v of effectief(basis, overrides, f, L.id).ontbreekt) uit.push({ frame: f, loc: L.id, veld: v, tekst: basis.frames[f].titel + ' · ' + L.naam + ': ' + VELDNAAM[v] });
    return uit;
  }
  /** Verschillen tussen de MOS/MIX-basis van het concept en een nieuwere uitgifte. */
  function verschillen(oud, nieuw) {
    const uit = [];
    for (const f of FRAMES) {
      if (oud.frames[f].dag !== nieuw.frames[f].dag) { uit.push({ frame: f, tekst: oud.frames[f].titel + ': andere datum (' + oud.frames[f].dag + ' → ' + nieuw.frames[f].dag + ')' }); continue; }
      for (const L of LOCATIES) {
        const a = oud.frames[f].waarden[L.id], b = nieuw.frames[f].waarden[L.id];
        for (const v of VELDEN) if (a[v] !== b[v]) uit.push({ frame: f, loc: L.id, veld: v, van: a[v], naar: b[v], tekst: oud.frames[f].titel + ' · ' + L.naam + ' · ' + VELDNAAM[v] + ': ' + toon(v, a[v]) + ' → ' + toon(v, b[v]) });
      }
    }
    return uit;
  }
  function toon(veld, v) {
    if (v == null) return '–';
    if (veld === 'temp') return v + ' °C';
    if (veld === 'bft') return v + ' Bft';
    if (veld === 'sym') { const s = SYMBOLEN.find(x => x[0] === v); return s ? s[1].toLowerCase() : v; }
    return String(v);
  }

  function bestandsnaam(frames, datum, formaat, ext, enkel) {
    const f = FORMATEN[formaat];
    return 'weerlab-' + (enkel || frames.join('-')) + '-' + datum + '-' + f.w + 'x' + f.h + '.' + ext;
  }

  return {
    TZ, LOCATIES, FRAMES, REEKSEN, FORMATEN, SYMBOLEN, RICHTINGEN, RICHTINGEN8, VELDEN, VELDNAAM,
    localDay, localUur, plusDag, fmtDag, fmtTijd, parseTijd, kompas8, gradenVan, pijlHoek, windTekst,
    weerCode, symboolUit, bouwBasis, effectief, ontbrekend, verschillen, toon, bestandsnaam, heleGraad,
  };
});
