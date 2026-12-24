/* Wintersport-vierdaagse op drie niveaus: dorp, bergtop en skigebied.
   Data: <data>/niveau/<id>.json (wintersport/niveaus.py). Alles wordt daar berekend; hier alleen tonen.
   De tabel bestaat eerst als model (tabel()), zodat pagina en downloads exact dezelfde waarden gebruiken. */
(function (root) {
  "use strict";
  var WEERGAVEN = [
    { id: "dorp", emoji: "🏘️", naam: "Dorp" },
    { id: "top", emoji: "🏔️", naam: "Bergtop" },
    { id: "gebied", emoji: "⛷️", naam: "Skigebied" }];
  var LAND = { AT: "Oostenrijk", CH: "Zwitserland", FR: "Frankrijk", IT: "Italië", DE: "Duitsland", SI: "Slovenië", CZ: "Tsjechië", SK: "Slowakije", PL: "Polen", ES: "Spanje", AD: "Andorra", NO: "Noorwegen", SE: "Zweden", FI: "Finland", BE: "België" };
  var WEER = { zon: "Zonnig", half: "Zon en wolken", bewolkt: "Bewolkt", regen: "Regen", "natte-sneeuw": "Regen en natte sneeuw", sneeuw: "Sneeuw", "zware-sneeuw": "Veel sneeuw" };
  var ZONE = { onder: "Onderste pistes", midden: "Middelste pistes", boven: "Hoogste pistes", enkel: "Pistes" };
  var NIVEAU = { 1: { naam: "Gering", kleur: "#ccff66", inkt: "#111" }, 2: { naam: "Matig", kleur: "#ffff00", inkt: "#111" }, 3: { naam: "Aanzienlijk", kleur: "#ff9900", inkt: "#111" }, 4: { naam: "Groot", kleur: "#ff0000", inkt: "#fff" }, 5: { naam: "Zeer groot", kleur: "#000", inkt: "#fff" } };
  var PROBLEEM = { new_snow: "Verse sneeuw", wind_slab: "Driftsneeuw (stuifsneeuw)", persistent_weak_layers: "Zwakke lagen in oude sneeuw", wet_snow: "Natte sneeuw", gliding_snow: "Glijdende sneeuw", cornices: "Overhangende sneeuwranden", no_distinct_avalanche_problem: "Geen uitgesproken lawineprobleem", favourable_situation: "Gunstige situatie" };
  var TENDENS = { decreasing: "afnemend", steady: "gelijkblijvend", increasing: "toenemend" };
  var HELLING = { N: "N", NE: "NO", E: "O", SE: "ZO", S: "Z", SW: "ZW", W: "W", NW: "NW" };
  var HELLINGEN = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  var GEEN_BERICHT = "Geen actueel officieel lawinebericht beschikbaar. Raadpleeg de lokale lawinedienst.";
  var REGIONAAL = "Dit is een bericht voor een hele regio. Het zegt niets over de veiligheid van een afzonderlijke helling of piste.";
  var STREEP = "—";

  // ---------------------------------------------------------------- getallen en tijden
  var ok = Number.isFinite;
  function min(x) { return String(x).replace("-", "−"); }
  function graad(x) { return ok(x) ? min(Math.round(x) || 0) + "°" : STREEP; }
  function cm(x) { return !ok(x) ? STREEP : x < 0.05 ? "0 cm" : x < 0.5 ? "<1 cm" : Math.round(x) + " cm"; }
  function mm(x) { return !ok(x) ? STREEP : x < 0.1 ? "0 mm" : x < 0.5 ? "<1 mm" : Math.round(x) + " mm"; }
  function reeks(a, f) { if (!a) return null; var x = f(a[0]), y = f(a[1]); return x === y ? x : x.charAt(0) === "<" ? "tot " + y : x.replace(/ ?(cm|mm)$/, "") + "–" + y; }
  function meters(x) { return Math.round(x / 50) * 50; }
  function nul(n) {
    if (!n || !ok(n.middag)) return STREEP;
    return n.onder_terrein ? "onder " + Math.ceil(n.middag / 50) * 50 + "\u00a0m" : meters(n.middag) + "\u00a0m";
  }
  function sneeuwgrens(x) {
    if (!x) return STREEP;
    if (!x.sneeuwgrens) return ok(x.neerslag) && x.neerslag < 0.5 ? "droog" : STREEP;
    var a = x.sneeuwgrens;
    if (x.sneeuwgrens_onder) return "onder " + Math.ceil(a[1] / 50) * 50 + "\u00a0m";
    return a[1] - a[0] < 100 ? a[1] + "\u00a0m" : a[0] + "–" + a[1] + "\u00a0m";
  }
  function dagdatum(iso) { return new Date(iso + "T12:00:00Z"); }
  function hoofd(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function weekdag(iso, kort) { return hoofd(new Intl.DateTimeFormat("nl-NL", { timeZone: "UTC", weekday: kort ? "short" : "long" }).format(dagdatum(iso))); }
  function datum(iso, kort) { return new Intl.DateTimeFormat("nl-NL", { timeZone: "UTC", day: "numeric", month: kort ? "short" : "long" }).format(dagdatum(iso)); }
  function tijd(iso, tz) {
    return new Intl.DateTimeFormat("nl-NL", { timeZone: tz || "Europe/Amsterdam", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(/,? om /, " ").replace(",", "");
  }
  function uur(iso, tz) { return new Intl.DateTimeFormat("nl-NL", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso)); }
  function run(iso) { return new Intl.DateTimeFormat("nl-NL", { timeZone: "UTC", day: "numeric", month: "short", hour: "2-digit" }).format(new Date(iso)).replace(/,? om /, " ").replace(",", "") + " UTC"; }

  // ---------------------------------------------------------------- tabelmodel
  function wind(w) {
    if (!w || !ok(w.kmh)) return { t: STREEP };
    return { t: (w.richting ? w.richting + " " : "") + w.bft + " Bft", s: w.kmh + " km/u", icoon: "pijl", hoek: ok(w.graden) ? (w.graden + 180) % 360 : null,
      uitleg: w.richting ? "Wind uit " + w.richting + "; de pijl wijst waarheen de wind waait" : "Vrijwel windstil" };
  }
  function weer(s) { return s ? { icoon: s, t: WEER[s] } : { t: STREEP }; }
  function heeft(doc, v) { return v === "gebied" ? !!doc.gebied : !!doc[v]; }

  function tabel(doc, weergave, uitgebreid) {
    var plaats = doc.naam.replace(/\s*\([^)]*\)\s*$/, ""), kol = doc.dagen.map(function (d) { return { datum: d.datum, dag: weekdag(d.datum), kort: weekdag(d.datum, true), dd: datum(d.datum), ddkort: datum(d.datum, true) }; });
    var rijen = [], noten = [];
    function rij(key, icoon, label, f, extra, sub) {
      if (extra && !uitgebreid) return;
      rijen.push({ key: key, icoon: icoon, label: label, sub: sub || null, cellen: doc.dagen.map(function (d, i) { var c = f(i, d); return typeof c === "string" ? { t: c } : c; }) });
    }
    var kans = function (i, d) { return ok(d.kans) ? d.kans + "%" : STREEP; };
    var out = { weergave: weergave, titel: "Vooruitzichten " + plaats, kolommen: kol, rijen: rijen, noten: noten };
    if (weergave !== "gebied") {
      var p = doc[weergave];
      if (!p) return null;
      var D = p.dagen, w = function (f) { return function (i, d) { return D[i] ? f(D[i], d) : STREEP; }; };
      out.sub = (weergave === "dorp" ? "Dorp" : "Bergtop") + " · " + p.punt.naam + " · " + p.punt.hoogte + " m";
      out.hoogte = p.punt.hoogte;
      rij("weer", null, "Weerbeeld", w(function (x) { return weer(x.symbool); }), false, "overdag, 8–17 uur");
      rij("temp", "thermo", "Temperatuur", w(function (x) { return ok(x.tmin) && ok(x.tmax) ? { t: graad(x.tmin) + " / " + graad(x.tmax), groot: true } : STREEP; }), false, "min / max");
      rij("gevoel", "gevoel", "Gevoelstemperatuur", w(function (x) { return graad(x.gevoel); }), weergave === "dorp", "laagste in de ski-uren");
      rij("neerslag", "druppel", "Neerslag", function (i, d) { return D[i] ? { t: mm(D[i].neerslag), s: "kans " + kans(i, d) } : STREEP; }, false, "kans op ≥1 mm");
      rij("sneeuw", "vlok", "Verse sneeuw", w(function (x) { return { t: cm(x.sneeuw), accent: x.sneeuw >= 10 }; }));
      rij("sneeuwgrens", "grens", "Sneeuwvalgrens", w(sneeuwgrens), false, "tijdens neerslag");
      rij("nul", "berg", "Nulgradenniveau", w(function (x) { return { t: nul(x.nul), s: uitgebreid && x.nul && !x.nul.onder_terrein && x.nul.max - x.nul.min >= 300 ? (x.nul.min_onder ? "tot " : meters(x.nul.min) + "–") + meters(x.nul.max) + " m" : null, ster: x.nul && x.nul.meerdere ? "↕" : null }; }), false, uitgebreid ? "12 uur; daaronder dagverloop" : "12 uur");
      rij("wind", "wind", "Wind", w(function (x) { return wind(x.wind); }), false, "sterkste in de ski-uren");
      rij("stoot", "vlaag", "Windstoten", w(function (x) { return ok(x.stoot) ? x.stoot + " km/u" : STREEP; }), weergave === "dorp", "hoogste van de dag");
      rij("zon", "zonnetje", "Zonneschijn", w(function (x) { return ok(x.zon) ? Math.round(x.zon) + " uur" : STREEP; }), true);
      rij("bewolking", "wolk", "Bewolking", w(function (x) { return ok(x.bewolking) ? Math.round(x.bewolking / 10) * 10 + "%" : STREEP; }), true, "overdag");
      D.forEach(function (x, i) { if (!x || x.onvolledig) kol[i].onvolledig = true; });
      if (weergave === "dorp" && D.some(function (x) { return x && !ok(x.tmin); })) noten.push("Geen temperatuur waar het grove model het dal niet goed weergeeft en een plaatselijke controle ontbreekt; liever leeg dan onjuist.");
      if (D.some(function (x) { return x && x.nul && x.nul.meerdere; })) noten.push("↕ De temperatuur gaat op meer dan één hoogte door nul (inversie); getoond is de hoogste.");
    } else {
      var G = doc.gebied, Z = G.zones, top = Z[Z.length - 1];
      out.sub = "Skigebied · " + doc.skigebied + " · pistes " + Z[0].van + "–" + top.tot + " m";
      var band = function (z) { return z.van + "–" + z.tot + " m"; };
      var zw = function (z, f) { return function (i, d) { return z.dagen[i] ? f(z.dagen[i], d) : STREEP; }; };
      rij("weer", null, "Weerbeeld", function (i) { return weer(G.dagen[i].symbool); }, false, Z.length > 1 ? "middelste pistes" : "8–17 uur");
      Z.forEach(function (z) {
        rij("temp-" + z.zone, "thermo", ZONE[z.zone], zw(z, function (x) {
          return ok(x.tmin) && ok(x.tmax) ? { t: graad(x.tmin) + " / " + graad(x.tmax), groot: true, s: uitgebreid && x.punten > 1 ? graad(x.tmin_spreiding[0]) + " tot " + graad(x.tmax_spreiding[1]) : null } : STREEP;
        }), false, band(z));
      });
      Z.forEach(function (z) {
        rij("sneeuw-" + z.zone, "vlok", Z.length > 1 ? "Verse sneeuw " + z.zone : "Verse sneeuw", zw(z, function (x) {
          var s = x.sneeuw_spreiding;
          return { t: cm(x.sneeuw), accent: x.sneeuw >= 10, s: s && s[1] - s[0] >= (uitgebreid ? 1 : 5) ? reeks(s, cm) : null };
        }), false, band(z));
      });
      rij("neerslag", "druppel", "Neerslag", zw(Z[Math.floor(Z.length / 2)], function (x, d) { return { t: mm(x.neerslag), s: "kans " + (ok(d.kans) ? d.kans + "%" : STREEP) }; }), true, "kans op ≥1 mm");
      rij("sneeuwgrens", "grens", "Sneeuwvalgrens", function (i) { var m = Z.map(function (z) { return z.dagen[i]; }).filter(Boolean); return sneeuwgrens(m.length ? { sneeuwgrens: G.dagen[i].sneeuwgrens, sneeuwgrens_onder: G.dagen[i].sneeuwgrens_onder, neerslag: Math.max.apply(null, m.map(function (x) { return ok(x.neerslag) ? x.neerslag : 99; })) } : null); }, false, "tijdens neerslag");
      rij("nul", "berg", "Nulgradenniveau", function (i) { return { t: nul(G.dagen[i].nul), ster: G.dagen[i].nul && G.dagen[i].nul.meerdere ? "↕" : null }; }, false, "12 uur");
      rij("gevoel", "gevoel", "Gevoelstemperatuur", zw(top, function (x) { return graad(x.gevoel); }), true, "laagste, " + (Z.length > 1 ? "hoogste pistes" : "ski-uren"));
      rij("wind", "wind", Z.length > 1 ? "Wind boven" : "Wind", zw(top, function (x) { return wind(x.wind); }), false, "sterkste in de ski-uren");
      rij("stoot", "vlaag", Z.length > 1 ? "Windstoten boven" : "Windstoten", zw(top, function (x) { return ok(x.stoot) ? x.stoot + " km/u" : STREEP; }), false, "hoogste van de dag");
      if (Z.length > 1) rij("wind-onder", "wind", "Wind onder", zw(Z[0], function (x) { return wind(x.wind); }), true, "sterkste in de ski-uren");
      rij("zon", "zonnetje", "Zonneschijn", function (i) { return ok(G.dagen[i].zon) ? Math.round(G.dagen[i].zon) + " uur" : STREEP; }, true);
      rij("bewolking", "wolk", "Bewolking", function (i) { return ok(G.dagen[i].bewolking) ? Math.round(G.dagen[i].bewolking / 10) * 10 + "%" : STREEP; }, true, "overdag");
      doc.dagen.forEach(function (d, i) { if (Z.some(function (z) { return !z.dagen[i] || z.dagen[i].onvolledig; })) kol[i].onvolledig = true; });
      if (G.dagen.some(function (x) { return x.nul && x.nul.meerdere; })) noten.push("↕ De temperatuur gaat op meer dan één hoogte door nul (inversie); getoond is de hoogste.");
      G.toelichting.forEach(function (t) { noten.push(t); });
    }
    if (kol.some(function (k) { return k.onvolledig; })) noten.push("* Dag niet volledig gedekt; ontbrekende waarden staan op " + STREEP + ".");
    return out;
  }

  // ---------------------------------------------------------------- lawinebericht
  /* Geldigheid wordt bij het tonen opnieuw gecontroleerd: een geladen bericht kan intussen verlopen zijn. */
  function lawineNu(law, nu) {
    nu = +(nu || Date.now());
    law = law || { groepen: [], volgend: [], verlopen: [] };
    var geldig = function (g) { return Date.parse(g.van) <= nu && Date.parse(g.tot) > nu; };
    var volgend = law.volgend || [], a = law.groepen.filter(geldig);
    var b = volgend.filter(geldig);
    // een intussen ingegaan volgend bericht vervangt het bericht van dezelfde dienst
    if (b.length) a = a.filter(function (g) { return !b.some(function (h) { return h.dienst === g.dienst && h.regios.some(function (r) { return g.regios.some(function (q) { return q.id === r.id; }); }); }); }).concat(b);
    var verlopen = (law.verlopen || []).concat(law.groepen.filter(function (g) { return Date.parse(g.tot) <= nu && !a.some(function (h) { return h.dienst === g.dienst; }); }));
    return { actueel: a, volgend: volgend.filter(function (g) { return Date.parse(g.van) > nu; }), verlopen: verlopen, status: law.status };
  }
  function grens(n) {
    var f = function (x) { return x === "boomgrens" ? "de boomgrens" : x + " m"; };
    if (n.boven !== null && n.onder !== null && n.boven !== undefined && n.onder !== undefined) return n.boven === n.onder ? "Rond " + f(n.boven) : "Tussen " + f(n.boven) + " en " + f(n.onder);
    if (n.boven !== null && n.boven !== undefined) return "Boven " + f(n.boven);
    if (n.onder !== null && n.onder !== undefined) return "Onder " + f(n.onder);
    return "Alle hoogten";
  }
  function volgorde(n) {   // ochtend voor middag, hoog op de berg boven
    var boven = function (x) { return x.boven !== null && x.boven !== undefined ? 1 : 0; };
    return n.slice().sort(function (a, b) { return (a.dagdeel === "later") - (b.dagdeel === "later") || boven(b) - boven(a); });
  }
  function dagdeel(d) { return d === "earlier" ? "ochtend" : d === "later" ? "middag" : null; }
  function reden(r) { return r === "no_snow" ? "Geen beoordeling: geen of te weinig sneeuw" : r === "no_rating" ? "Geen niveau vastgesteld door de dienst" : "Geen niveau in het bericht"; }
  function hellingen(a) { return !a || !a.length ? null : a.length === 8 ? "alle hellingen" : HELLINGEN.filter(function (h) { return a.indexOf(h) >= 0; }).map(function (h) { return HELLING[h]; }).join(", "); }

  // ---------------------------------------------------------------- iconen (SVG-inhoud, viewBox 0 0 100 100)
  var WOLK = '<path d="M37 67H29a14 14 0 0 1-2-28c2-12 11-20 23-20 12 0 21 7 24 18 11 0 19 6 19 15 0 9-7 15-17 15H37Z"/>';
  var WOLKHOOG = '<path d="M36 56H29a11 11 0 0 1-2-22c2-9 9-15 19-15 10 0 18 6 20 15 9 0 16 4 16 11 0 7-6 11-14 11Z"/>';
  function ster(x, y, r) { var s = ""; for (var k = 0; k < 3; k++) { var a = Math.PI * k / 3 + Math.PI / 2, c = Math.cos(a) * r, d = Math.sin(a) * r; s += "M" + (x - c).toFixed(1) + " " + (y - d).toFixed(1) + "L" + (x + c).toFixed(1) + " " + (y + d).toFixed(1); } return '<path d="' + s + '" stroke-width="4.5"/>'; }
  var ICOON = {
    zon: '<g stroke="#ffd842"><circle cx="50" cy="50" r="20"/><path d="M50 12v10m0 56v10M12 50h10m56 0h10M23 23l7 7m40 40 7 7M23 77l7-7m40-40 7-7"/></g>',
    half: '<g stroke="#ffd842"><circle cx="37" cy="35" r="15"/><path d="M37 7v7M10 35h7m1-19 5 5m31-5-5 5"/></g><path fill="#152d7c" d="M39 72H32a13 13 0 0 1-2-26c2-10 10-17 20-17 11 0 19 7 22 17 10 0 17 5 17 13 0 8-7 13-16 13Z"/>',
    bewolkt: WOLK,
    regen: WOLKHOOG + '<path d="m38 67-5 12m19-12-5 12m19-12-5 12" stroke="#7fd0ff"/>',
    "natte-sneeuw": WOLKHOOG + '<path d="m36 67-5 12m40-12-5 12" stroke="#7fd0ff"/>' + ster(50, 76, 9),
    sneeuw: WOLKHOOG + ster(37, 75, 9) + ster(62, 75, 9),
    "zware-sneeuw": WOLKHOOG + ster(30, 71, 8.5) + ster(52, 71, 8.5) + ster(74, 71, 8.5) + ster(41, 89, 8.5) + ster(63, 89, 8.5),
    thermo: '<path d="M41 55V22a9 9 0 0 1 18 0v33a19 19 0 1 1-18 0Z"/><path d="M50 36v30"/><circle cx="50" cy="71" r="7" fill="currentColor"/>',
    gevoel: '<path d="M31 55V22a9 9 0 0 1 18 0v33a19 19 0 1 1-18 0Z"/><path d="M62 30h18a8 8 0 1 0-8-8M66 46h22"/>',
    druppel: '<path d="M50 14c14 20 24 32 24 46a24 24 0 0 1-48 0c0-14 10-26 24-46Z"/>',
    vlok: ster(50, 50, 34) + '<path d="m42 22 8 8 8-8m-16 56 8-8 8 8" stroke-width="4.5"/>',
    grens: '<path d="M8 52h84" stroke-dasharray="9 8"/>' + ster(50, 27, 13) + '<path d="m38 68-5 14m20-14-5 14m20-14-5 14"/>',
    berg: '<path d="M6 80 36 34l14 18 12-20 32 48Z"/><path d="M10 58h14m52 0h14" stroke-dasharray="5 5"/>',
    wind: '<path d="M12 38h46a12 12 0 1 0-12-12M12 54h66a12 12 0 1 1-12 12M12 70h34"/>',
    vlaag: '<path d="M24 12v78M24 20l50 8v22l-50 8M42 23v32m16-29v26"/>',
    zonnetje: '<circle cx="50" cy="50" r="17"/><path d="M50 14v9m0 54v9M14 50h9m54 0h9M25 25l6 6m38 38 6 6M25 75l6-6m38-38 6-6"/>',
    wolk: WOLK,
    pijl: '<path d="M50 84V18M28 42l22-24 22 24" stroke-width="9"/>'
  };
  function svg(naam, hoek) {
    var draai = naam === "pijl" && ok(hoek) ? ' transform="rotate(' + hoek + ',50,50)"' : "";
    return '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><g' + draai + ">" + ICOON[naam] + "</g></svg>";
  }

  // ---------------------------------------------------------------- cijfers voor CSV, Excel en JSON
  var VELDEN = [["weergave", "Weergave"], ["plaats", "Plaats"], ["punt", "Punt of zone"], ["hoogte", "Hoogte (m)"], ["datum", "Datum"], ["dag", "Dag"], ["weerbeeld", "Weerbeeld"],
    ["tmin", "Minimumtemperatuur (°C)"], ["tmax", "Maximumtemperatuur (°C)"], ["gevoel", "Gevoelstemperatuur (°C)"], ["kans", "Neerslagkans ≥1 mm (%)"], ["neerslag", "Neerslag (mm)"], ["regen", "Waarvan regen (mm)"],
    ["sneeuw", "Verse sneeuw (cm)"], ["sneeuw_min", "Verse sneeuw laagste punt (cm)"], ["sneeuw_max", "Verse sneeuw hoogste punt (cm)"], ["sg_min", "Sneeuwvalgrens laagst (m)"], ["sg_max", "Sneeuwvalgrens hoogst (m)"],
    ["nul", "Nulgradenniveau 12 uur (m)"], ["richting", "Windrichting"], ["graden", "Windrichting (°)"], ["bft", "Wind (Bft)"], ["wind", "Wind (km/u)"], ["stoot", "Windstoten (km/u)"], ["zon", "Zonneschijn (uur)"], ["bewolking", "Bewolking (%)"], ["model", "Model"], ["volledig", "Dag volledig"]];
  function gegevens(doc, weergaven) {
    var uit = [];
    weergaven.forEach(function (v) {
      if (!heeft(doc, v)) return;
      var n = WEERGAVEN.find(function (w) { return w.id === v; }).naam;
      var bronnen = v === "gebied" ? doc.gebied.zones.map(function (z) { return { punt: ZONE[z.zone], hoogte: z.van + "–" + z.tot, dagen: z.dagen }; }) : [{ punt: doc[v].punt.naam, hoogte: doc[v].punt.hoogte, dagen: doc[v].dagen }];
      bronnen.forEach(function (b) {
        doc.dagen.forEach(function (d, i) {
          var x = b.dagen[i] || {}, w = x.wind || {}, s = x.sneeuw_spreiding || [], g = x.sneeuwgrens || [], z = v === "gebied" ? doc.gebied.dagen[i].nul : x.nul;
          uit.push({ weergave: n, plaats: doc.naam, punt: b.punt, hoogte: b.hoogte, datum: d.datum, dag: weekdag(d.datum), weerbeeld: WEER[x.symbool] || null, tmin: x.tmin, tmax: x.tmax, gevoel: x.gevoel, kans: d.kans, neerslag: x.neerslag, regen: x.regen,
            sneeuw: x.sneeuw, sneeuw_min: s[0], sneeuw_max: s[1], sg_min: x.sneeuwgrens_onder ? null : g[0], sg_max: g[1], nul: z && !z.onder_terrein ? z.middag : null, richting: w.richting, graden: w.graden, bft: w.bft, wind: w.kmh, stoot: x.stoot, zon: x.zon, bewolking: x.bewolking,
            model: x.model || (x.modellen || []).join(" + ") || null, volledig: b.dagen[i] && !x.onvolledig ? "ja" : "nee" });
        });
      });
    });
    return uit;
  }

  function sneeuwmetingen(doc) {
    var m = doc.metingen || {}, uit = [];
    if (m.dorp && m.dorp.sneeuw) uit.push({ waar: "Dorp", s: m.dorp.sneeuw });
    if (m.top && m.top.sneeuw) uit.push({ waar: "Dichtstbijzijnde bergmeting", s: m.top.sneeuw });
    (m.gebied || []).forEach(function (s) { if (!uit.some(function (u) { return u.s.naam === s.naam && u.s.hoogte === s.hoogte; })) uit.push({ waar: "Skigebied", s: s }); });
    return uit;
  }
  /* Sneeuwhoogte voor de landkaarten: alleen stations die echt bij het dorp of in het skigebied liggen.
     Geen station = geen getal; een modelwaarde komt hier nooit in de plaats van een meting. */
  function kaartSneeuw(doc) {
    var m = doc.metingen || {}, z = (doc.gebied && doc.gebied.zones) || [], lijst = (m.gebied || []).filter(function (s) { return ok(s.hs); });
    var dal = m.dorp && m.dorp.sneeuw && ok(m.dorp.sneeuw.hs) ? m.dorp.sneeuw : null;
    var laag = doc.dorp ? doc.dorp.punt.hoogte : z.length ? z[0].van : null;       // 'dal' mag niet halverwege de berg liggen
    if (!dal && laag !== null && lijst.length && Math.abs(lijst[0].hoogte - laag) <= 250) dal = lijst[0];
    var berg = m.top && m.top.sneeuw && ok(m.top.sneeuw.hs) ? m.top.sneeuw : null;
    var onder = dal ? dal.hoogte : doc.dorp ? doc.dorp.punt.hoogte : null;
    if (!berg && z.length > 1 && lijst.length) {
      var hoog = lijst[lijst.length - 1];
      if (hoog.hoogte >= z[1].van) berg = hoog;
    }
    if (berg && (berg === dal || (onder !== null && berg.hoogte - onder < 200))) berg = null;
    return { dal: dal, berg: berg };
  }
  function nieuw(s) {
    if (ok(s.hn24)) return { t: cm(s.hn24), s: "verse sneeuw, door de dienst opgegeven" };
    if (ok(s.hs_d24)) return { t: (s.hs_d24 >= 0 ? "+" : "−") + Math.round(Math.abs(s.hs_d24)) + " cm", s: "verandering sneeuwhoogte" };
    return { t: STREEP, s: null };
  }

  var kern = { WEERGAVEN: WEERGAVEN, LAND: LAND, WEER: WEER, ZONE: ZONE, NIVEAU: NIVEAU, PROBLEEM: PROBLEEM, TENDENS: TENDENS, HELLINGEN: HELLINGEN, HELLING: HELLING, GEEN_BERICHT: GEEN_BERICHT, REGIONAAL: REGIONAAL, VELDEN: VELDEN, ICOON: ICOON,
    tabel: tabel, lawineNu: lawineNu, grens: grens, dagdeel: dagdeel, volgorde: volgorde, reden: reden, hellingen: hellingen, svg: svg, gegevens: gegevens, sneeuwmetingen: sneeuwmetingen, kaartSneeuw: kaartSneeuw, nieuw: nieuw, heeft: heeft, tijd: tijd, run: run, sneeuwgrens: sneeuwgrens, nul: nul, cm: cm, mm: mm, graad: graad };
  if (typeof module === "object" && module.exports) { module.exports = kern; return; }

  // ================================================================ pagina
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s === null || s === undefined ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  function onthoud(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function url(u) { return /^https:\/\//.test(u || "") ? u : null; }
  var T = { doc: null, v: WEERGAVEN.some(function (w) { return w.id === onthoud("ws-niveau"); }) ? onthoud("ws-niveau") : "dorp", uit: onthoud("ws-uitgebreid") === "1" };

  function tabelHTML(t) {
    var h = '<table class="wsn-tabel"><caption class="wsn-vh">' + esc(t.titel + ", " + t.sub) + '</caption><thead><tr><td></td>' + t.kolommen.map(function (k) {
      return '<th scope="col"><span class="wsn-lang">' + esc(k.dag) + '</span><span class="wsn-kort" aria-hidden="true">' + esc(k.kort) + '</span><small><span class="wsn-lang">' + esc(k.dd) + '</span><span class="wsn-kort" aria-hidden="true">' + esc(k.ddkort) + "</span>" + (k.onvolledig ? " *" : "") + "</small></th>";
    }).join("") + "</tr></thead><tbody>";
    t.rijen.forEach(function (r) {
      h += '<tr class="wsn-r-' + r.key.split("-")[0] + '"><th scope="row">' + (r.icoon ? svg(r.icoon) : "") + "<span>" + esc(r.label) + (r.sub ? "<small>" + esc(r.sub) + "</small>" : "") + "</span></th>" + r.cellen.map(function (c) {
        var weerrij = r.key === "weer";
        return '<td class="' + (c.groot ? "groot " : "") + (c.accent ? "accent " : "") + (c.t === "droog" || c.t === STREEP ? "stil" : "") + '"' + (c.uitleg ? ' title="' + esc(c.uitleg) + '"' : "") + ">" +
          (c.icoon && (c.icoon !== "pijl" || ok(c.hoek)) ? '<span class="wsn-ic">' + svg(c.icoon, c.hoek) + "</span>" : "") +
          '<span class="' + (weerrij ? "wsn-weer" : "wsn-t") + '">' + esc(c.t) + (c.ster ? ' <i title="Meerdere nulgradenniveaus">' + c.ster + "</i>" : "") + (c.s ? "<small>" + esc(c.s) + "</small>" : "") + "</span></td>";
      }).join("") + "</tr>";
    });
    return h + "</tbody></table>";
  }

  function roos(a) {   // hellingen als windroos; noord boven
    var p = "";
    HELLINGEN.forEach(function (h, i) {
      var f = function (g) { var r = (g - 90) * Math.PI / 180; return (50 + 40 * Math.cos(r)).toFixed(1) + " " + (50 + 40 * Math.sin(r)).toFixed(1); };
      p += '<path d="M50 50L' + f(i * 45 - 22.5) + "A40 40 0 0 1 " + f(i * 45 + 22.5) + 'Z" fill="' + (a.indexOf(h) >= 0 ? "#f4f7ff" : "none") + '" stroke="#f4f7ff" stroke-width="2"/>';
    });
    return '<svg class="wsn-roos" viewBox="0 0 100 100" role="img" aria-label="Hellingen: ' + esc(hellingen(a)) + '">' + p + "</svg>";
  }
  function tegel(n) { return '<span class="wsn-niveau n' + (n || 0) + '">' + (n || "?") + "</span>"; }
  function regionaam(g) { var s = []; g.regios.forEach(function (r) { var n = r.naam || r.id; if (s.indexOf(n) < 0) s.push(n); }); return s.join(" · "); }
  function lawineGroep(g, tz, volgend) {
    var ns = volgorde(g.niveaus);
    var h = '<article class="wsn-bericht"><header><h4>' + esc(regionaam(g)) + '</h4><p>' + esc(g.dienst) + "</p></header>";
    if (ns.length) h += '<ul class="wsn-niveaus">' + ns.map(function (n) {
      var dd = dagdeel(n.dagdeel);
      return "<li>" + tegel(n.niveau) + "<span><b>" + (n.niveau ? n.niveau + (n.sub && n.sub !== "=" ? n.sub : "") + " · " + NIVEAU[n.niveau].naam : esc(reden(n.reden))) + "</b><small>" + esc(grens(n)) + (dd ? " · " + dd : "") + (n.hellingen ? " · " + esc(hellingen(n.hellingen)) : "") + "</small></span></li>";
    }).join("") + "</ul>"; else h += "<p>De dienst geeft in dit bericht geen gevarenniveau.</p>";
    var pr = g.problemen.filter(function (p) { return PROBLEEM[p.type]; });
    if (pr.length) h += '<ul class="wsn-problemen">' + pr.map(function (p) {
      var dd = dagdeel(p.dagdeel), hl = hellingen(p.hellingen);
      return "<li>" + (p.hellingen && p.hellingen.length ? roos(p.hellingen) : "") + "<span><b>" + esc(PROBLEEM[p.type]) + "</b><small>" + esc(grens(p)) + (hl ? " · " + esc(hl) : "") + (dd ? " · " + dd : "") + "</small></span></li>";
    }).join("") + "</ul>";
    if (g.tendens.length) h += "<p><b>Tendens volgens de dienst:</b> " + esc(g.tendens.map(function (t) { return TENDENS[t.richting]; }).join(", ")) + ".</p>";
    if (g.kop && !volgend) h += '<p class="wsn-kop" lang="' + esc(g.taal || "") + '">“' + esc(g.kop) + "”</p>";
    h += '<p class="wsn-klein">Geldig ' + esc(tijd(g.van, tz)) + " tot " + esc(tijd(g.tot, tz)) + (g.gepubliceerd ? " · gepubliceerd " + esc(tijd(g.gepubliceerd, tz)) : "") + "</p>";
    if (url(g.link)) h += '<p><a href="' + esc(g.link) + '" target="_blank" rel="noopener">Volledig bericht bij ' + esc(g.dienst) + " ↗</a></p>";
    return h + "</article>";
  }
  function lawineHTML(doc) {
    var L = lawineNu(doc.lawine), tz = doc.tijdzone, h = '<h3><span aria-hidden="true">⚠️</span> Actueel lawinegevaar</h3>';
    if (L.actueel.length) h += '<div class="wsn-berichten">' + L.actueel.map(function (g) { return lawineGroep(g, tz); }).join("") + "</div>";
    else {
      h += '<p class="wsn-geen">' + GEEN_BERICHT + "</p>";
      if (L.status === "geen-dienst") h += '<p class="wsn-klein">Voor dit gebied is geen officiële lawineregio bekend.</p>';
    }
    L.verlopen.forEach(function (g) {
      h += '<p class="wsn-klein">Het vorige bericht van ' + esc(g.dienst) + (g.regios.length ? " (" + esc(regionaam(g)) + ")" : "") + " liep af op " + esc(tijd(g.tot, tz)) + " en wordt daarom niet getoond." + (url(g.link) ? ' <a href="' + esc(g.link) + '" target="_blank" rel="noopener">Naar de dienst ↗</a>' : "") + "</p>";
    });
    if (L.volgend.length) h += '<details class="wsn-volgend"><summary>Al gepubliceerd: bericht vanaf ' + esc(tijd(L.volgend[0].van, tz)) + '</summary><div class="wsn-berichten">' + L.volgend.map(function (g) { return lawineGroep(g, tz, true); }).join("") + "</div></details>";
    return h + '<p class="wsn-klein">' + REGIONAAL + " Schaal: 1 gering, 2 matig, 3 aanzienlijk, 4 groot, 5 zeer groot.</p>";
  }

  function sneeuwHTML(doc) {
    var m = sneeuwmetingen(doc), h = "<h3>Actuele sneeuwhoogte</h3>";
    if (!m.length) return h + '<p class="wsn-geen">Geen actuele sneeuwmeting van een open meetnet in dit gebied.</p>';
    h += '<div class="wsn-scroll"><table class="wsn-metingen"><thead><tr><th scope="col">Meetpunt</th><th scope="col">Hoogte</th><th scope="col">Sneeuwhoogte</th><th scope="col">Laatste 24 uur</th><th scope="col">Gemeten</th></tr></thead><tbody>' + m.map(function (x) {
      var n = nieuw(x.s);
      return '<tr><th scope="row">' + esc(x.s.naam) + "<small>" + esc(x.waar) + " · " + esc(x.s.net) + (x.s.afstand_km >= 1 ? " · " + String(x.s.afstand_km).replace(".", ",") + " km" : "") + "</small></th><td>" + Math.round(x.s.hoogte) + " m</td><td><b>" + cm(x.s.hs) + "</b></td><td>" + n.t + (n.s ? "<small>" + n.s + "</small>" : "") + "</td><td>" + esc(tijd(x.s.tijd, doc.tijdzone)) + "<small>" + esc(x.s.methode || "") + "</small></td></tr>";
    }).join("") + "</tbody></table></div>";
    return h + '<p class="wsn-klein">Metingen van natuurlijk liggende sneeuw op het meetveld van officiële diensten; de laag op geprepareerde pistes (ook kunstsneeuw) kan sterk afwijken. Een gedaalde sneeuwhoogte kan ook inklinken of smelt zijn.</p>';
  }

  function bronnenHTML(doc) {
    var regels = [], v = T.v, tz = doc.tijdzone;
    var li = function (a, b) { regels.push("<dt>" + esc(a) + "</dt><dd>" + b + "</dd>"); };
    Object.keys(doc.runs).forEach(function (k) { li("Run " + k, esc(run(doc.runs[k]))); });
    var bron = v === "gebied" ? doc.gebied.zones[Math.floor(doc.gebied.zones.length / 2)].dagen : doc[v].dagen;
    li("Model per dag", doc.dagen.map(function (d, i) {
      var x = bron[i]; if (!x) return esc(weekdag(d.datum)) + ": geen volledige dag";
      var m = [x.model || x.modellen.join(" + ")];
      if (x.model_t) m.push("temperatuur " + x.model_t); if (x.model_wind) m.push("wind " + x.model_wind);
      return esc(weekdag(d.datum) + ": " + m.join(", ") + (x.aangevuld_uren ? " (laatste " + x.aangevuld_uren + " uur aangevuld met ECMWF)" : ""));
    }).join("<br>"));
    if (v !== "gebied") {
      var p = doc[v].punt, c = doc[v].correctie;
      li("Rekenpunt", esc(p.naam) + ", " + p.hoogte + " m (" + p.lat.toFixed(4) + "° N, " + p.lon.toFixed(4) + "° O); ECMWF-terrein hier " + p.modelhoogte_ecmwf + " m");
      if (c) li("Dorpscorrectie op ECMWF-dagen", "gemiddeld " + min(String(c.gemiddeld).replace(".", ",")) + " °C: verschil tussen de INCA-analyse (metingen, 1 km) en ECMWF per uur van de dag, laatste " + c.dagen + " dagen");
      if (doc[v].mch_punt) li("MeteoSwiss-punt", esc(doc[v].mch_punt.naam) + ", " + doc[v].mch_punt.hoogte + " m");
      var w = doc.metingen[v] && doc.metingen[v].weer;
      if (w) li("Meting in de buurt", esc(w.naam) + " (" + Math.round(w.hoogte) + " m, " + esc(w.net) + "): " + String(w.t).replace(".", ",").replace("-", "−") + " °C" + (ok(w.wind) ? ", wind " + Math.round(w.wind) + " km/u" : "") + " om " + esc(uur(w.tijd, tz)));
    } else {
      li("Rekenpunten", doc.gebied.zones.map(function (z) { return esc(ZONE[z.zone] + " " + z.van + "–" + z.tot + " m: " + z.punten.length + " punten (" + z.punten.map(function (q) { return q.hoogte; }).sort(function (a, b) { return a - b; }).join(", ") + " m)"); }).join("<br>"));
      li("Gebied", esc(doc.skigebied) + ", " + Math.round(doc.gebied.piste_km) + " km pistes, " + doc.gebied.liften + " liften (OpenSkiMap). De hoogtezones zijn de onderste, middelste en bovenste derde van de pistekilometers.");
      li("Zonewaarde", "mediaan van de punten; eronder het laagste en hoogste punt. Wind en windstoten: het hoogste punt.");
    }
    li("Temperatuur", "laagste en hoogste waarde van 0 tot 24 uur lokale tijd");
    li("Verse sneeuw", "neerslag × sneeuwaandeel (natteboltemperatuur) × sneeuw-waterverhouding volgens Kuchera; sneeuwval vóór inklinken");
    li("Sneeuwvalgrens", "alleen uren met neerslag; natteboltemperatuur rond 1 °C of de modelwaarde van C-LAEF");
    li("Nulgradenniveau", "uit het verticale temperatuurprofiel, apart van de sneeuwvalgrens");
    li("Niet getoond", "zicht: geen betrouwbare open bron voor alle punten. Zonneschijn alleen waar het model die levert.");
    if (v !== "gebied" && doc.verificatie && doc.verificatie[v]) li("Controle met metingen", esc(doc.verificatie[v]));
    (doc.opmerkingen || []).forEach(function (o) { li("Let op", esc(o)); });
    li("Bronvermelding", "ECMWF Open Data (CC BY 4.0) · GeoSphere Austria, C-LAEF, INCA en TAWES (CC BY 4.0) · MeteoSwiss · MET Norway (CC BY 4.0) · SLF · Lawinenwarndienst Tirol · Provincie Bolzano · Météo-France · EAWS-lawinediensten · OpenSkiMap / © OpenStreetMap-bijdragers (ODbL). Berekening per niveau: Weerlab.");
    return "<dl>" + regels.join("") + "</dl>";
  }

  function teken() {
    var doc = T.doc, vak = $("ws-niveau");
    if (!doc) return;
    var v = heeft(doc, T.v) ? T.v : "top";
    WEERGAVEN.forEach(function (w) { var b = $("wsn-" + w.id); b.setAttribute("aria-pressed", String(w.id === v)); b.disabled = !heeft(doc, w.id); b.title = b.disabled ? "Geen dorp bij dit gebied" : ""; });
    var bewaar = T.v; T.v = v;
    var t = tabel(doc, v, T.uit), p = v === "gebied" ? null : doc[v].punt, oud = (Date.now() - Date.parse(doc.gegenereerd)) / 36e5;
    $("ws-four-title").textContent = t.titel;
    $("wsn-sub").textContent = t.sub;
    $("wsn-info").innerHTML = "<b>" + esc(doc.skigebied) + "</b> · " + esc((doc.regio && doc.regio !== doc.skigebied ? doc.regio + ", " : "") + (LAND[doc.land] || doc.land)) + " · bijgewerkt " + esc(tijd(doc.gegenereerd)) + (oud > 4 ? ' <b class="stale">Let op: ' + Math.round(oud) + " uur oud.</b>" : "") +
      "<br>" + Object.keys(doc.runs).map(function (k) { return esc(k + " " + run(doc.runs[k])); }).join(" · ");
    $("wsn-tabel").innerHTML = tabelHTML(t);
    $("wsn-noten").innerHTML = t.noten.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("");
    $("wsn-meer").textContent = T.uit ? "Minder tonen" : "Uitgebreide tabel";
    $("wsn-meer").setAttribute("aria-expanded", String(T.uit));
    $("wsn-lawine").innerHTML = lawineHTML(doc);
    $("wsn-sneeuw").innerHTML = sneeuwHTML(doc);
    $("wsn-bronnen").innerHTML = bronnenHTML(doc);
    vak.dataset.weergave = v;
    T.v = bewaar; T.getoond = v;
  }

  function init() {
    if (T.klaar) return;
    T.klaar = true;
    WEERGAVEN.forEach(function (w) { $("wsn-" + w.id).addEventListener("click", function () { T.v = w.id; onthoud("ws-niveau", w.id); teken(); }); });
    $("wsn-meer").addEventListener("click", function () { T.uit = !T.uit; onthoud("ws-uitgebreid", T.uit ? "1" : "0"); teken(); });
    $("wsn-download").addEventListener("click", function () {
      var k = this; k.disabled = true;
      (root.WSExport ? Promise.resolve() : new Promise(function (ja, nee) {
        var s = document.createElement("script"); s.src = "wintersport-export.js?v=20261218"; s.onload = ja; s.onerror = nee; document.head.append(s);
      })).then(function () { root.WSExport.open(T.doc, T.getoond, T.uit); }).catch(function () { $("ws-four-status").textContent = "Downloadvenster kon niet laden. Probeer het opnieuw."; }).finally(function () { k.disabled = false; });
    });
  }

  root.WSNiveau = Object.assign(kern, {
    toon: function (doc) {
      if (!doc || doc.schema !== 1 || !Array.isArray(doc.dagen) || !doc.gebied) throw new Error("ongeldige niveaudata");
      init(); T.doc = doc; $("ws-fourday").classList.add("wsn-aan"); $("ws-niveau-balk").hidden = false; $("ws-niveau").hidden = false; teken();
    },
    verberg: function () { T.doc = null; $("ws-fourday").classList.remove("wsn-aan"); $("ws-niveau-balk").hidden = true; $("ws-niveau").hidden = true; $("wsn-sub").textContent = ""; },
    plaats: function (id) { return id === undefined ? onthoud("ws-plaats") : onthoud("ws-plaats", id); }
  });
  setInterval(function () { if (T.doc) $("wsn-lawine").innerHTML = lawineHTML(T.doc); }, 300000);   // geldigheid bewaken
})(typeof window === "undefined" ? globalThis : window);
