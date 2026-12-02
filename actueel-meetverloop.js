/*
 * Meetverloop op actueel.html: stationskaartjes, heatmap, meteogram,
 * vergelijkingsgrafieken en windspoor uit de KNMI 10-minutenmetingen, plus de
 * tijdschuif van de kaart erboven.
 *
 * Leest dezelfde bronnen als de pagina: de stations uit het event
 * "weerlab-waarnemingen" (actueel.json) en het 7-daagse archief
 * actueel_historie.json. Tekent alles zelf als SVG, zonder grafiekbibliotheek.
 * Stijlen: waarnemingen.css, blok "Meetverloop".
 */
(() => {
  "use strict";

  const STEP = 600000, HOUR = 3600000, DAY = 86400000;
  const HOOFD = ["Schiphol", "De Bilt", "Eelde", "Vlissingen", "Maastricht"];
  const KLEUREN = ["#1d4ed8", "#e8590c", "#0d9488", "#d97706", "#c026d3", "#16a34a", "#7c3aed", "#475569"];
  const PERIODEN = [[1, "1 uur"], [3, "3 uur"], [6, "6 uur"], [12, "12 uur"], [24, "24 uur"], [48, "48 uur"], [72, "72 uur"], [168, "7 dagen"]];
  const DAGEN = ["zo", "ma", "di", "wo", "do", "vr", "za"];
  const MND = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  const KOMPAS = ["N", "NNO", "NO", "ONO", "O", "OZO", "ZO", "ZZO", "Z", "ZZW", "ZW", "WZW", "W", "WNW", "NW", "NNW"];
  const BFT = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];

  const S = {
    stations: {}, rows: {}, newest: 0, oudste: 0, archief: {},
    periode: 48, tz: "Europe/Amsterdam", kaartT: null, frames: [],
    sel: [...HOOFD], uit: new Set(), meteo: "De Bilt",
    heatVeld: "ta", heatOrde: "warm", heatSet: "sel"
  };

  const $ = id => document.getElementById("mv-" + id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
  const num = v => typeof v === "number" && Number.isFinite(v) ? v : null;
  const p2 = n => String(n).padStart(2, "0");
  const fmt = (v, d = 1) => v == null ? "—" : v.toLocaleString("nl-NL", {minimumFractionDigits: d, maximumFractionDigits: d});
  const teken = (v, d = 1) => v == null ? "—" : (v > 0 ? "+" : "") + fmt(v, d);

  /* ---------- tijd ---------- */
  const dtf = {}, offCache = new Map();
  function tzOff(t) {
    if (S.tz === "UTC") return 0;
    const sleutel = Math.floor(t / HOUR);
    let off = offCache.get(sleutel);
    if (off === undefined) {
      const f = dtf[S.tz] ??= new Intl.DateTimeFormat("en-GB", {timeZone: S.tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"});
      const o = {};
      for (const p of f.formatToParts(t)) o[p.type] = p.value;
      off = Date.UTC(+o.year, o.month - 1, +o.day, +o.hour, +o.minute) - Math.floor(t / 60000) * 60000;
      offCache.set(sleutel, off);
    }
    return off;
  }
  function loc(t) {
    const d = new Date(t + tzOff(t));
    return {h: d.getUTCHours(), m: d.getUTCMinutes(), dag: DAGEN[d.getUTCDay()], d: d.getUTCDate(), mnd: MND[d.getUTCMonth()]};
  }
  const zoneNaam = () => S.tz === "UTC" ? "UTC" : "NL-tijd";
  const kort = t => { const l = loc(t); return p2(l.h) + ":" + p2(l.m); };
  const lang = t => { const l = loc(t); return `${l.dag} ${l.d} ${l.mnd} ${p2(l.h)}:${p2(l.m)}`; };
  const middernacht = t => { const off = tzOff(t); return Math.floor((t + off) / DAY) * DAY - off; };

  function xTicks(start, end, maxN) {
    const span = (end - start) / HOUR;
    const stap = [1 / 6, 0.5, 1, 2, 3, 6, 12, 24].find(s => span / s <= maxN) || 24;
    const uit = [];
    if (stap < 1) {
      const ms = stap * HOUR;
      for (let t = Math.ceil(start / ms) * ms; t <= end; t += ms) {
        const l = loc(t), mid = l.h === 0 && l.m === 0;
        uit.push({t, label: mid ? `${l.dag} ${l.d}` : kort(t), dag: mid});
      }
      return uit;
    }
    for (let t = Math.ceil(start / HOUR) * HOUR; t <= end; t += HOUR) {
      const l = loc(t);
      if (l.h % stap === 0) uit.push({t, label: l.h === 0 ? `${l.dag} ${l.d}` : p2(l.h) + ":00", dag: l.h === 0});
    }
    return uit;
  }
  function nachten(start, end) {
    const uit = [];
    for (let t = middernacht(start) + DAY; t <= end; t += DAY) uit.push(middernacht(t + HOUR));
    return uit.filter(t => t > start && t < end);
  }

  /* ---------- meetwaarden ---------- */
  function chill(ta, kmh) {
    if (ta == null) return null;
    if (kmh == null || ta > 10 || kmh < 4.8) return ta;
    const f = kmh ** 0.16;
    return 13.12 + 0.6215 * ta - 11.37 * f + 0.3965 * ta * f;
  }
  const V = {
    ta: r => num(r.ta),
    td: r => num(r.td),
    rh: r => num(r.rh),
    dd: r => num(r.dd) != null && r.dd >= 0 && r.dd <= 360 ? r.dd : null,
    ff: r => num(r.ff) != null && r.ff >= 0 ? r.ff * 3.6 : null,
    fx: r => num(r.fx) != null && r.fx >= 0 ? r.fx * 3.6 : null,
    gevoel: r => chill(num(r.ta), V.ff(r)),
    druk: r => num(r.qnh) ?? num(r.p0),
    vv: r => num(r.vv) != null && r.vv >= 0 ? r.vv / 1000 : null,
    n: r => num(r.n) != null && r.n >= 0 && r.n <= 8 ? r.n : null,
    rr10: r => num(r.rg) != null && r.rg >= 0 ? r.rg / 6 : null,
    ww: r => num(r.ww)
  };
  const val = (naam, key, t) => { const r = S.rows[naam]?.get(t); return r ? V[key](r) : null; };
  // Gevraagde periode, ingekort tot wat het archief dekt: geen lege grafiekhelften.
  function venster() {
    const end = S.newest, oud = Math.ceil(S.oudste / STEP) * STEP;
    const start = Math.max(end - S.periode * HOUR, Math.min(oud, end - HOUR));
    return {start, end, uren: (end - start) / HOUR};
  }
  function som(naam, t, uren) {
    const n = uren * 6;
    let s = 0, c = 0;
    for (let i = 0; i < n; i++) { const v = val(naam, "rr10", t - i * STEP); if (v != null) { s += v; c++; } }
    return c >= n * 0.8 ? s : null;
  }
  function uiterste(naam, key, van, tot, minDekking = 0.5) {
    let lo = Infinity, hi = -Infinity, c = 0;
    for (let t = Math.ceil(van / STEP) * STEP; t <= tot; t += STEP) {
      const v = val(naam, key, t);
      if (v != null) { c++; if (v < lo) lo = v; if (v > hi) hi = v; }
    }
    const verwacht = Math.max(1, Math.floor((tot - van) / STEP));
    return c && c >= verwacht * minDekking ? {lo, hi} : null;
  }
  function reeks(naam, key, start, end, stap = 1) {
    const p = [];
    for (let t = start; t <= end; t += STEP * stap) p.push([t, val(naam, key, t)]);
    return p;
  }
  const laatsteT = naam => { const m = S.rows[naam]; let l = null; if (m) for (const t of m.keys()) l = t; return l; };
  const windNaam = dd => dd == null ? "—" : KOMPAS[Math.round(dd / 22.5) % 16];
  const bft = kmh => { if (kmh == null) return null; const i = BFT.findIndex(g => kmh / 3.6 < g); return i < 0 ? 12 : i; };
  function wwSoort(ww) {
    if (ww == null) return null;
    if (ww >= 90) return "onweer";
    if ([47, 48, 54, 55, 56, 64, 65, 66].includes(ww)) return "ijzel";
    if ((ww >= 70 && ww <= 78) || (ww >= 85 && ww <= 87) || ww === 45 || ww === 46) return "sneeuw";
    if ((ww >= 60 && ww <= 63) || (ww >= 67 && ww <= 68) || (ww >= 80 && ww <= 84) || (ww >= 40 && ww <= 44)) return "regen";
    if (ww >= 50 && ww <= 58) return "motregen";
    if (ww >= 30 && ww <= 35) return "mist";
    if (ww === 10) return "nevel";
    return null;
  }
  const SYM = {onweer: ["⚡", "#d97706", 7], ijzel: ["◆", "#c026d3", 6], sneeuw: ["✱", "#0891b2", 5], regen: ["●", "#1d4ed8", 4], motregen: ["❜", "#1d4ed8", 3], mist: ["≡", "#64748b", 2], nevel: ["═", "#94a3b8", 1]};

  /* ---------- kleuren ---------- */
  function ramp(stops) {
    const rgb = stops.map(([, h]) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    return v => {
      const x = Math.max(stops[0][0], Math.min(stops.at(-1)[0], v));
      let i = stops.length - 2;
      for (let k = 0; k < stops.length - 1; k++) if (x <= stops[k + 1][0]) { i = k; break; }
      const f = (x - stops[i][0]) / (stops[i + 1][0] - stops[i][0]);
      return `rgb(${rgb[i].map((a, k) => Math.round(a + f * (rgb[i + 1][k] - a)))})`;
    };
  }
  // Zelfde temperatuurklassen als de kaart (waarnemingen-kaartkleuren.js).
  const kTemp = typeof temperatuurKlasse === "function"
    ? v => {
        const [r, g, b] = temperatuurKlasse(v).rgb;
        return [`rgb(${r},${g},${b})`, (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55 ? "white" : "#222"];
      }
    : v => interpKleur(v, WAARNEMINGEN_KAARTSCHALEN.temperatuur.schaal, WAARNEMINGEN_KAARTSCHALEN.temperatuur.kleuren);
  const kSpoor = ramp([[0, "#dbeafe"], [20, "#60a5fa"], [40, "#1e3a8a"], [75, "#7c2d92"]]);
  const kleurVan = naam => KLEUREN[S.sel.indexOf(naam) % KLEUREN.length] || KLEUREN.at(-1);
  const verloop = (fn, a, b) => { const st = []; for (let i = 0; i <= 12; i++) st.push(fn(a + (b - a) * i / 12)); return `<span class="mv-verloop" style="background:linear-gradient(90deg,${st})"></span>`; };

  /* ---------- data ---------- */
  function voegSamen() {
    S.rows = {};
    S.newest = 0;
    S.oudste = Infinity;
    for (const [naam, st] of Object.entries(S.stations)) {
      const m = new Map();
      for (const [stamp, row] of Object.entries(S.archief[st.wigos] || {})) {
        const t = Date.parse(stamp);
        if (Number.isFinite(t) && t % STEP === 0) m.set(t, row);
      }
      let last = null;
      for (const row of st.historie || []) {
        const t = Date.parse(row.t);
        if (!Number.isFinite(t) || t % STEP !== 0) continue;
        const schoon = {};
        for (const [k, v] of Object.entries(row)) if (k !== "t" && v != null) schoon[k] = v;
        m.set(t, {...m.get(t), ...schoon});
        last = t;
      }
      if (last != null) {
        // de dagreeks kent alleen temperatuur en wind; de overige velden van de laatste meting staan op het station
        const extra = {};
        for (const k of ["n", "rh", "vv", "h", "ww", "p0", "qnh", "rg"]) if (st[k] != null && m.get(last)[k] == null) extra[k] = st[k];
        m.set(last, {...m.get(last), ...extra});
      }
      const gesorteerd = new Map([...m].sort((a, b) => a[0] - b[0]));
      S.rows[naam] = gesorteerd;
      if (gesorteerd.size) {
        S.oudste = Math.min(S.oudste, gesorteerd.keys().next().value);
        S.newest = Math.max(S.newest, laatsteT(naam));
      }
    }
    S.sel = S.sel.filter(n => S.rows[n]);
    if (!S.sel.length) S.sel = Object.keys(S.rows).slice(0, 1);
    if (!S.rows[S.meteo]) S.meteo = S.sel[0];
  }

  let laatsteArchief = -Infinity, bezig = false;
  async function update(data) {
    S.stations = data || {};
    voegSamen();
    tekenAlles();
    if (bezig || Date.now() - laatsteArchief < STEP) return;
    bezig = true;
    laatsteArchief = Date.now();
    try {
      const url = new URL(ACTUEEL_DATA_URL, location.href);
      url.pathname = url.pathname.replace(/actueel\.json$/, "actueel_historie.json");
      const r = await fetch(url, {cache: "no-cache", signal: AbortSignal.timeout(15000)});
      if (r.ok) S.archief = await r.json() || {};
    } catch (e) {
      console.info("KNMI-archief tijdelijk niet beschikbaar", e);
    } finally {
      bezig = false;
    }
    voegSamen();
    tekenAlles();
  }

  /* ---------- kaart erboven: tijdschuif ---------- */
  function kaartFrames() {
    const {start} = venster(), set = new Set();
    for (const m of Object.values(S.rows)) for (const t of m.keys()) if (t >= start) set.add(t);
    S.frames = [...set].sort((a, b) => a - b);
    document.getElementById("map-history").hidden = !S.frames.length;
    $("tijd").max = S.frames.length;
    toonKaart(S.kaartT != null && set.has(S.kaartT) ? S.kaartT : null);
  }
  // t = null is de live kaart; de schuif staat dan één stap voorbij het laatste archiefbeeld.
  function toonKaart(t) {
    S.kaartT = t;
    historischeKaart = t == null ? null : Object.fromEntries(Object.entries(S.stations)
      .filter(([naam]) => S.rows[naam]?.has(t))
      .map(([naam, {lon, lat}]) => {
        const rij = S.rows[naam].get(t);
        // De kaartlaag "gevoelstemperatuur" rekent de pagina zelf uit temperatuur en wind.
        const jag = typeof gevoelstemperatuur === "function" ? gevoelstemperatuur(rij.ta, rij.ff) : null;
        return [naam, {naam, lon, lat, ...rij, jag}];
      }));
    const i = t == null ? -1 : S.frames.indexOf(t);
    $("tijd").value = i < 0 ? S.frames.length : i;
    const uit = $("kaarttijd");
    uit.textContent = t == null ? "Nu" : lang(t);
    uit.classList.toggle("live", t == null);
    tekenKaart();
    tekenLegenda();
  }
  const toonIndex = i => toonKaart(S.frames[Math.max(0, i)] ?? null);
  let speel = null;
  function stop() {
    clearInterval(speel);
    speel = null;
    $("speel").textContent = "▶";
    $("speel").setAttribute("aria-pressed", "false");
  }
  function naar(el) {
    // geen scrollIntoView: in het Weerlab-iframe schuift dat ook de ouderpagina mee
    window.scrollTo({top: el.getBoundingClientRect().top + window.scrollY - 62, behavior: "smooth"});
  }

  /* ---------- kop ---------- */
  function tekenKop() {
    const uren = (S.newest - S.oudste) / HOUR, u = new Date(S.newest);
    $("status").textContent = `KNMI · 10-minutenmetingen · laatste meting ${lang(S.newest)} ${zoneNaam()} (${p2(u.getUTCHours())}:${p2(u.getUTCMinutes())} UTC) · archief ${uren >= 48 ? fmt(uren / 24, 1) + " dagen" : fmt(uren, 1) + " uur"}`;
    $("periode-noot").textContent = S.oudste > S.newest - S.periode * HOUR ? `Archief dekt nu ${fmt(uren, 1)} uur van de gevraagde ${S.periode}; grafieken tonen wat er is` : "";
  }

  /* ---------- stationskaartjes ---------- */
  function tekenKaartjes() {
    const nacht = middernacht(S.newest);
    $("kaartjes").innerHTML = S.sel.map(naam => {
      const t = laatsteT(naam), g = k => val(naam, k, t);
      const ta = g("ta"), gev = g("gevoel"), ff = g("ff"), fx = g("fx"), dd = g("dd"), p = g("druk"), p3 = val(naam, "druk", t - 3 * HOUR);
      const dp = p != null && p3 != null ? p - p3 : null;
      const vandaag = uiterste(naam, "ta", nacht, t, 0), gisteren = uiterste(naam, "ta", nacht - DAY, nacht - STEP, 0.8);
      const vv = g("vv"), n = g("n");
      const rij = (dt, dd2) => `<dt>${dt}</dt><dd>${dd2}</dd>`;
      return `<article class="mv-kaartje" style="--kl:${kleurVan(naam)}"><header><button type="button" class="mv-naam" data-n="${esc(naam)}">${esc(naam)}</button><code>${esc((S.stations[naam].wigos || "").split("-").pop())}</code>${S.sel.length > 1 ? `<button type="button" class="mv-weg" data-weg="${esc(naam)}" title="Verwijder uit vergelijking" aria-label="${esc(naam)} verwijderen">×</button>` : ""}</header>
        <time>${t ? lang(t) + " " + zoneNaam() : "geen meting"}</time>
        <div class="mv-groot">${fmt(ta)} °C</div><dl>
        ${rij("Gevoel", fmt(gev) + " °C" + (gev != null && ta != null && gev < ta - 0.05 ? " <small>(windchill)</small>" : ""))}
        ${rij("Dauwpunt", fmt(g("td")) + " °C <small>· RV " + fmt(g("rh"), 0) + "%</small>")}
        ${rij("Luchtdruk", fmt(p) + " hPa" + (dp != null ? ` <span class="${dp > 0.05 ? "mv-op" : dp < -0.05 ? "mv-neer" : ""}">${dp > 0.05 ? "↑" : dp < -0.05 ? "↓" : "→"} ${teken(dp)} / 3 u</span>` : ""))}
        ${rij("Wind", ff == null ? "—" : `${windNaam(dd)} ${fmt(ff, 0)} km/h <small>· ${fmt(ff / 3.6)} m/s · ${bft(ff)} Bft</small>`)}
        ${rij("Windstoot", fx == null ? "—" : `${fmt(fx, 0)} km/h <small>· ${fmt(fx / 3.6)} m/s</small>`)}
        ${rij("Neerslag", `${fmt(som(naam, t, 1))} mm <small>1 u ·</small> ${fmt(som(naam, t, 24))} mm <small>24 u</small>`)}
        ${rij("Min / max vandaag", vandaag ? `${fmt(vandaag.lo)} / ${fmt(vandaag.hi)} °C` : "—")}
        ${rij("Gisteren", gisteren ? `${fmt(gisteren.lo)} / ${fmt(gisteren.hi)} °C` : "—")}
        ${rij("Zicht", vv == null ? "—" : vv >= 10 ? fmt(vv, 0) + " km" : vv >= 1 ? fmt(vv, 1) + " km" : fmt(vv * 1000, 0) + " m")}
        ${rij("Bewolking", n == null ? "—" : n + "/8")}
        </dl></article>`;
    }).join("");
    const rest = Object.keys(S.rows).filter(n => !S.sel.includes(n)).sort((a, b) => a.localeCompare(b, "nl"));
    $("voegtoe").innerHTML = `<option value="">+ Station toevoegen</option>` + rest.map(n => `<option>${esc(n)}</option>`).join("");
    $("voegtoe").disabled = S.sel.length >= KLEUREN.length;
  }

  /* ---------- heatmap ---------- */
  function tekenHeat() {
    const {start, uren} = venster(), key = S.heatVeld;
    const stap = uren <= 6 ? STEP : uren <= 72 ? HOUR : 3 * HOUR;
    const ticks = [];
    for (let t = Math.ceil(start / stap) * stap; t <= S.newest; t += stap) ticks.push(t);
    // "alle stations": windpalen zonder thermometer zouden alleen lege rijen geven
    const namen = S.heatSet === "alle" ? Object.keys(S.rows).filter(n => ticks.some(t => val(n, key, t) != null)) : [...S.sel];
    const nu = n => val(n, key, laatsteT(n)) ?? -Infinity;
    namen.sort(S.heatOrde === "noord" ? (a, b) => S.stations[b].lat - S.stations[a].lat : (a, b) => nu(b) - nu(a));
    const cijfers = ticks.length <= 60;
    let lo = Infinity, hi = -Infinity, h = `<table class="mv-heat" style="min-width:${Math.max(720, 170 + ticks.length * (cijfers ? 19 : 6))}px"><tbody>`;
    for (const naam of namen) {
      h += `<tr><th class="mv-hnaam" data-n="${esc(naam)}" scope="row">${esc(naam)}</th>`;
      for (const t of ticks) {
        const v = val(naam, key, t), l = loc(t), kl = l.h === 0 && l.m === 0 ? "mv-nacht" : "";
        if (v == null) { h += `<td class="mv-leeg ${kl}"></td>`; continue; }
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        const [bg, fg] = kTemp(v);
        h += `<td class="${kl}" data-n="${esc(naam)}" data-t="${t}" style="background:${bg};color:${fg === "white" ? "#fff" : "#222"}" title="${esc(naam)} · ${lang(t)} · ${fmt(v)} °C · klik: toon op kaart">${cijfers ? fmt(v) : ""}</td>`;
      }
      h += `<td class="mv-nu">${fmt(val(naam, key, laatsteT(naam)))}</td></tr>`;
    }
    h += "</tbody><tfoot><tr><td></td>";
    const elke = Math.max(1, Math.ceil(ticks.length / 26));
    let vrijVanaf = 0;
    ticks.forEach((t, i) => {
      const l = loc(t), mid = l.h === 0 && l.m === 0;
      let tekst = "";
      if (mid) { tekst = l.dag + " " + l.d; vrijVanaf = i + 3; }
      else if (i >= vrijVanaf && i % elke === 0 && !ticks.slice(i + 1, i + 3).some(u => { const m = loc(u); return m.h === 0 && m.m === 0; })) tekst = stap < HOUR ? kort(t) : p2(l.h);
      h += `<td class="${mid ? "mv-dag" : ""}">${tekst}</td>`;
    });
    h += "<td></td></tr></tfoot></table>";
    $("heat").innerHTML = h;
    $("heat-legenda").innerHTML = `<span>${{ta: "Temperatuur", gevoel: "Gevoelstemperatuur", td: "Dauwpunt"}[key]}</span><span>-10</span>${verloop(v => kTemp(v)[0], -10, 35)}<span>35 °C</span><span>· ${namen.length} stations · ${uren <= 6 ? "per 10 minuten" : uren <= 72 ? "per uur" : "per 3 uur"} · in beeld ${Number.isFinite(lo) ? fmt(lo) + " tot " + fmt(hi) + " °C" : "geen metingen"} · rechts de laatste waarde · klik op een naam voor het meteogram, op een vakje voor de kaart van dat tijdstip</span>`;
  }

  /* ---------- grafieken ---------- */
  const hov = new WeakMap();
  function yAs(min, max, n) {
    if (!(max > min)) { min -= 1; max += 1; }
    const ruw = (max - min) / n, p = 10 ** Math.floor(Math.log10(ruw));
    const st = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= ruw);
    const lo = Math.floor(min / st + 1e-9) * st, hi = Math.ceil(max / st - 1e-9) * st, t = [];
    for (let v = lo; v <= hi + st / 2; v += st) t.push(+v.toFixed(6));
    return {lo, hi, t, st};
  }
  function grafiek(el, o) {
    const W = Math.max(260, el.clientWidth), H = o.H, ML = o.ml ?? 38, MR = o.mr ?? 10, MT = o.mt ?? 6, MB = 18;
    const x0 = ML, x1 = W - MR, y0 = MT, y1 = H - MB;
    const x = t => x0 + (t - o.start) / (o.end - o.start) * (x1 - x0);
    let lo = Infinity, hi = -Infinity;
    for (const s of o.series) for (const p of s.pts) if (p[1] != null) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
    const leeg = !Number.isFinite(lo);
    if (leeg) { lo = 0; hi = 1; }
    if (o.nul) lo = Math.min(0, lo);
    if (o.minBereik && hi - lo < o.minBereik) {
      const m = (hi + lo) / 2;
      hi = Math.max(hi, m + o.minBereik / 2);
      lo = o.nul ? 0 : Math.min(lo, m - o.minBereik / 2);
      if (o.nul) hi = Math.max(hi, o.minBereik);
    }
    const as = o.vast ? {lo: o.vast[0], hi: o.vast[1], t: [], st: 1} : yAs(lo, hi, Math.max(2, Math.round((y1 - y0) / 28)));
    const y = v => y1 - (v - as.lo) / (as.hi - as.lo) * (y1 - y0);
    const dec = as.st < 1 ? (as.st < 0.1 ? 2 : 1) : 0;
    let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}">`;
    for (const v of as.t) s += `<line class="mv-rooster" x1="${x0}" x2="${x1}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="mv-as" x="${x0 - 5}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${v.toLocaleString("nl-NL", {minimumFractionDigits: dec, maximumFractionDigits: dec})}</text>`;
    for (const tk of xTicks(o.start, o.end, Math.max(3, Math.floor((x1 - x0) / 62)))) {
      const X = x(tk.t).toFixed(1);
      s += `<line class="mv-rooster" x1="${X}" x2="${X}" y1="${y0}" y2="${y1}"/><text class="mv-as${tk.dag ? " mv-asdag" : ""}" x="${X}" y="${H - 4}" text-anchor="middle">${tk.label}</text>`;
    }
    for (const t of nachten(o.start, o.end)) s += `<line class="mv-nachtlijn" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${y0}" y2="${y1}"/>`;
    if (o.nullijn && as.lo < 0 && as.hi > 0) s += `<line x1="${x0}" x2="${x1}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="#1d4ed8" stroke-width="1"/>`;
    if (leeg) s += `<text class="mv-as" x="${(x0 + x1) / 2}" y="${(y0 + y1) / 2}" text-anchor="middle">geen metingen in deze periode</text>`;
    const eind = [];
    for (const sr of o.series) {
      // alleen punten binnen het plotvenster, zodat lijnen nooit over de as-labels lopen
      const pts = sr.pts.filter(p => p[0] >= o.start && p[0] <= o.end);
      if (sr.stijl === "staaf") {
        const bw = Math.max(1, (x1 - x0) / Math.max(1, pts.length) * (sr.breed ?? 0.8));
        for (const [t, v] of pts) if (v != null && v > 0) s += `<rect x="${(x(t) - bw / 2).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y1 - y(v)).toFixed(1)}" fill="${sr.kleur}" opacity="${sr.dek ?? 0.85}"/>`;
      } else if (sr.stijl === "punt") {
        for (const [t, v] of pts) if (v != null) s += `<circle cx="${x(t).toFixed(1)}" cy="${y(v).toFixed(1)}" r="1.7" fill="${sr.kleur}"/>`;
      } else {
        let d = "", pen = false;
        for (const [t, v] of pts) { if (v == null) { pen = false; continue; } d += (pen ? "L" : "M") + x(t).toFixed(1) + "," + y(v).toFixed(1); pen = true; }
        s += `<path d="${d}" fill="none" stroke="${sr.kleur}" stroke-width="${sr.dik ?? 1.7}" stroke-linejoin="round"${sr.stijl === "stip" ? ' stroke-dasharray="1.5 3" stroke-linecap="round"' : ""}/>`;
      }
      if (sr.eind) { const l = [...pts].reverse().find(p => p[1] != null); if (l) eind.push({y: y(l[1]), tekst: sr.eind(l[1]), kleur: sr.kleur}); }
    }
    eind.sort((a, b) => a.y - b.y);
    for (let i = 1; i < eind.length; i++) if (eind[i].y - eind[i - 1].y < 12) eind[i].y = eind[i - 1].y + 12;
    for (const e of eind) s += `<text class="mv-eind" x="${x1 + 6}" y="${(e.y + 4).toFixed(1)}" fill="${e.kleur}">${e.tekst}</text>`;
    if (o.extra) s += o.extra({x, y, x0, x1, y0, y1, W, H});
    s += `<line class="mv-kruis" y1="${y0}" y2="${y1}"/></svg>`;
    el.innerHTML = s;
    hov.set(el, {x0, x1, start: o.start, end: o.end, tip: o.tip});
  }
  const tipRij = (k, l, w) => `<tr><td>${k ? `<span class="mv-k" style="background:${k}"></span>` : ""}${l}</td><td>${w}</td></tr>`;
  const tip = document.createElement("div");
  tip.id = "mv-tip";
  document.body.append(tip);
  function verbergKruis() {
    tip.style.display = "none";
    document.querySelectorAll(".mv-gr .mv-kruis").forEach(k => k.style.visibility = "hidden");
  }
  document.addEventListener("pointermove", e => {
    const el = e.target.closest?.(".mv-gr"), h = el && hov.get(el);
    if (!h) { if (tip.style.display === "block") verbergKruis(); return; }
    const r = el.getBoundingClientRect(), sx = r.width / el.querySelector("svg").viewBox.baseVal.width;
    const f = ((e.clientX - r.left) / sx - h.x0) / (h.x1 - h.x0);
    if (f < 0 || f > 1) { verbergKruis(); return; }
    const t = Math.round((h.start + f * (h.end - h.start)) / STEP) * STEP;
    document.querySelectorAll(`.mv-gr[data-groep="${el.dataset.groep}"]`).forEach(g => {
      const hh = hov.get(g), k = g.querySelector(".mv-kruis");
      if (!hh || !k) return;
      const X = hh.x0 + (t - hh.start) / (hh.end - hh.start) * (hh.x1 - hh.x0);
      k.setAttribute("x1", X);
      k.setAttribute("x2", X);
      k.style.visibility = "visible";
    });
    tip.innerHTML = `<b>${lang(t)} ${zoneNaam()}</b><table>${h.tip(t)}</table>`;
    tip.style.display = "block";
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(innerWidth - tw - 8, e.clientX + 14)) + "px";
    tip.style.top = Math.max(8, Math.min(innerHeight - th - 8, e.clientY - th - 10)) + "px";
  });

  /* ---------- meteogram ---------- */
  function tekenMeteogram() {
    const naam = S.meteo, {start, end, uren} = venster(), stap = uren > 72 ? 3 : 1;
    const tabs = [...S.sel];
    if (!tabs.includes(naam)) tabs.push(naam);
    $("meteo-tabs").innerHTML = tabs.map(n => `<button type="button" data-v="${esc(n)}" aria-pressed="${n === naam}">${esc(n)}</button>`).join("");
    $("meteo-ander").innerHTML = `<option value="">+ Ander station</option>` + Object.keys(S.rows).filter(n => !tabs.includes(n)).sort((a, b) => a.localeCompare(b, "nl")).map(n => `<option>${esc(n)}</option>`).join("");
    $("meteo-noot").textContent = `${naam} · ${lang(start)} – ${lang(end)} ${zoneNaam()}`;
    const R = k => reeks(naam, k, start, end, stap);
    const totaal = reeks(naam, "rr10", start, end).reduce((a, p) => a + (p[1] || 0), 0);
    $("meteogram").innerHTML = `
      <div class="mv-ptitel"><b>Bewolking en weer</b><i class="mv-blok" style="--k:#94a3b8">bewolking (hoger = meer)</i><i class="mv-geen" style="color:#1d4ed8">● regen</i><i class="mv-geen" style="color:#1d4ed8">❜ motregen</i><i class="mv-geen" style="color:#0891b2">✱ sneeuw</i><i class="mv-geen" style="color:#d97706">⚡ onweer</i><i class="mv-geen">≡ mist</i></div><div class="mv-gr" data-groep="meteo" id="mv-m-bew"></div>
      <div class="mv-ptitel"><b>Temperatuur (°C)</b><i style="--k:#dc2626">temperatuur</i><i style="--k:#0d9488">dauwpunt</i><i class="mv-stip" style="--k:#7c3aed">gevoel</i><i style="--k:#1d4ed8">0 °C</i></div><div class="mv-gr" data-groep="meteo" id="mv-m-temp"></div>
      <div class="mv-ptitel"><b>Neerslag per 10 min (mm)</b><i class="mv-blok" style="--k:#3b82f6">neerslag</i><span class="mv-rechts">totaal ${fmt(totaal)} mm</span></div><div class="mv-gr" data-groep="meteo" id="mv-m-rr"></div>
      <div class="mv-ptitel"><b>Wind (km/h)</b><i style="--k:#1d4ed8">gemiddelde wind (10 min)</i><i class="mv-punt" style="--k:#e8590c">zwaarste windstoot (per 10 min)</i><i class="mv-geen">→ waar de wind heen waait</i></div><div class="mv-gr" data-groep="meteo" id="mv-m-wind"></div>
      <div class="mv-ptitel"><b>Luchtdruk (hPa)</b><i style="--k:var(--ink)">druk op zeeniveau</i></div><div class="mv-gr" data-groep="meteo" id="mv-m-druk"></div>`;
    const tipTekst = t => {
      const g = k => val(naam, k, t), ws = wwSoort(g("ww"));
      return tipRij("#dc2626", "Temperatuur", fmt(g("ta")) + " °C") + tipRij("#0d9488", "Dauwpunt", fmt(g("td")) + " °C") + tipRij("#7c3aed", "Gevoel", fmt(g("gevoel")) + " °C") +
        tipRij("", "Rel. vochtigheid", fmt(g("rh"), 0) + " %") + tipRij("#1d4ed8", "Wind", windNaam(g("dd")) + " " + fmt(g("ff"), 0) + " km/h") + tipRij("#e8590c", "Windstoot", fmt(g("fx"), 0) + " km/h") +
        tipRij("#3b82f6", "Neerslag 10 min", fmt(g("rr10"), 2) + " mm") + tipRij("", "Luchtdruk", fmt(g("druk")) + " hPa") + tipRij("", "Bewolking", g("n") == null ? "—" : g("n") + "/8") +
        tipRij("", "Zicht", g("vv") == null ? "—" : fmt(g("vv"), 1) + " km") + (ws ? tipRij("", "Weer", ws) : "");
    };
    const basis = {start, end, mr: 96, tip: tipTekst};
    grafiek($("m-bew"), {...basis, H: 62, mt: 18, vast: [0, 8], series: [{pts: R("n"), stijl: "staaf", kleur: "#94a3b8", breed: 1.02, dek: 0.75}],
      extra: c => {
        let s = "", vak = -1, best = null;
        const flush = () => { if (best) s += `<text class="mv-sym" x="${best.x.toFixed(1)}" y="12" fill="${SYM[best.s][1]}">${SYM[best.s][0]}</text>`; best = null; };
        for (const [t, ww] of reeks(naam, "ww", start, end)) {
          const X = c.x(t), v = Math.floor(X / 15), so = wwSoort(ww);
          if (v !== vak) { flush(); vak = v; }
          if (so && (!best || SYM[so][2] > SYM[best.s][2])) best = {x: X, s: so};
        }
        flush();
        return s;
      }});
    grafiek($("m-temp"), {...basis, H: 150, nullijn: true, minBereik: 4, series: [
      {pts: R("gevoel"), kleur: "#7c3aed", stijl: "stip", eind: v => fmt(v) + " gevoel"},
      {pts: R("td"), kleur: "#0d9488", eind: v => fmt(v) + " dauwp."},
      {pts: R("ta"), kleur: "#dc2626", dik: 2, eind: v => fmt(v) + " temp."}]});
    grafiek($("m-rr"), {...basis, H: 80, nul: true, minBereik: 0.5, series: [{pts: reeks(naam, "rr10", start, end), stijl: "staaf", kleur: "#3b82f6"}]});
    grafiek($("m-wind"), {...basis, H: 132, mt: 24, nul: true, minBereik: 20, series: [
      {pts: R("fx"), kleur: "#e8590c", stijl: "punt", eind: v => fmt(v, 0) + " stoot"},
      {pts: R("ff"), kleur: "#1d4ed8", eind: v => fmt(v, 0) + " wind"}],
      extra: c => {
        let s = "", vorig = -99;
        for (const [t, dd] of reeks(naam, "dd", start, end)) {
          const X = c.x(t);
          if (dd == null || X - vorig < 15) continue;
          vorig = X;
          s += `<path class="mv-wpijl" transform="translate(${X.toFixed(1)},11) rotate(${dd + 180})" d="M0,6L0,-6M-3,-2.5L0,-6L3,-2.5"/>`;
        }
        return s;
      }});
    grafiek($("m-druk"), {...basis, H: 104, minBereik: 4, series: [{pts: R("druk"), kleur: "var(--ink)", eind: v => fmt(v) + " hPa"}]});
  }

  /* ---------- vergelijking ---------- */
  const VERG = [["ta", "Temperatuur", "°C", 1], ["druk", "Luchtdruk op zeeniveau", "hPa", 1], ["ff", "Gemiddelde wind (10 min)", "km/h", 0], ["fx", "Windstoot (max. per 10 min)", "km/h", 0], ["td", "Dauwpunt", "°C", 1], ["rr10", "Neerslag per 10 min", "mm", 2]];
  function tekenVergelijk() {
    const {start, end, uren} = venster(), stap = uren > 72 ? 3 : 1;
    $("chips").innerHTML = S.sel.map(n => `<label style="--k:${kleurVan(n)}"><input type="checkbox" data-n="${esc(n)}" ${S.uit.has(n) ? "" : "checked"}>${esc(n)}</label>`).join("");
    const aan = S.sel.filter(n => !S.uit.has(n));
    $("vergelijk").innerHTML = VERG.map(([k, l, e]) => `<div class="mv-paneel"><h3>${l} <span>(${e})</span></h3><div class="mv-gr" data-groep="verg" id="mv-v-${k}"></div></div>`).join("");
    for (const [k, , e, d] of VERG) {
      grafiek($("v-" + k), {start, end, H: 170, nul: k === "rr10" || k === "ff" || k === "fx", minBereik: k === "rr10" ? 0.5 : 2,
        series: aan.map(n => ({pts: reeks(n, k, start, end, k === "rr10" ? 1 : stap), kleur: kleurVan(n), stijl: k === "rr10" ? "staaf" : "lijn", dek: 0.55, dik: 1.5})),
        tip: t => aan.map(n => tipRij(kleurVan(n), esc(n), fmt(val(n, k, t), d) + " " + e)).join("")});
    }
  }

  /* ---------- windspoor ---------- */
  function tekenWind() {
    const {start, end, uren} = venster(), stap = uren <= 24 ? 1 : uren <= 72 ? 3 : 6;
    $("wind-noot").textContent = "laatste " + (uren >= 72 ? fmt(uren / 24, 0) + " dagen" : fmt(uren, uren % 1 ? 1 : 0) + " uur");
    const C = 105, R = 80;
    $("wind").innerHTML = S.sel.map(naam => {
      const t = laatsteT(naam), ff = val(naam, "ff", t), dd = val(naam, "dd", t);
      let s = `<svg viewBox="0 0 210 210" role="img" aria-label="Windspoor ${esc(naam)}">`;
      for (const f of [0.25, 0.5, 0.75, 1]) s += `<circle class="mv-ring" cx="${C}" cy="${C}" r="${R * f}"/>`;
      s += `<text class="mv-wr" x="${C}" y="14">N</text><text class="mv-wr" x="${C + R + 13}" y="${C + 4}">O</text><text class="mv-wr" x="${C}" y="${C + R + 18}">Z</text><text class="mv-wr" x="${C - R - 13}" y="${C + 4}">W</text>`;
      for (const [f, lab] of [[1, "nu"], [0.75, "−" + fmt(uren / 4, uren < 8 ? 1 : 0) + " u"], [0.5, "−" + fmt(uren / 2, uren < 8 ? 1 : 0) + " u"]]) s += `<text x="${C + 3}" y="${C - R * f + 10}" style="text-anchor:start;font-size:8.5px">${lab}</text>`;
      for (const [tt, v] of reeks(naam, "ff", start, end, stap)) {
        const d = val(naam, "dd", tt);
        if (v == null || d == null || v <= 0) continue;
        const r = R * (tt - start) / (end - start), a = d * Math.PI / 180;
        s += `<circle cx="${(C + r * Math.sin(a)).toFixed(1)}" cy="${(C - r * Math.cos(a)).toFixed(1)}" r="${(1.6 + Math.min(1, v / 60) * 3.6).toFixed(1)}" fill="${kSpoor(v)}"${tt === t ? ' stroke="var(--ink)" stroke-width="1.6"' : ' opacity=".85"'}/>`;
      }
      return `<figure><figcaption><b>${esc(naam)}</b>${ff == null ? "geen wind gemeten" : `nu ${windNaam(dd)} ${fmt(ff, 0)} km/h · ${bft(ff)} Bft`}</figcaption>${s}</svg></figure>`;
    }).join("");
    $("wind-legenda").innerHTML = `<span>Wind 0</span>${verloop(kSpoor, 0, 75)}<span>75 km/h</span><span>· stip = richting waar de wind vandaan komt (N boven) · midden = oudste meting, buitenste ring = nu (omrande stip) · groter en donkerder = harder</span>`;
  }

  /* ---------- alles ---------- */
  function tekenAlles() {
    if (!S.newest) {
      $("status").textContent = "Er zijn nog geen KNMI-meetreeksen beschikbaar.";
      return;
    }
    tekenKop(); kaartFrames(); tekenKaartjes(); tekenHeat(); tekenMeteogram(); tekenVergelijk(); tekenWind();
  }
  function kies(naam, scroll) {
    if (!S.rows[naam]) return;
    S.meteo = naam;
    tekenMeteogram();
    if (scroll) naar($("h-meteo"));
  }
  function segment(id, items, actief, bij) {
    const el = $(id);
    if (items) el.innerHTML = items.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join("");
    const zet = v => el.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === String(v))));
    zet(actief);
    el.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; zet(b.dataset.v); bij(b.dataset.v); });
  }

  segment("periode", PERIODEN, S.periode, v => { stop(); S.periode = +v; tekenAlles(); });
  segment("zone", null, S.tz, v => { S.tz = v; offCache.clear(); tekenAlles(); });
  segment("heat-veld", null, S.heatVeld, v => { S.heatVeld = v; tekenHeat(); });
  segment("heat-orde", null, S.heatOrde, v => { S.heatOrde = v; tekenHeat(); });
  segment("heat-set", null, S.heatSet, v => { S.heatSet = v; tekenHeat(); });

  $("tijd").addEventListener("input", e => { stop(); toonIndex(+e.target.value); });
  $("terug").addEventListener("click", () => { stop(); toonIndex(+$("tijd").value - 1); });
  $("verder").addEventListener("click", () => { stop(); toonIndex(+$("tijd").value + 1); });
  $("speel").addEventListener("click", () => {
    if (speel) { stop(); return; }
    const sprong = S.frames.length <= 40 ? 1 : S.frames.length <= 150 ? 3 : 6;
    let i = S.kaartT == null ? 0 : S.frames.indexOf(S.kaartT);
    $("speel").textContent = "❚❚";
    $("speel").setAttribute("aria-pressed", "true");
    toonIndex(i);
    speel = setInterval(() => {
      i += sprong;
      if (i >= S.frames.length) { toonKaart(null); stop(); } else toonIndex(i);
    }, 260);
  });
  $("heat").addEventListener("click", e => {
    const th = e.target.closest("th[data-n]"), td = e.target.closest("td[data-t]");
    if (th) { kies(th.dataset.n, true); return; }
    if (!td) return;
    // vakje: kaart erboven naar dat tijdstip, met dezelfde meetwaarde als de heatmap waar de kaart die kent
    stop();
    if (S.heatVeld !== "gevoel") {
      const keuze = document.getElementById("parameter-keuze");
      if (keuze.value !== S.heatVeld) { keuze.value = S.heatVeld; keuze.dispatchEvent(new Event("change")); }
    }
    setObservationView("map");
    toonKaart(+td.dataset.t);
    naar(document.querySelector(".kaart-kolom"));
  });
  $("kaartjes").addEventListener("click", e => {
    const weg = e.target.closest("[data-weg]"), naam = e.target.closest(".mv-naam");
    if (weg) {
      S.sel = S.sel.filter(n => n !== weg.dataset.weg);
      S.uit.delete(weg.dataset.weg);
      if (!S.sel.includes(S.meteo)) S.meteo = S.sel[0];
      tekenAlles();
    } else if (naam) kies(naam.dataset.n, true);
  });
  $("voegtoe").addEventListener("change", e => { if (e.target.value && S.sel.length < KLEUREN.length) { S.sel.push(e.target.value); tekenAlles(); } });
  $("meteo-tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) kies(b.dataset.v, false); });
  $("meteo-ander").addEventListener("change", e => { if (e.target.value) kies(e.target.value, false); });
  $("chips").addEventListener("change", e => {
    const n = e.target.dataset.n;
    if (!n) return;
    if (e.target.checked) S.uit.delete(n); else S.uit.add(n);
    tekenVergelijk();
  });

  let breedte = 0, wacht = null;
  new ResizeObserver(() => {
    const w = document.getElementById("meetverloop").clientWidth;
    if (w === breedte || !S.newest) return;
    breedte = w;
    clearTimeout(wacht);
    wacht = setTimeout(() => { tekenMeteogram(); tekenVergelijk(); }, 120);
  }).observe(document.getElementById("meetverloop"));

  // klik op een station op de kaart: dat station in het meteogram
  document.addEventListener("weerlab-meetstation", e => kies(e.detail, true));
  document.addEventListener("weerlab-waarnemingen", e => update(e.detail));
  if (Object.keys(stationData).length) update(stationData);
})();
