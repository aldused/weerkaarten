"use strict";
const test = require("node:test"), assert = require("node:assert"), N = require("../wintersport-niveaus.js"), X = require("../wintersport-export.js");

const wind = { kmh: 30, bft: 5, graden: 315, richting: "NW", tijd: "2026-12-18T10:00Z" };
const dag = (o) => Object.assign({ model: "C-LAEF 1 km", tmin: -3.4, tmax: 1.2, gevoel: -8, neerslag: 5, regen: 0, sneeuw: 6, sneeuwgrens: [900, 1200], sneeuwgrens_onder: false, nul: { middag: 1480, onder_terrein: false, min: 1200, min_onder: false, max: 1700, meerdere: false }, wind, stoot: 60, zon: null, bewolking: 80, symbool: "sneeuw", aangevuld_uren: 0, onvolledig: false }, o);
const zone = (z, van, tot, o) => ({ zone: z, van, tot, punten: [{ hoogte: van, lat: 47, lon: 12 }], dagen: [0, 1, 2, 3].map(() => Object.assign(dag(o), { punten: 2, tmin_spreiding: [-5, -2], tmax_spreiding: [0, 2], sneeuw_spreiding: [2, 12], modellen: ["C-LAEF 1 km"] })) });
const bericht = (o) => Object.assign({ max: 3, niveaus: [{ niveau: 2, boven: null, onder: 1800, dagdeel: "all_day", hellingen: null, sub: null }, { niveau: 3, boven: 1800, onder: null, dagdeel: "all_day", hellingen: null, sub: null }], problemen: [{ type: "wind_slab", hellingen: ["N", "NE"], boven: 1800, onder: null, dagdeel: "all_day" }], tendens: [], dienst: "Dienst A", regios: [{ id: "AT-1", naam: "Regio" }], van: "2026-12-17T16:00Z", tot: "2026-12-18T16:00Z", link: "https://voorbeeld.test/", kop: null }, o);
const doc = (o) => Object.assign({ schema: 1, gegenereerd: "2026-12-17T16:10Z", id: "x", naam: "Kitzbühel", land: "AT", regio: "Tirol", tijdzone: "Europe/Vienna", skigebied: "KitzSki", runs: { ECMWF: "2026-12-17T00:00Z" },
  dagen: ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"].map((d) => ({ datum: d, kans: 80 })),
  dorp: { punt: { naam: "Kitzbühel", hoogte: 764 }, dagen: [dag(), dag({ neerslag: 0, sneeuw: 0, sneeuwgrens: null }), dag({ tmin: null, tmax: null, sneeuw: null, onvolledig: true }), null] },
  top: { punt: { naam: "Top", hoogte: 1992 }, dagen: [dag(), dag(), dag(), dag()] },
  gebied: { zones: [zone("onder", 762, 1350, { sneeuw: 0, regen: 5 }), zone("midden", 1350, 1650), zone("boven", 1650, 1992)], dagen: [0, 1, 2, 3].map(() => ({ symbool: "sneeuw", nul: null, sneeuwgrens: [900, 1200], sneeuwgrens_onder: false })), toelichting: [] },
  metingen: { dorp: null, top: null, gebied: [] }, lawine: { status: "ok", groepen: [bericht()], volgend: [], verlopen: [], zonder: [] } }, o);
const rij = (t, k) => t.rijen.find((r) => r.key === k).cellen;

test("ontbrekende waarden worden een streep, nooit nul", () => {
  const t = N.tabel(doc(), "dorp", true);
  assert.equal(rij(t, "temp")[2].t, "—"); assert.equal(rij(t, "sneeuw")[2].t, "—"); assert.equal(rij(t, "wind")[3].t, "—");
  assert.ok(t.kolommen[2].onvolledig && t.kolommen[3].onvolledig);
  assert.ok(!/NaN|undefined/.test(JSON.stringify(t)));
});
test("geen sneeuwvalgrens bij droog weer", () => {
  const t = N.tabel(doc(), "dorp", false);
  assert.equal(rij(t, "sneeuwgrens")[0].t, "900–1200\u00a0m"); assert.equal(rij(t, "sneeuwgrens")[1].t, "droog");
  assert.equal(N.sneeuwgrens({ sneeuwgrens: [1250, 1450], sneeuwgrens_onder: true }), "onder 1450\u00a0m");
});
test("windpijl wijst waarheen de wind waait", () => { assert.equal(rij(N.tabel(doc(), "top", false), "wind")[0].hoek, 135); });
test("nulgraden onder het modelterrein krijgt 'onder'", () => { assert.equal(N.nul({ middag: 1276, onder_terrein: true }), "onder 1300\u00a0m"); assert.equal(N.nul(null), "—"); });
test("drie hoogtezones, geen enkel gemiddelde", () => {
  const t = N.tabel(doc(), "gebied", false);
  assert.equal(t.rijen.filter((r) => r.key.startsWith("temp-")).length, 3); assert.equal(t.rijen.filter((r) => r.key.startsWith("sneeuw-")).length, 3);
  assert.equal(rij(t, "sneeuw-boven")[0].s, "2–12 cm");
});
test("minteken en afronding rond nul", () => { assert.equal(N.graad(-0.4), "0°"); assert.equal(N.graad(-3.6), "−4°"); assert.equal(N.cm(0.3), "<1 cm"); assert.equal(N.cm(0), "0 cm"); });

