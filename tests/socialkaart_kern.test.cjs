// node --test tests/socialkaart_kern.test.cjs
// Fixtures = Speciale MOS/MIX van 26-12-2026 08:25 (ingekort). De verwachte waarden zijn op die ochtend
// afgelezen van de bestaande kaarten Weerbeeld / Minimum / Wind · dagdelen op speciale_mosmix.html.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const K = require('../socialkaart/kern.js');
const fx = n => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/socialkaart', n + '.json'), 'utf8'));
const bronnen = () => ({ tx: fx('wgt_tx_dagen'), nacht: fx('wgt_nachten'), wind: fx('wgt_wind'), dwd: fx('mosmix_nl') });
const NU = Date.parse('2026-12-26T09:15:00+01:00');
const rij = (b, f) => K.LOCATIES.map(L => { const w = b.frames[f].waarden[L.id]; return [w.sym, w.temp, w.richting, w.bft, w.graden]; });

test('zes plaatsen komen per dagdeel overeen met de bestaande Speciale MOS/MIX-kaarten', () => {
  const b = K.bouwBasis(bronnen(), NU);
  assert.equal(b.datum, '2026-12-26'); assert.deepEqual(b.meldingen, []);
  //            Groningen                     Den Helder                    Twente                    De Bilt                       Vlissingen                    Maastricht
  assert.deepEqual(rij(b, 'vandaag'), [['lichte-regen', 11, 'ZW', 4, 208], ['lichte-regen', 11, 'ZW', 6, 213], ['bewolkt', 11, 'Z', 4, 197], ['lichte-regen', 11, 'ZW', 4, 211], ['lichte-regen', 11, 'ZW', 5, 204], ['bewolkt', 11, 'ZW', 4, 213]]);
  assert.deepEqual(rij(b, 'vannacht').map(r => [r[1], r[3], r[4]]), [[4, 4, 213], [6, 5, 228], [4, 4, 202], [5, 4, 219], [6, 5, 229], [5, 4, 214]]);
  assert.deepEqual(rij(b, 'morgen'), [['buien', 9, 'ZW', 4, 238], ['buien', 11, 'W', 5, 268], ['buien', 9, 'ZW', 3, 226], ['buien', 10, 'ZW', 3, 242], ['buien', 10, 'W', 4, 255], ['buien', 9, 'ZW', 3, 229]]);
});

test('kaartposities zijn de stationscoördinaten uit de bron', () => {
  const st = fx('mosmix_nl').stations;
  for (const L of K.LOCATIES) assert.deepEqual([L.lon, L.lat], st[L.dwd], L.naam);
});

test('dagdeeltitels en datum in Europe/Amsterdam', () => {
  const b = K.bouwBasis(bronnen(), NU);
  assert.deepEqual([b.frames.vandaag.titel, b.frames.vandaag.ondertitel, b.frames.vandaag.datum], ['Vandaag', 'zaterdag', '26 december 2026']);
  assert.deepEqual([b.frames.vannacht.titel, b.frames.vannacht.ondertitel, b.frames.vannacht.datum], ['Vannacht', 'zaterdag op zondag', '26–27 december 2026']);
  assert.deepEqual([b.frames.morgen.titel, b.frames.morgen.ondertitel, b.frames.morgen.datum], ['Morgen', 'zondag', '27 december 2026']);
  assert.equal(b.uitgifte.label, '26-12 08:25');
});

test('overgang over middernacht: 23:59 hoort bij zaterdag, 00:01 bij zondag', () => {
  const voor = K.bouwBasis(bronnen(), Date.parse('2026-12-26T23:59:00+01:00'));
  assert.equal(voor.datum, '2026-12-26'); assert.equal(voor.frames.vannacht.ondertitel, 'zaterdag op zondag'); assert.equal(voor.nachtelijk, false);
  const na = K.bouwBasis(bronnen(), Date.parse('2026-12-27T00:01:00+01:00'));
  assert.equal(na.datum, '2026-12-27'); assert.equal(na.nachtelijk, true);
  assert.deepEqual([na.frames.vandaag.dag, na.frames.vannacht.dag, na.frames.morgen.dag], ['2026-12-27', '2026-12-27', '2026-12-28']);
  assert.equal(na.frames.vannacht.ondertitel, 'zondag op maandag');
  // 'Vandaag' na middernacht = de waarden die om 23:59 nog 'Morgen' waren
  assert.deepEqual(rij(na, 'vandaag'), rij(voor, 'morgen'));
  // nachtminimum zondag→maandag uit de nacht met label 27-12, niet de lopende nacht
  assert.deepEqual(rij(na, 'vannacht').map(r => r[1]), [6, 7, 6, 7, 7, 6]);
  // 23:00 UTC = 00:00 Nederlandse tijd: het dagdeel 'nacht' dat dan begint hoort bij de nacht van zaterdag op zondag
  const w = fx('wgt_wind'); for (const p of w.perioden) if (p.dagdeel === 'avond' && p.start.startsWith('2026-12-26')) for (const id of Object.keys(p.waarden)) p.waarden[id].bft = 1;
  const nacht = K.bouwBasis({ ...bronnen(), wind: w }, NU);
  assert.deepEqual(rij(nacht, 'vannacht').map(r => [r[3], r[4]]), [[4, 246], [5, 271], [4, 238], [3, 249], [5, 265], [4, 239]]);
});

