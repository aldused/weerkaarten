/* Weerkaart voor socials · editor, animatie, concepten en export. */
'use strict';
(function () {
const K = window.SocialKern, Kaart = window.SocialKaart;
const $ = id => document.getElementById(id);
const el = (tag, cls, tekst) => { const n = document.createElement(tag); if (cls) n.className = cls; if (tekst != null) n.textContent = tekst; return n; };
const kopie = o => JSON.parse(JSON.stringify(o));

const Q = new URLSearchParams(location.search);
const LOKAAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || Q.has('localData');
const WGT = LOKAAL ? 'wgt/' : 'https://data.weerlab.nl/';
const DATA = LOKAAL ? '' : 'https://data.weerlab.nl/';
// Alleen lokaal: ?nu=2026-12-27T00:30:00+01:00 om de overgang over middernacht na te lopen.
const NU_TEST = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && Q.get('nu') ? Date.parse(Q.get('nu')) : NaN;
const nu = () => Number.isFinite(NU_TEST) ? NU_TEST : Date.now();

const OPSLAG = { werk: 'weerlab_socialkaart_werk', lijst: 'weerlab_socialkaart_concepten', logos: 'weerlab_socialkaart_logos' };
const MAX_CONCEPTEN = 60, FPS = 25;
const lees = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
function schrijf(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { status('Opslaan in deze browser lukt niet: ' + e.message); return false; } }

const S = { concept: null, live: null, frame: 'vandaag', loc: null, speelt: true, geo: null, logoImg: null, timer: null, bezig: false, blokken: {}, genegeerd: null };
const STANDAARD = () => ({ reeks: 3, duur: 2.5, formaat: '4x5', namen: true, logo: 'woordmerk', logoHash: null, offsets: {} });

// ── Concept ────────────────────────────────────────────────────────────────
function nieuwConcept(basis, inst) {
  return { id: null, opgeslagen: null, basis: kopie(basis), overrides: {}, titels: {}, inst: inst ? { ...kopie(inst), offsets: kopie(inst.offsets || {}) } : STANDAARD() };
}
const frames = () => K.REEKSEN[S.concept.inst.reeks];
function frameData(f) {
  const b = S.concept.basis.frames[f], t = S.concept.titels[f] || {};
  return { titel: t.titel != null ? t.titel : b.titel, ondertitel: t.ondertitel != null ? t.ondertitel : b.ondertitel, datum: b.datum, nacht: b.nacht };
}
function waarden(f) { const u = {}; for (const L of K.LOCATIES) u[L.id] = K.effectief(S.concept.basis, S.concept.overrides, f, L.id); return u; }
function aantalAangepast(f) {
  let n = 0; const o = S.concept.overrides[f] || {};
  for (const loc of Object.keys(o)) n += Object.keys(o[loc]).length;
  const t = S.concept.titels[f]; if (t) n += Object.keys(t).length;
  return n;
}
function bewaarWerk() { schrijf(OPSLAG.werk, S.concept); }
function gewijzigd() { bewaarWerk(); tekenAlles(); }

// ── Tekenen ────────────────────────────────────────────────────────────────
const COORDS = Object.fromEntries(K.LOCATIES.map(L => [L.id, [L.lon, L.lat]]));
function tekenFrame(canvas, f, formaat) {
  const c = S.concept;
  return Kaart.teken(canvas, {
    formaat: formaat || c.inst.formaat, geo: S.geo, frame: frameData(f), waarden: waarden(f), coords: COORDS, offsets: c.inst.offsets, namen: c.inst.namen,
    logo: { modus: c.inst.logo === 'beeld' && !S.logoImg ? 'geen' : c.inst.logo, img: S.logoImg },
    bron: 'Speciale MOS/MIX · uitgifte ' + c.basis.uitgifte.label,
  });
}
function tekenPreview() {
  if (!S.concept || !S.geo) return;
  const r = tekenFrame($('preview'), S.frame);
  S.blokken = r.blokken;
  const F = K.FORMATEN[S.concept.inst.formaat], hit = $('hit');
  hit.replaceChildren();
  for (const L of K.LOCATIES) {
    const b = r.blokken[L.id]; if (!b) continue;
    const k = el('button'); k.type = 'button'; k.title = L.naam + ' bewerken'; k.setAttribute('aria-label', L.naam + ' bewerken');
    k.style.cssText = `left:${b.x / F.w * 100}%;top:${b.y / F.h * 100}%;width:${b.w / F.w * 100}%;height:${b.h / F.h * 100}%`;
    if (S.loc === L.id) k.setAttribute('aria-current', 'true');
    k.addEventListener('click', () => { pauzeer(); S.loc = S.loc === L.id ? null : L.id; tekenPreview(); markeerRij(); });
    hit.appendChild(k);
  }
  const fs = frames();
  $('teller').textContent = 'Beeld ' + (fs.indexOf(S.frame) + 1) + ' van ' + fs.length;
  for (const t of $('thumbs').children) t.setAttribute('aria-selected', String(t.dataset.frame === S.frame));
}
const schets = document.createElement('canvas');
function tekenThumbs() {
  const box = $('thumbs'), fs = frames(), F = K.FORMATEN[S.concept.inst.formaat];
  box.replaceChildren();
  for (const f of fs) {
    const knop = el('button', 'sk-thumb'); knop.type = 'button'; knop.dataset.frame = f; knop.setAttribute('role', 'tab'); knop.setAttribute('aria-selected', String(f === S.frame));
    const c = document.createElement('canvas'); c.height = 240; c.width = Math.round(240 * F.w / F.h);
    tekenFrame(schets, f);
    const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(schets, 0, 0, c.width, c.height);
    const n = aantalAangepast(f), label = el('span', null, S.concept.basis.frames[f].titel);
    if (n) { const p = el('span', 'punt', ' ● ' + n + ' aangepast'); label.appendChild(p); }
    knop.append(c, label);
    knop.addEventListener('click', () => { pauzeer(); toonFrame(f); });
    box.appendChild(knop);
  }
}
function tekenTeksten() {
  const box = $('berichten'), c = S.concept;
  box.replaceChildren();
  c.teksten ||= {};
  for (const f of ['samen', ...frames()]) {
    const samen = f === 'samen';
    // De redactionele briefing ververst onafhankelijk van de gekozen modeluitgifte.
    const briefing = c.basis.datum === S.live?.datum ? S.live.briefing : null;
    const frame = samen ? {titel:'Vandaag, vannacht en morgen'} : c.basis.frames[f];
    const voorstel = samen ? K.doorlopend(c.basis.frames, waarden, briefing) : K.bericht(frame, waarden(f));
    const vak = el('div', 'sk-bericht'), balk = el('div', 'sk-export');
    const invoer = el('textarea'), kopieer = el('button','sk-knop primair',samen ? 'Kopieer heel bericht' : 'Kopieer tekst');
    const herstel = el('button','sk-knop stil','Gebruik voorstel');
    const info = el('span','sk-noot');
    info.setAttribute('role','status');
    invoer.setAttribute('aria-label', samen ? 'Doorlopend weerbericht' : 'Weertekst ' + f);
    invoer.rows = samen ? 10 : 5;
    invoer.placeholder = 'Vul de ontbrekende kaartwaarden aan of schrijf zelf een tekst.';
    invoer.value = c.teksten[f]?.tekst ?? voorstel;
    function toonStatus() {
      const eigen = c.teksten[f];
      herstel.hidden = !eigen || !voorstel;
      kopieer.disabled = !invoer.value.trim();
      info.textContent = eigen ? (eigen.bron === voorstel ? 'Eigen tekst' : 'Verwachting gewijzigd. Controleer je tekst.') :
        !voorstel ? 'Kaart onvolledig' : samen ? (briefing ? 'Weerbriefing ' + briefing.tijd + ' · kaart' : 'Op basis van de kaarten') : frame.verloop?.some(Boolean) ? 'Kaart en uurverwachting' : 'Kaartwaarden';
    }
    invoer.onfocus = pauzeer;
    invoer.oninput = () => {
      if (invoer.value === voorstel) delete c.teksten[f];
      else c.teksten[f] = { tekst: invoer.value, bron: voorstel };
      bewaarWerk(); toonStatus();
    };
    herstel.onclick = () => { invoer.value = voorstel; invoer.oninput(); };
    kopieer.onclick = async () => {
      try {
        await navigator.clipboard.writeText(invoer.value);
        info.textContent = 'Tekst gekopieerd';
      } catch {
        invoer.focus(); invoer.select();
        info.textContent = document.execCommand?.('copy') ? 'Tekst gekopieerd' : 'Tekst geselecteerd. Gebruik ⌘C of Ctrl+C.';
      }
    };
    toonStatus();
    balk.append(el('strong', '', frame.titel), kopieer, herstel, info);
    vak.append(balk, invoer); box.append(vak);
  }
}

function tekenAlles() {
  if (!S.concept || !S.geo) return;
  if (!frames().includes(S.frame)) S.frame = 'vandaag';
  const F = K.FORMATEN[S.concept.inst.formaat];
  $('canvasWrap').style.aspectRatio = F.w + ' / ' + F.h;
  tekenTeksten(); tekenThumbs(); tekenPreview(); tekenEditor(); tekenBediening(); tekenMeldingen();
}
function toonFrame(f) { S.frame = f; tekenPreview(); tekenEditor(); }

// ── Animatie: harde wissel, doorlopend ─────────────────────────────────────
function plan() {
  clearTimeout(S.timer);
  if (!S.speelt || frames().length < 2) return;
  S.timer = setTimeout(() => { const fs = frames(); toonFrame(fs[(fs.indexOf(S.frame) + 1) % fs.length]); plan(); }, S.concept.inst.duur * 1000);
}
function speel() { S.speelt = true; tekenSpeelknop(); plan(); }
function pauzeer() { S.speelt = false; clearTimeout(S.timer); tekenSpeelknop(); }
function tekenSpeelknop() {
  const k = $('speel'), enkel = frames().length < 2;
  k.disabled = enkel; k.setAttribute('aria-pressed', String(S.speelt && !enkel));
  k.textContent = S.speelt && !enkel ? '❚❚ Pauze' : '▶ Afspelen';
}
function stap(d) { pauzeer(); const fs = frames(); toonFrame(fs[(fs.indexOf(S.frame) + d + fs.length) % fs.length]); }

// ── Editor ─────────────────────────────────────────────────────────────────
function zetOverride(f, loc, veld, waarde) {
  const mos = S.concept.basis.frames[f].waarden[loc][veld];
  const o = S.concept.overrides;
  if (waarde === mos || waarde === undefined) {
    if (o[f] && o[f][loc]) { delete o[f][loc][veld]; if (!Object.keys(o[f][loc]).length) delete o[f][loc]; if (!Object.keys(o[f]).length) delete o[f]; }
  } else { o[f] = o[f] || {}; o[f][loc] = o[f][loc] || {}; o[f][loc][veld] = waarde; }
  gewijzigd();
}
function veldCel(f, L, veld, invoer, w) {
  const mos = S.concept.basis.frames[f].waarden[L.id][veld];
  const td = el('td'), vak = el('div', 'sk-veld ' + veld), info = el('div', 'sk-mos');
  const windstil = (veld === 'richting' && w.bft === 0);
  const leeg = w.ontbreekt.includes(veld) || (veld === 'bft' && w.bft == null);
  if (w.aangepast[veld]) {
    vak.classList.add('aangepast');
    info.append(el('span', 'tag', 'AANGEPAST'), el('span', null, 'MOS/MIX ' + K.toon(veld, mos)));
    const h = el('button', null, 'Herstel MOS/MIX'); h.type = 'button'; h.title = 'Zet ' + K.VELDNAAM[veld] + ' van ' + L.naam + ' terug naar de MOS/MIX-waarde';
    h.addEventListener('click', () => zetOverride(f, L.id, veld, undefined));
    info.appendChild(h);
  } else if (leeg && !windstil) { vak.classList.add('leeg'); info.append(el('span', 'tag leeg', 'ONTBREEKT'), el('span', null, 'niet in MOS/MIX')); }
  vak.append(invoer, info); td.appendChild(vak);
  return td;
}
function keuze(opties, waarde, label) {
  const s = el('select'); s.setAttribute('aria-label', label);
  if (waarde == null) { const o = el('option', null, '–'); o.value = ''; s.appendChild(o); }
  for (const [v, t] of opties) { const o = el('option', null, t); o.value = String(v); s.appendChild(o); }
  s.value = waarde == null ? '' : String(waarde);
  return s;
}
function tekenEditor() {
  const f = S.frame, b = S.concept.basis.frames[f], fd = frameData(f);
  $('frameNaam').textContent = '· ' + b.titel + ' · ' + b.datum;
  if (document.activeElement !== $('titel')) $('titel').value = fd.titel;
  if (document.activeElement !== $('ondertitel')) $('ondertitel').value = fd.ondertitel;
  const t = S.concept.titels[f] || {};
  $('titel').classList.toggle('aangepast', t.titel != null); $('ondertitel').classList.toggle('aangepast', t.ondertitel != null);
  $('frameUitleg').textContent = b.nacht ? 'Minimumtemperatuur van de nacht van ' + b.ondertitel + ' (18:00–09:00), wind van 18 tot 06 uur.' : 'Maximumtemperatuur van ' + b.ondertitel + ' ' + b.datum + ', wind van 06 tot 18 uur.';
  const tb = $('tabel').tBodies[0]; tb.replaceChildren();
  const ws = waarden(f);
  for (const L of K.LOCATIES) {
    const w = ws[L.id], tr = el('tr'); tr.dataset.loc = L.id;
    tr.appendChild(el('td', 'plaats', L.naam));
    const sym = keuze(K.SYMBOLEN, w.sym, 'Symbool ' + L.naam);
    sym.addEventListener('change', () => zetOverride(f, L.id, 'sym', sym.value || undefined));
    tr.appendChild(veldCel(f, L, 'sym', sym, w));
    const temp = el('input'); temp.type = 'number'; temp.step = '1'; temp.min = '-30'; temp.max = '45'; temp.value = w.temp == null ? '' : String(w.temp); temp.setAttribute('aria-label', 'Temperatuur ' + L.naam + ' in °C');
    temp.addEventListener('change', () => { const v = temp.value.trim() === '' ? undefined : K.heleGraad(Number(temp.value)); zetOverride(f, L.id, 'temp', v == null ? undefined : v); });
    tr.appendChild(veldCel(f, L, 'temp', temp, w));
    const ri = keuze(K.RICHTINGEN.map(r => [r, r]), w.bft === 0 ? null : w.richting, 'Windrichting ' + L.naam);
    ri.disabled = w.bft === 0;
    ri.addEventListener('change', () => zetOverride(f, L.id, 'richting', ri.value || undefined));
    tr.appendChild(veldCel(f, L, 'richting', ri, w));
    const bft = keuze([...Array(13).keys()].map(n => [n, n === 0 ? '0 · stil' : n + ' Bft']), w.bft, 'Windkracht ' + L.naam);
    bft.addEventListener('change', () => zetOverride(f, L.id, 'bft', bft.value === '' ? undefined : Number(bft.value)));
    tr.appendChild(veldCel(f, L, 'bft', bft, w));
    // Labelpositie: geldt voor alle beelden
    const pos = el('td'), kruis = el('div', 'sk-pos');
    const verschoven = !!S.concept.inst.offsets[L.id];
    for (const [cls, teken, dx, dy, naam] of [['omhoog', '↑', 0, -1, 'omhoog'], ['links', '←', -1, 0, 'naar links'], ['omlaag', '↓', 0, 1, 'omlaag'], ['rechts', '→', 1, 0, 'naar rechts']]) {
      const k = el('button', cls, teken); k.type = 'button'; k.title = k.ariaLabel = L.naam + ' ' + naam + ' schuiven';
      k.addEventListener('click', () => { const o = S.concept.inst.offsets, cur = o[L.id] || L.off; o[L.id] = [Math.round((cur[0] + dx * 0.05) * 100) / 100, Math.round((cur[1] + dy * 0.05) * 100) / 100]; S.loc = L.id; gewijzigd(); });
      kruis.appendChild(k);
    }
    if (verschoven) { const k = el('button', 'terug', '↺'); k.type = 'button'; k.title = k.ariaLabel = 'Standaardpositie ' + L.naam; k.addEventListener('click', () => { delete S.concept.inst.offsets[L.id]; gewijzigd(); }); kruis.appendChild(k); }
    pos.appendChild(kruis); tr.appendChild(pos);
    tb.appendChild(tr);
  }
  const n = aantalAangepast(f);
  $('aantalAangepast').textContent = n ? n + (n === 1 ? ' waarde' : ' waarden') + ' handmatig aangepast' : 'Alles volgens MOS/MIX';
  $('herstelKaart').disabled = !n;
  markeerRij();
}
function markeerRij() { for (const tr of $('tabel').tBodies[0].rows) tr.classList.toggle('gekozen', tr.dataset.loc === S.loc); }

function tekenBediening() {
  const i = S.concept.inst, enkel = i.reeks === 1;
  for (const b of $('reeks').children) b.setAttribute('aria-pressed', String(Number(b.dataset.reeks) === i.reeks));
  for (const b of $('formaat').children) b.setAttribute('aria-pressed', String(b.dataset.formaat === i.formaat));
  for (const b of $('logoModus').children) b.setAttribute('aria-pressed', String(b.dataset.logo === i.logo));
  $('logoKies').hidden = i.logo !== 'beeld';
  $('logoKies').textContent = S.logoImg ? 'Ander bestand…' : 'Bestand kiezen…';
  $('namen').checked = i.namen;
  if (document.activeElement !== $('duur')) $('duur').value = String(i.duur);
  // Eén beeld: PNG is de standaard; een reeks: GIF en MP4.
  $('dlGif').disabled = $('dlMp4').disabled = enkel || S.bezig; $('dlPng').disabled = $('dlPngs').disabled = S.bezig;
  $('dlGif').classList.toggle('primair', !enkel); $('dlMp4').classList.toggle('primair', !enkel); $('dlPng').classList.toggle('primair', enkel);
  $('dlPng').textContent = enkel ? 'Download PNG' : 'Download PNG · dit beeld';
  $('dlPngs').hidden = enkel;
  const F = K.FORMATEN[i.formaat], fs = frames();
  $('exportNoot').textContent = enkel ? 'Eén kaart van ' + F.w + ' × ' + F.h + ' px. Bestandsnaam: ' + K.bestandsnaam(fs, S.concept.basis.datum, i.formaat, 'png')
    : fs.length + ' beelden van ' + F.w + ' × ' + F.h + ' px, ' + String(i.duur).replace('.', ',') + ' s per beeld. De GIF herhaalt eindeloos; de MP4 is stil en duurt ' + String(Math.round(i.duur * fs.length * 10) / 10).replace('.', ',') + ' s. Bestandsnaam: ' + K.bestandsnaam(fs, S.concept.basis.datum, i.formaat, 'gif');
  tekenSpeelknop();
  const c = S.concept, sel = $('concepten');
  sel.replaceChildren(el('option', null, 'Opgeslagen concepten…')); sel.firstChild.value = '';
  for (const x of lees(OPSLAG.lijst, [])) {
    const na = Object.values(x.overrides || {}).reduce((a, l) => a + Object.values(l).reduce((b, v) => b + Object.keys(v).length, 0), 0);
    const o = el('option', null, K.fmtDag(x.basis.datum, { weekday: 'short', day: 'numeric', month: 'short' }) + ' · opgeslagen ' + K.fmtTijd(x.opgeslagen) + ' · uitgifte ' + x.basis.uitgifte.label + (na ? ' · ' + na + ' aangepast' : ''));
    o.value = x.id; sel.appendChild(o);
  }
  sel.value = c.id || '';
  $('conceptWis').hidden = !c.id;
}

// ── Meldingen: uitgifte, verouderd, ontbrekend, nieuwe MOS/MIX ─────────────
function melding(soort, kop, tekst, lijst, knoppen) {
  const m = el('div', 'sk-melding ' + soort); m.append(el('b', null, kop), el('span', null, tekst), el('span', 'ruimte'));
  for (const [naam, fn, primair] of knoppen || []) { const k = el('button', 'sk-knop' + (primair ? ' primair' : ''), naam); k.type = 'button'; k.addEventListener('click', fn); m.appendChild(k); }
  if (lijst && lijst.length) { const ul = el('ul'); for (const t of lijst) ul.appendChild(el('li', null, t)); m.appendChild(ul); }
  return m;
}
function tekenMeldingen() {
  const box = $('meldingen'), c = S.concept, live = S.live; box.replaceChildren();
  const bron = live || c.basis;
  $('uitgifte').textContent = 'Speciale MOS/MIX · uitgifte ' + c.basis.uitgifte.label + ' · kaart voor ' + K.fmtDag(c.basis.datum, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + (c.id ? ' · opgeslagen concept' : '');
  const fout = bron.meldingen.filter(m => m.soort === 'fout'), oud = bron.meldingen.filter(m => m.soort === 'verouderd'), rest = bron.meldingen.filter(m => m.soort === 'ontbreekt');
  if (fout.length) box.appendChild(melding('fout', 'Bron niet beschikbaar', 'De bijbehorende waarden blijven leeg tot je ze zelf invult.', fout.map(m => m.tekst)));
  if (oud.length) box.appendChild(melding('verouderd', 'Verwachting verouderd', 'De laatst beschikbare MOS/MIX is ouder dan gebruikelijk. Controleer de waarden extra voordat je publiceert.', oud.map(m => m.tekst)));
  const mist = K.ontbrekend(c.basis, c.overrides, frames());
  if (mist.length || rest.length) box.appendChild(melding('ontbreekt', mist.length + (mist.length === 1 ? ' waarde ontbreekt' : ' waarden ontbreken'), 'Niets is automatisch ingevuld. Vul ze in de tabel in of kies een kortere reeks.', mist.map(m => m.tekst).concat(rest.map(m => m.tekst))));
  if (live && c.basis.datum !== live.datum) {
    box.appendChild(melding('info', 'Concept van ' + K.fmtDag(c.basis.datum, { weekday: 'long', day: 'numeric', month: 'long' }), 'Je ziet de kaart precies zoals die toen is opgeslagen (uitgifte ' + c.basis.uitgifte.label + '). Exporteren kan gewoon.', null, [['Nieuwe kaart voor vandaag', () => startNieuw(), true]]));
  } else if (live && live.uitgifte.key !== c.basis.uitgifte.key && S.genegeerd !== live.uitgifte.key) {
    const v = K.verschillen(c.basis, live);
    const na = frames().reduce((a, f) => a + Object.values(c.overrides[f] || {}).reduce((b, o) => b + Object.keys(o).length, 0), 0);
    box.appendChild(melding('nieuw', 'Nieuwe MOS/MIX beschikbaar', 'Uitgifte ' + live.uitgifte.label + ' (dit concept: ' + c.basis.uitgifte.label + '). ' + (v.length ? v.length + (v.length === 1 ? ' waarde wijkt af.' : ' waarden wijken af.') : 'De waarden voor de zes plaatsen zijn gelijk gebleven.') + (na ? ' Je ' + na + ' handmatige ' + (na === 1 ? 'wijziging blijft' : 'wijzigingen blijven') + ' staan.' : ''),
      v.map(x => x.tekst), [['Nu niet', () => { S.genegeerd = live.uitgifte.key; tekenMeldingen(); }], ['Neem nieuwe MOS/MIX over', () => { c.basis = kopie(live); gewijzigd(); }, true]]));
  }
  if (bron.nachtelijk && c.basis.datum === bron.datum) {
    const fv = c.basis.frames.vannacht;
    box.appendChild(melding('info', 'Het is na middernacht', '‘Vandaag’ is ' + c.basis.frames.vandaag.ondertitel + ' ' + c.basis.frames.vandaag.datum + '; ‘Vannacht’ is de komende nacht van ' + fv.ondertitel + ', niet de nacht die nu loopt.'));
  }
}

// ── Gegevens ───────────────────────────────────────────────────────────────
async function json(url, opties) { const r = await fetch(url, { ...opties, cache: 'no-cache' }); if (!r.ok) throw Error('HTTP ' + r.status); return r.json(); }
async function haalLive() {
  const t = Date.now();
  const briefing = fetch('weerbriefing.html', { cache:'no-cache', signal:AbortSignal.timeout?.(4000) })
    .then(r => r.ok ? r.text() : '').then(html => K.leesBriefing(new DOMParser().parseFromString(html, 'text/html'), nu())).catch(() => null);
  const [tx, nacht, wind, dwd, uren] = await Promise.allSettled([json(WGT + 'wgt_tx_dagen.json?t=' + t), json(WGT + 'wgt_nachten.json?t=' + t), json(WGT + 'wgt_wind.json?t=' + t), json(DATA + 'mosmix_nl.json?t=' + t), json(DATA + 'mosmix_uurlijks_nl.json?t=' + t, { signal: AbortSignal.timeout?.(5000) })]);
  const w = x => x.status === 'fulfilled' ? x.value : null, fouten = {};
  for (const [k, x] of [['tx', tx], ['nacht', nacht], ['wind', wind], ['dwd', dwd]]) if (x.status !== 'fulfilled') fouten[k] = x.reason.message;
  const basis = K.bouwBasis({ tx: w(tx), nacht: w(nacht), wind: w(wind), dwd: w(dwd), fouten }, nu());
  basis.briefing = await briefing;
  K.dagdelen(basis, w(uren), nu());
  return basis;
}
async function ververs() {
  const vorige = S.live?.briefing;
  try { S.live = await haalLive(); } catch (e) { status('MOS/MIX ophalen mislukt: ' + e.message); return; }
  if (S.concept) {
    tekenMeldingen();
    if (JSON.stringify(vorige) !== JSON.stringify(S.live.briefing)) {
      // Eigen tekst blijft bij het concept, ook wanneer de bron verandert.
      if (!$('berichten').contains(document.activeElement)) tekenTeksten();
      else $('berichten').addEventListener('focusout', function bijVertrek(e) {
        if (this.contains(e.relatedTarget)) return;
        this.removeEventListener('focusout', bijVertrek);
        tekenTeksten();
      });
    }
  }
}
function startNieuw() {
  if (!S.live) return;
  S.concept = nieuwConcept(S.live, S.concept && S.concept.inst); S.genegeerd = null; S.frame = 'vandaag'; S.loc = null;
  bewaarWerk(); tekenAlles(); speel();
}

// ── Logo ───────────────────────────────────────────────────────────────────
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); };
function laadBeeld(src) { return new Promise((ok, fout) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => fout(Error('Logo kan niet worden gelezen')); im.src = src; }); }
async function laadLogo() {
  S.logoImg = null;
  const h = S.concept.inst.logoHash; if (!h) return;
  const url = lees(OPSLAG.logos, {})[h]; if (!url) return;
  try { S.logoImg = await laadBeeld(url); } catch (e) { /* logo weg: woordmerk blijft over */ }
}
async function kiesLogo(bestand) {
  const ruw = await new Promise((ok, fout) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => fout(r.error); r.readAsDataURL(bestand); });
  const im = await laadBeeld(ruw);
  // Verkleinen tot wat de kaart maximaal nodig heeft; houdt de opslag klein.
  const f = Math.min(1, 520 / Math.max(im.width || 520, im.height || 520)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((im.width || 520) * f)); c.height = Math.max(1, Math.round((im.height || 520) * f));
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/png'), h = hash(url), logos = lees(OPSLAG.logos, {});
  logos[h] = url; schrijf(OPSLAG.logos, logos);
  S.concept.inst.logoHash = h; S.concept.inst.logo = 'beeld'; S.logoImg = await laadBeeld(url);
  gewijzigd();
}