test("verlopen lawinebericht wordt niet als actueel getoond", () => {
  const L = N.lawineNu(doc().lawine, Date.parse("2026-12-18T16:00Z"));
  assert.equal(L.actueel.length, 0); assert.equal(L.verlopen.length, 1);
});
test("volgend bericht neemt het over zodra het ingaat, alleen voor dezelfde dienst en regio", () => {
  const v = bericht({ van: "2026-12-18T16:00Z", tot: "2026-12-19T16:00Z", max: 4 }), b = bericht({ dienst: "Dienst B", regios: [{ id: "AT-2" }], tot: "2026-12-19T16:00Z" });
  const law = { status: "ok", groepen: [bericht(), b], volgend: [v], verlopen: [] };
  assert.equal(N.lawineNu(law, Date.parse("2026-12-18T10:00Z")).volgend.length, 1);
  const L = N.lawineNu(law, Date.parse("2026-12-18T17:00Z"));
  assert.deepEqual(L.actueel.map((g) => g.dienst).sort(), ["Dienst A", "Dienst B"]); assert.equal(L.verlopen.length, 0);
});
test("geen bericht: geen niveau, ook niet 1", () => {
  for (const law of [undefined, { status: "storing", groepen: [], volgend: [], verlopen: [] }]) assert.equal(N.lawineNu(law).actueel.length, 0);
  const r = X.rijenLawine(doc({ lawine: { status: "geen", groepen: [], volgend: [], verlopen: [] } })).rijen;
  assert.equal(r[0][0], "Geen actueel officieel lawinebericht beschikbaar. Raadpleeg de lokale lawinedienst."); assert.equal(r[0][2], null);
});
test("hoogste hoogteband eerst", () => { assert.deepEqual(N.volgorde(bericht().niveaus).map((n) => n.niveau), [3, 2]); });

test("bestandsnamen", () => {
  assert.equal(X.bestandsnaam(doc(), "dorp", "png"), "Weerlab_Kitzbuhel_Dorp_2026-12-17.png");
  assert.equal(X.bestandsnaam(doc(), "gebied", "png"), "Weerlab_Kitzski_Skigebied_2026-12-17.png");
  assert.equal(X.bestandsnaam(doc(), "lawine", "pdf"), "Weerlab_Kitzski_Lawinebericht_2026-12-17.pdf");
});
test("csv: puntkomma, decimale komma, lege cel bij ontbrekend", async () => {
  const b = await X.maak(doc(), "alle", "csv", {}), s = new TextDecoder("utf-8", { ignoreBOM: true }).decode(b.data), l = s.trim().split("\r\n");
  assert.equal(s.charCodeAt(0), 0xfeff); assert.equal(l.length, 1 + 4 + 4 + 12); assert.ok(l[1].includes(";-3,4;1,2;")); assert.ok(l[3].includes(";;;"));
  assert.ok(new Set(l.map((x) => x.split(";").length)).size === 1);
});
test("json en excel bevatten alle weergaven", async () => {
  const j = JSON.parse(new TextDecoder().decode((await X.maak(doc(), "alle", "json", { lawine: true })).data));
  assert.ok(j.dorp && j.top && j.gebied && j.lawine.let_op);
  const x = await X.maak(doc(), "alle", "xlsx", { lawine: true }); assert.equal(String.fromCharCode(x.data[0], x.data[1]), "PK");
});

test("landkaart: alleen stations bij dorp of in het gebied, nooit een modelgetal", () => {
  const st = (naam, hoogte, hs) => ({ naam, hoogte, hs, tijd: "2026-12-18T16:00Z" });
  const zones = [{ van: 1400, tot: 1900 }, { van: 1900, tot: 2400 }, { van: 2400, tot: 2900 }];
  const doc = (m, dorp = 1440) => ({ dorp: { punt: { hoogte: dorp } }, gebied: { zones }, metingen: m });
  let k = N.kaartSneeuw(doc({ dorp: { sneeuw: st("Dorp", 1440, 36) }, top: { sneeuw: null }, gebied: [st("Dorp", 1440, 36), st("Gütsch", 2209, 64)] }));
  assert.deepStrictEqual([k.dal.naam, k.berg.naam], ["Dorp", "Gütsch"]);
  k = N.kaartSneeuw(doc({ dorp: { sneeuw: null }, top: { sneeuw: null }, gebied: [st("Hoog", 2209, 64)] }));
  assert.deepStrictEqual([k.dal, k.berg.naam], [null, "Hoog"]);
  k = N.kaartSneeuw(doc({ dorp: { sneeuw: st("Dorp", 1440, 0) }, top: { sneeuw: st("Net erboven", 1560, 5) }, gebied: [] }));
  assert.deepStrictEqual([k.dal.hs, k.berg], [0, null]);
  k = N.kaartSneeuw(doc({ dorp: { sneeuw: null }, top: { sneeuw: null }, gebied: [st("Halverwege", 1750, 30), st("Hoog", 2500, 90)] }));
  assert.deepStrictEqual([k.dal, k.berg.naam], [null, "Hoog"]);
  k = N.kaartSneeuw(doc({ dorp: { sneeuw: null }, top: { sneeuw: null }, gebied: [st("Buurdorp", 1500, 20)] }));
  assert.deepStrictEqual([k.dal.naam, k.berg], ["Buurdorp", null]);
  k = N.kaartSneeuw(doc({ dorp: null, top: null, gebied: [] }));
  assert.deepStrictEqual(k, { dal: null, berg: null });
  assert.deepStrictEqual(N.kaartSneeuw({}), { dal: null, berg: null });
});