test('jaarwisseling en zomertijd', () => {
  assert.equal(K.localDay(Date.parse('2026-12-31T23:30:00Z')), '2027-01-01');
  assert.equal(K.plusDag('2026-12-31'), '2027-01-01');
  assert.equal(K.localDay(Date.parse('2026-06-30T22:30:00Z')), '2026-07-01');
  assert.equal(K.parseTijd('2026-12-26T08:33'), Date.parse('2026-12-26T07:33:00Z'));
  assert.equal(K.parseTijd('2026-07-01T08:33'), Date.parse('2026-07-01T06:33:00Z'));
});

test('windpijl wijst waar de wind heen waait; windstil zonder pijl', () => {
  assert.equal(K.kompas8(225), 'ZW'); assert.equal(K.pijlHoek(225), 45);   // uit ZW → naar NO
  assert.equal(K.pijlHoek(0), 180); assert.equal(K.pijlHoek(270), 90); assert.equal(K.pijlHoek(90), 270);
  assert.equal(K.kompas8(350), 'N'); assert.equal(K.kompas8(22), 'N'); assert.equal(K.kompas8(23), 'NO');
  assert.equal(K.windTekst({ bft: 4, richting: 'ZW' }), 'ZW 4 Bft');
  assert.equal(K.windTekst({ bft: 0, richting: null }), 'Windstil');
  const w = fx('wgt_wind'); for (const p of w.perioden) p.waarden['260'].bft = 0;
  const b = K.bouwBasis({ ...bronnen(), wind: w }, NU), e = K.effectief(b, {}, 'vandaag', 'debilt');
  assert.deepEqual([e.bft, e.richting, e.graden, e.ontbreekt], [0, null, null, []]);
  // handmatige richting: pijl volgt de gekozen kompasrichting
  const h = K.effectief(K.bouwBasis(bronnen(), NU), { vandaag: { debilt: { richting: 'NO' } } }, 'vandaag', 'debilt');
  assert.deepEqual([h.richting, h.graden, K.pijlHoek(h.graden)], ['NO', 45, 225]);
});

test('ontbrekende waarden blijven leeg en worden gemeld', () => {
  const br = bronnen();
  delete br.wind.stations['260'];                       // De Bilt uit Wind-MOS
  delete br.dwd.data['2026-12-26'].Neff.Maastricht; delete br.dwd.data['2026-12-26'].RR.Maastricht;
  br.tx.dagen = br.tx.dagen.filter(d => d.label !== '2026-12-27');   // geen maximum voor morgen
  const b = K.bouwBasis(br, NU);
  assert.deepEqual(b.frames.vandaag.waarden.debilt.ontbreekt, ['wind']); assert.equal(b.frames.vandaag.waarden.debilt.bft, null);
  assert.equal(b.frames.vandaag.waarden.maastricht.sym, null);
  assert.equal(b.frames.vannacht.waarden.maastricht.sym, null);        // bewolking ontbreekt: niet 'half bewolkt' aannemen zoals weerCode doet
  for (const L of K.LOCATIES) assert.equal(b.frames.morgen.waarden[L.id].temp, null);
  const mist = K.ontbrekend(b, {}, K.REEKSEN[3]).map(m => m.tekst);
  assert.ok(mist.includes('Vandaag · De Bilt: windkracht')); assert.ok(mist.includes('Vandaag · Maastricht: symbool')); assert.ok(mist.includes('Morgen · Twente: temperatuur'));
  assert.equal(K.ontbrekend(b, {}, K.REEKSEN[1]).length, 2);
  assert.equal(K.ontbrekend(b, {}, K.REEKSEN[2]).length, 4);   // + wind De Bilt en symbool Maastricht in de nacht
  // handmatig invullen haalt de melding weg
  assert.equal(K.ontbrekend(b, { vandaag: { debilt: { bft: 4, richting: 'ZW' }, maastricht: { sym: 'bewolkt' } } }, K.REEKSEN[1]).length, 0);
});

test('ontbrekend bestand en verouderde uitgifte', () => {
  const b = K.bouwBasis({ ...bronnen(), wind: null, fouten: { wind: 'HTTP 404' } }, NU);
  assert.ok(b.meldingen.some(m => m.soort === 'fout' && /Wind-MOS.*HTTP 404/.test(m.tekst)));
  for (const f of K.FRAMES) for (const L of K.LOCATIES) assert.equal(b.frames[f].waarden[L.id].bft, null);
  const oud = K.bouwBasis(bronnen(), NU + 30 * 36e5);
  assert.equal(oud.meldingen.filter(m => m.soort === 'verouderd').length, 4);
  assert.equal(K.bouwBasis(bronnen(), NU + 3 * 36e5).meldingen.length, 0);
  // drie dagen later staat 'vandaag' niet meer in het bestand: leeg, niet de oude waarde
  const later = K.bouwBasis(bronnen(), NU + 5 * 864e5);
  for (const L of K.LOCATIES) assert.deepEqual([later.frames.vandaag.waarden[L.id].temp, later.frames.vandaag.waarden[L.id].sym], [null, null]);
});