// ── Concepten opslaan en heropenen ─────────────────────────────────────────
function slaOp() {
  const lijst = lees(OPSLAG.lijst, []), c = S.concept;
  c.opgeslagen = Date.now(); if (!c.id) c.id = 'c' + c.opgeslagen.toString(36);
  const i = lijst.findIndex(x => x.id === c.id);
  if (i >= 0) lijst[i] = kopie(c); else lijst.unshift(kopie(c));
  if (!schrijf(OPSLAG.lijst, lijst.slice(0, MAX_CONCEPTEN))) return;
  bewaarWerk(); tekenBediening(); tekenMeldingen();
  status('Concept opgeslagen · ' + K.fmtTijd(c.opgeslagen) + ' · bij uitgifte ' + c.basis.uitgifte.label);
}
async function openConcept(id) {
  const x = lees(OPSLAG.lijst, []).find(c => c.id === id); if (!x) return;
  S.concept = kopie(x); S.genegeerd = null; S.frame = 'vandaag'; S.loc = null;
  await laadLogo(); bewaarWerk(); tekenAlles(); pauzeer();
  status('Concept geopend · opgeslagen ' + K.fmtTijd(x.opgeslagen));
}
function wisConcept() {
  const c = S.concept; if (!c.id || !confirm('Dit opgeslagen concept verwijderen? Dat kan niet ongedaan worden gemaakt.')) return;
  schrijf(OPSLAG.lijst, lees(OPSLAG.lijst, []).filter(x => x.id !== c.id));
  c.id = null; c.opgeslagen = null; bewaarWerk(); tekenBediening(); tekenMeldingen(); status('Concept verwijderd. De kaart staat nog open als werkversie.');
}

// ── Export ─────────────────────────────────────────────────────────────────
function status(t) { $('exportStatus').textContent = t; }
const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.round(n / 1024) + ' kB';
function download(blob, naam) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = naam; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const rust = () => new Promise(r => setTimeout(r, 0));
function exportCanvas(f) { const c = document.createElement('canvas'); tekenFrame(c, f); return c; }
const naarPng = canvas => new Promise((ok, fout) => canvas.toBlob(b => b ? ok(b) : fout(Error('PNG maken mislukt')), 'image/png'));

async function maakPng(f) { return naarPng(exportCanvas(f || S.frame)); }
async function maakGif() {
  if (!window.gifenc) throw Error('GIF-encoder is niet geladen (geen verbinding met cdn.jsdelivr.net?).');
  const { GIFEncoder, quantize, applyPalette } = window.gifenc, enc = GIFEncoder(), fs = frames(), F = K.FORMATEN[S.concept.inst.formaat];
  const delay = Math.round(S.concept.inst.duur * 1000);
  for (const [i, f] of fs.entries()) {
    status('GIF · beeld ' + (i + 1) + ' van ' + fs.length + '…'); await rust();
    const data = exportCanvas(f).getContext('2d').getImageData(0, 0, F.w, F.h).data;
    // Eigen palet per beeld (dag en nacht verschillen sterk), zonder dithering: scherpe tekst en kleine vlakken.
    const palet = quantize(data, 256, { format: 'rgb565' });
    enc.writeFrame(applyPalette(data, palet, 'rgb565'), F.w, F.h, { palette: palet, delay, repeat: 0 });
  }
  enc.finish();
  return new Blob([enc.bytes()], { type: 'image/gif' });
}
async function maakMp4() {
  if (!window.VideoEncoder || !window.Mp4Muxer) throw Error('Deze browser kan geen MP4 maken (WebCodecs ontbreekt). Gebruik Chrome, Edge of Safari 17+.');
  const fs = frames(), F = K.FORMATEN[S.concept.inst.formaat], perBeeld = Math.max(1, Math.round(S.concept.inst.duur * FPS)), bitrate = 3e6;
  let codec = null;
  for (const k of ['avc1.640028', 'avc1.4D0028', 'avc1.42002A', 'avc1.640033', 'avc1.64002A', 'avc1.42001F']) {
    try { const s = await VideoEncoder.isConfigSupported({ codec: k, width: F.w, height: F.h, bitrate, framerate: FPS }); if (s && s.supported) { codec = k; break; } } catch (e) { /* volgende */ }
  }
  if (!codec) throw Error('Geen H.264-encoder beschikbaar in deze browser.');
  const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: F.w, height: F.h, frameRate: FPS }, fastStart: 'in-memory' });
  let fout = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { fout = e; } });
  encoder.configure({ codec, width: F.w, height: F.h, bitrate, framerate: FPS, bitrateMode: 'variable', latencyMode: 'quality', avc: { format: 'avc' } });
  const duur = Math.round(1e6 / FPS); let n = 0;
  for (const [i, f] of fs.entries()) {
    status('MP4 · beeld ' + (i + 1) + ' van ' + fs.length + '…');
    const c = exportCanvas(f);
    // Beeldwissel exact op i × tijd-per-beeld, ook als dat geen heel aantal frames is.
    const aantal = Math.round((i + 1) * S.concept.inst.duur * FPS) - Math.round(i * S.concept.inst.duur * FPS) || perBeeld;
    for (let k = 0; k < aantal; k++) {
      const vf = new VideoFrame(c, { timestamp: n * duur, duration: duur });
      encoder.encode(vf, { keyFrame: k === 0 || k % FPS === 0 }); vf.close(); n++;
      if (encoder.encodeQueueSize > 8) await rust();
      if (fout) throw fout;
    }
    await rust();
  }
  await encoder.flush(); if (fout) throw fout;
  muxer.finalize(); encoder.close();
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}
function magExporteren() {
  const mist = K.ontbrekend(S.concept.basis, S.concept.overrides, frames());
  return !mist.length || confirm('Er ontbreken nog ' + mist.length + ' waarden (' + mist.slice(0, 3).map(m => m.tekst).join('; ') + (mist.length > 3 ? '; …' : '') + '). Die plekken blijven op de kaart zichtbaar leeg. Toch exporteren?');
}
async function exporteer(soort) {
  if (S.bezig || !magExporteren()) return;
  S.bezig = true; tekenBediening();
  const c = S.concept, fs = frames(), d = c.basis.datum, fm = c.inst.formaat;
  try {
    if (soort === 'png') { const b = await maakPng(S.frame); download(b, K.bestandsnaam(fs, d, fm, 'png', S.frame)); status('PNG klaar · ' + c.basis.frames[S.frame].titel + ' · ' + kb(b.size)); }
    else if (soort === 'pngs') { for (const f of fs) { const b = await maakPng(f); download(b, K.bestandsnaam(fs, d, fm, 'png', f)); await new Promise(r => setTimeout(r, 350)); } status(fs.length + ' PNG-bestanden klaar'); }
    else if (soort === 'gif') { const b = await maakGif(); download(b, K.bestandsnaam(fs, d, fm, 'gif')); status('GIF klaar · ' + fs.length + ' beelden · ' + kb(b.size)); }
    else if (soort === 'mp4') { const b = await maakMp4(); download(b, K.bestandsnaam(fs, d, fm, 'mp4')); status('MP4 klaar · ' + fs.length + ' beelden · ' + kb(b.size)); }
  } catch (e) { status('Export mislukt: ' + e.message); console.error(e); }
  S.bezig = false; tekenBediening();
}