test('handmatige wijziging en terugzetten naar MOS/MIX', () => {
  const b = K.bouwBasis(bronnen(), NU), o = { vandaag: { debilt: { temp: 12, sym: 'regen' } } };
  const e = K.effectief(b, o, 'vandaag', 'debilt');
  assert.deepEqual([e.temp, e.sym, e.bft, e.aangepast], [12, 'regen', 4, { temp: true, sym: true }]);
  delete o.vandaag.debilt.temp;
  const t = K.effectief(b, o, 'vandaag', 'debilt');
  assert.deepEqual([t.temp, t.aangepast], [11, { sym: true }]);
  assert.deepEqual(K.effectief(b, {}, 'vandaag', 'debilt').aangepast, {});
  assert.equal(K.effectief(b, o, 'morgen', 'debilt').sym, 'buien');   // andere kaart ongemoeid
});

test('verschillen met een nieuwe uitgifte', () => {
  const a = K.bouwBasis(bronnen(), NU), br = bronnen();
  br.tx.gemaakt_utc = '2026-12-26T08:17:32+00:00';
  for (const p of br.wind.perioden) if (p.dagdeel === 'middag' && p.start.startsWith('2026-12-26')) p.waarden['235'].bft = 7;
  const n = K.bouwBasis(br, NU + 36e5);
  assert.notEqual(a.uitgifte.key, n.uitgifte.key);
  assert.deepEqual(K.verschillen(a, n).map(v => v.tekst), ['Vandaag · Den Helder · windkracht: 6 Bft → 7 Bft']);
  assert.deepEqual(K.verschillen(a, a), []);
});

test('symboolkeuze volgt weerCode van het Weerbeeld', () => {
  const dag = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { X: v }]));
  const s = (o, rr) => K.symboolUit(K.weerCode(dag(o), 'X', rr));
  assert.equal(s({ Neff: 5, RR: 0 }), 'zonnig'); assert.equal(s({ Neff: 30, RR: 0 }), 'licht-bewolkt'); assert.equal(s({ Neff: 60, RR: 0 }), 'half-bewolkt'); assert.equal(s({ Neff: 90, RR: 0 }), 'bewolkt');
  assert.equal(s({ Neff: 95, RR: 1 }), 'lichte-regen'); assert.equal(s({ Neff: 95, RR: 4 }), 'regen'); assert.equal(s({ Neff: 95, RR: 20 }), 'zware-regen');
  assert.equal(s({ Neff: 60, RR: 3, wwCh: 80 }), 'buien'); assert.equal(s({ Neff: 95, RR: 0, wwM: 70 }), 'mist'); assert.equal(s({ Neff: 95, RR: 3, wwT: 40 }), 'onweer');
  assert.equal(s({ Neff: 95, RR: 0, Sad: 2 }), 'sneeuw'); assert.equal(s({ Neff: 60, RR: 0, Sad: 2, wwCh: 80 }), 'sneeuwbuien'); assert.equal(s({ Neff: 95, RR: 2, Sad: 1 }), 'natte-sneeuw');
  assert.equal(s({ Neff: 95, RR: 5, RR_N: 0 }, 'RR_N'), 'bewolkt');    // nacht droog, dag nat
  assert.equal(s({}), null);
});

test('temperatuur in hele graden, geen -0', () => {
  assert.equal(K.heleGraad(10.5), 11); assert.equal(K.heleGraad(-0.4), 0); assert.ok(Object.is(K.heleGraad(-0.4), 0)); assert.equal(K.heleGraad(-0.6), -1); assert.equal(K.heleGraad(NaN), null);
});

test('bestandsnamen', () => {
  assert.equal(K.bestandsnaam(K.REEKSEN[3], '2026-12-26', '1x1', 'gif'), 'weerlab-vandaag-vannacht-morgen-2026-12-26-1080x1080.gif');
  assert.equal(K.bestandsnaam(K.REEKSEN[2], '2026-12-26', '16x9', 'mp4'), 'weerlab-vandaag-vannacht-2026-12-26-1600x900.mp4');
  assert.equal(K.bestandsnaam(K.REEKSEN[1], '2026-12-26', '4x5', 'png'), 'weerlab-vandaag-2026-12-26-1080x1350.png');
  assert.equal(K.bestandsnaam(K.REEKSEN[3], '2026-12-26', '4x5', 'png', 'vannacht'), 'weerlab-vannacht-2026-12-26-1080x1350.png');
});