// ── Bediening ──────────────────────────────────────────────────────────────
function koppel() {
  $('reeks').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.concept.inst.reeks = Number(b.dataset.reeks); gewijzigd(); plan(); });
  $('formaat').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.concept.inst.formaat = b.dataset.formaat; gewijzigd(); });
  $('logoModus').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.concept.inst.logo = b.dataset.logo; gewijzigd(); if (b.dataset.logo === 'beeld' && !S.logoImg) $('logoBestand').click(); });
  $('logoKies').addEventListener('click', () => $('logoBestand').click());
  $('logoBestand').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) kiesLogo(f).catch(err => status(err.message)); });
  $('namen').addEventListener('change', e => { S.concept.inst.namen = e.target.checked; gewijzigd(); });
  $('duur').addEventListener('change', e => { const v = Math.min(10, Math.max(0.5, Number(e.target.value) || 2.5)); S.concept.inst.duur = Math.round(v * 10) / 10; e.target.value = String(S.concept.inst.duur); bewaarWerk(); tekenBediening(); plan(); });
  $('speel').addEventListener('click', () => S.speelt ? pauzeer() : speel());
  $('vorige').addEventListener('click', () => stap(-1)); $('volgende').addEventListener('click', () => stap(1));
  for (const veld of ['titel', 'ondertitel']) $(veld).addEventListener('input', e => {
    const f = S.frame, std = S.concept.basis.frames[f][veld], t = S.concept.titels;
    if (e.target.value === std) { if (t[f]) { delete t[f][veld]; if (!Object.keys(t[f]).length) delete t[f]; } } else { t[f] = t[f] || {}; t[f][veld] = e.target.value; }
    bewaarWerk(); tekenTeksten(); tekenThumbs(); tekenPreview(); $(veld).classList.toggle('aangepast', !!(t[f] && t[f][veld] != null));
    const n = aantalAangepast(f); $('aantalAangepast').textContent = n ? n + (n === 1 ? ' waarde' : ' waarden') + ' handmatig aangepast' : 'Alles volgens MOS/MIX'; $('herstelKaart').disabled = !n;
  });
  $('herstelKaart').addEventListener('click', () => { delete S.concept.overrides[S.frame]; delete S.concept.titels[S.frame]; gewijzigd(); status('Kaart ' + S.concept.basis.frames[S.frame].titel + ' hersteld naar MOS/MIX'); });
  document.querySelector('.sk-rechts').addEventListener('focusin', pauzeer);
  $('conceptOpslaan').addEventListener('click', slaOp);
  $('conceptWis').addEventListener('click', wisConcept);
  $('conceptNieuw').addEventListener('click', () => { if (aantalOverrides() && !S.concept.id && !confirm('De handmatige wijzigingen in deze werkversie zijn niet als concept opgeslagen. Toch opnieuw beginnen met de laatste MOS/MIX?')) return; startNieuw(); });
  $('concepten').addEventListener('change', e => { if (e.target.value) openConcept(e.target.value); });
  $('dlGif').addEventListener('click', () => exporteer('gif')); $('dlMp4').addEventListener('click', () => exporteer('mp4'));
  $('dlPng').addEventListener('click', () => exporteer('png')); $('dlPngs').addEventListener('click', () => exporteer('pngs'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ververs(); });
  setInterval(ververs, 5 * 60 * 1000);
}
const aantalOverrides = () => K.FRAMES.reduce((a, f) => a + aantalAangepast(f), 0);

async function init() {
  koppel();
  const lettertypen = Promise.race([Promise.all(['500 24px "DM Sans"', '600 28px "DM Sans"', '700 80px "DM Sans"'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 4000))]);
  const [geo] = await Promise.all([json('socialkaart/basemap.json?v=20261226-1'), lettertypen.catch(() => null)]).catch(e => { $('uitgifte').textContent = 'Basiskaart laden mislukt: ' + e.message; throw e; });
  S.geo = geo;
  S.live = await haalLive();
  const werk = lees(OPSLAG.werk, null);
  // Werkversie van vandaag gaat verder waar je was, mét de uitgifte waarop de wijzigingen zijn gemaakt.
  if (werk && werk.basis && werk.basis.datum === S.live.datum && werk.inst) S.concept = werk;
  else S.concept = nieuwConcept(S.live, werk && werk.inst);
  if (S.concept.basis.uitgifte.key === S.live.uitgifte.key) S.concept.basis = kopie(S.live);
  await laadLogo();
  tekenAlles(); plan();
}
window.SocialApp = { S, maakGif, maakMp4, maakPng, tekenFrame, frames, tekenAlles, ververs, zetOverride };
init().catch(e => { console.error(e); status('Starten mislukt: ' + e.message); });
})();
