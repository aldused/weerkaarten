/* Weerkaart voor socials · tekenen op canvas.
 * Eén tekenfunctie voor preview, miniatuur en export: wat je ziet is het bestand.
 * Projectie: afstandsgetrouw rond 52,15°N (x = lon·cos φ, y = lat), in elk formaat dezelfde kaart op een eigen schaal.
 * Vlakke kleuren (geen verlopen) houden de GIF klein en de tekst scherp. */
(function (root) {
  'use strict';
  const K = root.SocialKern;
  const LON_C = 5.29, LAT_C = 52.15, COS = Math.cos(LAT_C * Math.PI / 180);
  const FONT = '"DM Sans", system-ui, sans-serif';
  const COPYRIGHT = '© Ed Aldus';

  // k = pixels per breedtegraad; cx/cy = plek van het midden van Nederland; paneel = titelkolom (alleen 16:9).
  const LAYOUT = {
    '4x5': { k: 385, cx: 552, cy: 742, titel: { x: 56, y: 64, max: 400, s: 1 }, voet: { x: 56, y: 1310 }, merk: { x: 1024, y: 64 } },
    '1x1': { k: 345, cx: 606, cy: 546, titel: { x: 48, y: 52, max: 400, s: 0.9 }, voet: { x: 48, y: 1046 }, merk: { x: 1032, y: 52 } },
    '16x9': { k: 300, cx: 1040, cy: 452, paneel: 480, titel: { x: 56, y: 250, max: 380, s: 0.92 }, voet: { x: 56, y: 852 }, merk: { x: 56, y: 60 } },
  };
  const THEMA = {
    dag: {
      zee: '#bfe0f2', buur: '#dfe8dd', land: '#9fd08f', kust: '#5f9d63', prov: '#84bb7a', grens: '#7fae7c',
      tekst: '#00205b', zacht: '#3d5a80', halo: '#f4fbef', accent: '#0aa5cf',
      pil: '#ffffff', pilRand: '#b9c9d6', pilTekst: '#00205b', paneel: '#ffffff', paneelRand: '#d5e0ea',
      wolk: '#ffffff', wolkRand: '#4e6b85', wolkDonker: '#b9c4d0', zon: '#ffc21a', zonRand: '#d98a00', maan: '#f3e9b0', maanRand: '#8a7a3a',
      druppel: '#1d6fd8', vlok: '#ffffff', vlokRand: '#3f6fa6', mist: '#5c7388', flits: '#ffd400', flitsRand: '#b07a00', leeg: '#b3261e',
    },
    nacht: {
      zee: '#071325', buur: '#102238', land: '#1d3a5f', kust: '#4d77a6', prov: '#2b4c75', grens: '#35557d',
      tekst: '#ffffff', zacht: '#b7c8de', halo: '#0b1b31', accent: '#38d1f0',
      pil: '#0b1b31', pilRand: '#4d77a6', pilTekst: '#ffffff', paneel: '#050d1b', paneelRand: '#1d3a5f',
      wolk: '#d3deec', wolkRand: '#0b1b31', wolkDonker: '#8d9fb6', zon: '#ffc21a', zonRand: '#d98a00', maan: '#ffe9a3', maanRand: '#0b1b31',
      druppel: '#6cc0ff', vlok: '#ffffff', vlokRand: '#0b1b31', mist: '#b7c8de', flits: '#ffd400', flitsRand: '#0b1b31', leeg: '#ff8a80',
    },
  };

  function projectie(L) {
    return { x: lon => L.cx + (lon - LON_C) * COS * L.k, y: lat => L.cy - (lat - LAT_C) * L.k };
  }

  // ── Basiskaart (per formaat en thema één keer getekend) ────────────────────
  const basisCache = new Map();
  function pad(ctx, ringen, P) {
    ctx.beginPath();
    for (const r of ringen) { for (let i = 0; i < r.length; i++) { const x = P.x(r[i][0]), y = P.y(r[i][1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.closePath(); }
  }
  function basiskaart(formaat, nacht, geo) {
    const sleutel = formaat + (nacht ? 'n' : 'd');
    if (basisCache.has(sleutel)) return basisCache.get(sleutel);
    const F = K.FORMATEN[formaat], L = LAYOUT[formaat], T = THEMA[nacht ? 'nacht' : 'dag'], P = projectie(L);
    const c = document.createElement('canvas'); c.width = F.w; c.height = F.h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = T.zee; ctx.fillRect(0, 0, F.w, F.h);
    ctx.fillStyle = T.buur; pad(ctx, geo.buurland, P); ctx.fill('evenodd');
    // Grove kust binnen Nederland wissen en vervangen door het CBS-landvlak (zelfde volgorde als weerlab_basemap.js).
    ctx.fillStyle = T.zee; pad(ctx, geo.nl_vlak, P); ctx.fill('nonzero');
    ctx.fillStyle = T.land; pad(ctx, geo.nl_land, P); ctx.fill('evenodd');
    ctx.fillStyle = T.zee; pad(ctx, geo.meren, P); ctx.fill('evenodd');
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = T.prov; ctx.lineWidth = Math.max(1, L.k / 300);
    ctx.beginPath();
    for (const l of geo.provinciegrenzen) for (let i = 0; i < l.length; i++) { const x = P.x(l[i][0]), y = P.y(l[i][1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    ctx.strokeStyle = T.kust; ctx.lineWidth = Math.max(1.2, L.k / 240);
    pad(ctx, geo.nl_land, P); ctx.stroke();
    pad(ctx, geo.meren, P); ctx.stroke();
    if (L.paneel) {
      ctx.fillStyle = T.paneel; ctx.fillRect(0, 0, L.paneel, F.h);
      ctx.fillStyle = T.paneelRand; ctx.fillRect(L.paneel - 2, 0, 2, F.h);
    }
    basisCache.set(sleutel, c);
    return c;
  }

  // ── Weersymbolen (vak van 100 × 100, vlakke kleuren met omlijning) ─────────
  function zon(ctx, T, cx, cy, r) {
    ctx.strokeStyle = T.zon; ctx.lineWidth = r * 0.26; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(cx + Math.cos(a) * r * 1.42, cy + Math.sin(a) * r * 1.42); ctx.lineTo(cx + Math.cos(a) * r * 1.82, cy + Math.sin(a) * r * 1.82); }
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 2 * Math.PI); ctx.fillStyle = T.zon; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = T.zonRand; ctx.stroke();
  }
  function maan(ctx, T, cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0.35 * Math.PI, 1.65 * Math.PI, false);
    ctx.arc(cx + r * 0.62, cy, r * 0.94, 1.36 * Math.PI, 0.64 * Math.PI, true);
    ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = T.maanRand; ctx.stroke();
    ctx.fillStyle = T.maan; ctx.fill();
  }
  function wolk(ctx, T, cx, cy, w, donker) {
    const s = w / 70, x = v => cx + (v - 54) * s, y = v => cy + (v - 47.5) * s;
    const vorm = () => { ctx.beginPath(); ctx.arc(x(38), y(56), 16 * s, 0, 2 * Math.PI); ctx.moveTo(x(78), y(46)); ctx.arc(x(56), y(46), 22 * s, 0, 2 * Math.PI); ctx.moveTo(x(90), y(58)); ctx.arc(x(76), y(58), 14 * s, 0, 2 * Math.PI); ctx.rect(x(38), y(56), 38 * s, 16 * s); };
    ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = T.wolkRand; vorm(); ctx.stroke();
    ctx.fillStyle = donker ? T.wolkDonker : T.wolk; vorm(); ctx.fill();
  }
  function druppel(ctx, T, cx, cy, w) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - w * 0.8);
    ctx.bezierCurveTo(cx + w * 0.62, cy - w * 0.1, cx + w * 0.55, cy + w * 0.7, cx, cy + w * 0.7);
    ctx.bezierCurveTo(cx - w * 0.55, cy + w * 0.7, cx - w * 0.62, cy - w * 0.1, cx, cy - w * 0.8);
    ctx.fillStyle = T.druppel; ctx.fill();
  }
  function vlok(ctx, T, cx, cy, w) {
    const teken = () => { ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.moveTo(cx - Math.cos(a) * w / 2, cy - Math.sin(a) * w / 2); ctx.lineTo(cx + Math.cos(a) * w / 2, cy + Math.sin(a) * w / 2); } ctx.stroke(); };
    ctx.lineCap = 'round'; ctx.lineWidth = w * 0.34; ctx.strokeStyle = T.vlokRand; teken();
    ctx.lineWidth = w * 0.17; ctx.strokeStyle = T.vlok; teken();
  }
  function flits(ctx, T) {
    ctx.beginPath();
    for (const [i, p] of [[52, 58], [42, 78], [51, 78], [46, 96], [63, 71], [53, 71], [58, 58]].entries()) i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
    ctx.closePath(); ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = T.flitsRand; ctx.stroke(); ctx.fillStyle = T.flits; ctx.fill();
  }
  const NEERSLAG = {
    'lichte-regen': { d: [[-10, 86, 9], [12, 82, 11]] }, regen: { d: [[-20, 84, 10], [2, 87, 11], [24, 83, 10]] },
    'zware-regen': { d: [[-27, 83, 10], [-9, 88, 11], [10, 83, 11], [28, 88, 10]], donker: true }, buien: { d: [[-12, 85, 10], [8, 88, 11], [28, 84, 10]], hemel: true },
    onweer: { d: [[-22, 84, 10], [30, 84, 10]], donker: true, flits: true },
    'natte-sneeuw': { d: [[-18, 85, 10]], v: [[6, 86, 17], [28, 84, 15]] }, 'winterse-buien': { d: [[-10, 86, 10]], v: [[12, 86, 17], [32, 84, 14]], hemel: true },
    sneeuw: { v: [[-20, 85, 17], [3, 88, 18], [26, 84, 16]] }, sneeuwbuien: { v: [[-10, 85, 17], [12, 88, 17], [33, 84, 15]], hemel: true },
  };
  /** Tekent symbool `sym` in het vierkant (x, y, maat). `nacht` kiest de maanvariant. */
  function symbool(ctx, T, sym, nacht, x, y, maat) {
    ctx.save(); ctx.translate(x, y); ctx.scale(maat / 100, maat / 100);
    const hemel = (cx, cy, r) => nacht ? maan(ctx, T, cx, cy, r * 1.25) : zon(ctx, T, cx, cy, r);
    // 's Nachts kijkt bij elk wolkensymbool een kleine maan achter de wolk vandaan, zodat het een nachtsymbool is.
    // Kleiner en verder weggestopt dan bij half bewolkt, zodat het onderscheid in bewolking blijft.
    const nachtmaan = (cx, cy) => { if (nacht) maan(ctx, T, cx, cy, 15); };
    if (sym === 'zonnig') hemel(50, 50, 24);
    else if (sym === 'licht-bewolkt') { hemel(42, 40, 21); wolk(ctx, T, 66, 70, 50); }
    else if (sym === 'half-bewolkt') { hemel(34, 32, 18); wolk(ctx, T, 56, 60, 74); }
    else if (sym === 'bewolkt') { nachtmaan(84, 22); wolk(ctx, T, 40, 38, 52, true); wolk(ctx, T, 54, 58, 80); }
    else if (sym === 'mist') {
      nachtmaan(22, 16); wolk(ctx, T, 52, 40, 72);
      ctx.strokeStyle = T.mist; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath();
      for (const [i, yy] of [72, 84, 96].entries()) { ctx.moveTo(i === 1 ? 24 : 14, yy); ctx.lineTo(i === 1 ? 90 : 80, yy); }
      ctx.stroke();
    } else if (NEERSLAG[sym]) {
      const n = NEERSLAG[sym];
      if (n.hemel) { hemel(30, 22, 16); wolk(ctx, T, 56, 44, 72); } else { nachtmaan(20, 15); wolk(ctx, T, 52, 40, 80, n.donker); }
      for (const [dx, yy, w] of n.d || []) druppel(ctx, T, 50 + dx, yy, w);
      for (const [dx, yy, w] of n.v || []) vlok(ctx, T, 50 + dx, yy, w);
      if (n.flits) flits(ctx, T);
    } else {
      // Geen symbool in de bron: zichtbaar leeg laten, nooit raden.
      ctx.setLineDash([7, 7]); ctx.lineWidth = 4; ctx.strokeStyle = T.leeg; ctx.beginPath(); ctx.arc(50, 50, 30, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = T.leeg; ctx.font = '700 40px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', 50, 53);
    }
    ctx.restore();
  }

  function afgerond(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function passend(ctx, tekst, gewicht, maat, max) {
    let m = maat;
    for (;;) { ctx.font = gewicht + ' ' + m + 'px ' + FONT; if (m <= maat * 0.5 || ctx.measureText(tekst).width <= max) return m; m -= 1; }
  }
  /** Pijl die bij hoek 0 naar het noorden wijst; `hoek` = richting waarheen de wind waait. */
  function pijl(ctx, cx, cy, maat, hoek, kleur) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(hoek * Math.PI / 180);
    const r = maat / 2;
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.72, r); ctx.lineTo(0, r * 0.5); ctx.lineTo(-r * 0.72, r); ctx.closePath();
    ctx.fillStyle = kleur; ctx.fill(); ctx.restore();
  }

  // ── Weerblok: symbool + temperatuur, daaronder wind, daaronder plaatsnaam ──
  function blokMaat(ctx, u, w, naam, metNaam) {
    const tempTekst = w.temp == null ? '–' : String(w.temp);
    ctx.font = '700 ' + 80 * u + 'px ' + FONT; const tw = ctx.measureText(tempTekst).width;
    ctx.font = '700 ' + 38 * u + 'px ' + FONT; const cw = ctx.measureText('°C').width;
    const rij = 100 * u + 4 * u + tw + 2 * u + cw;
    const windTekst = w.bft == null ? 'wind –' : K.windTekst(w);
    ctx.font = '700 ' + 31 * u + 'px ' + FONT; const ww = ctx.measureText(windTekst).width;
    const heeftPijl = w.bft > 0 && w.graden != null;
    const pil = ww + (heeftPijl ? 44 * u : 0) + 34 * u;
    let nw = 0;
    if (metNaam) { ctx.font = '600 ' + 27 * u + 'px ' + FONT; nw = ctx.measureText(naam).width; }
    const breed = Math.max(rij, pil, nw), hoog = 100 * u + 6 * u + 50 * u + (metNaam ? 40 * u : 0);
    return { tempTekst, tw, cw, rij, windTekst, ww, heeftPijl, pil, nw, breed, hoog };
  }
  function tekenBlok(ctx, T, u, cx, cy, w, naam, metNaam, nacht, m) {
    const top = cy - m.hoog / 2;
    // rij 1: symbool + temperatuur
    let x = cx - m.rij / 2;
    symbool(ctx, T, w.sym, nacht, x, top, 100 * u);
    x += 104 * u;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    const basis = top + 78 * u;
    ctx.font = '700 ' + 80 * u + 'px ' + FONT;
    ctx.strokeStyle = T.halo; ctx.lineWidth = 9 * u; ctx.strokeText(m.tempTekst, x, basis);
    ctx.fillStyle = w.temp == null ? T.leeg : T.tekst; ctx.fillText(m.tempTekst, x, basis);
    ctx.font = '700 ' + 38 * u + 'px ' + FONT;
    ctx.lineWidth = 7 * u; ctx.strokeText('°C', x + m.tw + 2 * u, basis - 30 * u);
    ctx.fillText('°C', x + m.tw + 2 * u, basis - 30 * u);
    // rij 2: wind
    const py = top + 106 * u, ph = 50 * u, px = cx - m.pil / 2;
    afgerond(ctx, px, py, m.pil, ph, ph / 2);
    ctx.fillStyle = T.pil; ctx.fill(); ctx.lineWidth = Math.max(1.5, 2 * u); ctx.strokeStyle = w.bft == null ? T.leeg : T.pilRand; ctx.stroke();
    let tx = px + 17 * u;
    if (m.heeftPijl) { pijl(ctx, tx + 15 * u, py + ph / 2, 30 * u, K.pijlHoek(w.graden), T.accent); tx += 44 * u; }
    ctx.font = '700 ' + 31 * u + 'px ' + FONT; ctx.textBaseline = 'middle';
    ctx.fillStyle = w.bft == null ? T.leeg : T.pilTekst; ctx.fillText(m.windTekst, tx, py + ph / 2 + 2 * u);
    // rij 3: plaatsnaam
    if (metNaam) {
      ctx.font = '600 ' + 27 * u + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.strokeStyle = T.halo; ctx.lineWidth = 6 * u; ctx.strokeText(naam, cx, py + ph + 31 * u);
      ctx.fillStyle = T.tekst; ctx.fillText(naam, cx, py + ph + 31 * u);
    }
  }

  /**
   * @param canvas  doelcanvas (krijgt de exportmaat van het formaat)
   * @param o {formaat, geo, frame:{titel, ondertitel, datum, nacht}, waarden:{loc:{sym,temp,bft,richting,graden}}, coords:{loc:[lon,lat]},
   *           offsets:{loc:[dx,dy]}, namen:boolean, logo:{modus:'geen'|'woordmerk'|'beeld', img}, bron:string, markeer:loc|null}
   * @returns {blokken:{loc:{x,y,w,h}}, buitenBeeld:[loc]}
   */
  function teken(canvas, o) {
    const F = K.FORMATEN[o.formaat], L = LAYOUT[o.formaat], nacht = !!o.frame.nacht, T = THEMA[nacht ? 'nacht' : 'dag'], P = projectie(L);
    if (canvas.width !== F.w || canvas.height !== F.h) { canvas.width = F.w; canvas.height = F.h; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
    ctx.drawImage(basiskaart(o.formaat, nacht, o.geo), 0, 0);
    const u = L.k / 385, links = (L.paneel || 0) + 10, blokken = {}, buitenBeeld = [];

    for (const loc of K.LOCATIES) {
      const w = o.waarden[loc.id], c = o.coords[loc.id]; if (!w || !c) continue;
      const m = blokMaat(ctx, u, w, loc.naam, o.namen);
      const off = (o.offsets && o.offsets[loc.id]) || loc.off;
      let cx = P.x(c[0]) + off[0] * 230 * u, cy = P.y(c[1]) + off[1] * 190 * u;
      // Binnen beeld houden (labels mogen schuiven, de kaart niet).
      const x0 = cx, y0 = cy;
      cx = Math.min(Math.max(cx, links + m.breed / 2), F.w - 10 - m.breed / 2);
      cy = Math.min(Math.max(cy, 10 + m.hoog / 2), F.h - 10 - m.hoog / 2);
      if (Math.abs(cx - x0) > 0.5 || Math.abs(cy - y0) > 0.5) buitenBeeld.push(loc.id);
      tekenBlok(ctx, T, u, cx, cy, w, loc.naam, o.namen, nacht, m);
      blokken[loc.id] = { x: cx - m.breed / 2, y: cy - m.hoog / 2, w: m.breed, h: m.hoog };
    }

    // Titel, datum, bron en merk
    const t = L.titel, s = t.s;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    ctx.fillStyle = T.accent; ctx.fillRect(t.x, t.y, 64 * s, 8 * s);
    let y = t.y + 8 * s + 84 * s;
    const m1 = passend(ctx, o.frame.titel, '700', 92 * s, t.max);
    ctx.fillStyle = T.tekst; ctx.fillText(o.frame.titel, t.x, y);
    y += 16 * s + 40 * s;
    if (o.frame.ondertitel) { passend(ctx, o.frame.ondertitel, '600', 40 * s, t.max); ctx.fillText(o.frame.ondertitel, t.x, y); y += 44 * s; }
    if (o.frame.datum) { passend(ctx, o.frame.datum, '500', 30 * s, t.max); ctx.fillStyle = T.zacht; ctx.fillText(o.frame.datum, t.x, y); }
    void m1;
    if (o.bron) {
      const maat = L.paneel ? 21 : 23 * s + 2;
      ctx.font = '500 ' + maat + 'px ' + FONT; ctx.fillStyle = L.paneel ? T.zacht : T.tekst;
      if (L.paneel) {
        const d = o.bron.split(' · '); ctx.fillText(d[0], L.voet.x, L.voet.y - 28); ctx.fillText(d.slice(1).join(' · '), L.voet.x, L.voet.y);
      } else {
        ctx.strokeStyle = nacht ? T.buur : T.buur; ctx.lineWidth = 5; ctx.strokeText('Bron: ' + o.bron, L.voet.x, L.voet.y); ctx.fillText('Bron: ' + o.bron, L.voet.x, L.voet.y);
      }
    }
    // Copyright: vast op elke kaart, zelfde stijl als de bronregel.
    {
      const maat = L.paneel ? 21 : 23 * s + 2;
      ctx.font = '500 ' + maat + 'px ' + FONT; ctx.fillStyle = L.paneel ? T.zacht : T.tekst;
      if (L.paneel) { ctx.textAlign = 'left'; ctx.fillText(COPYRIGHT, L.voet.x, L.voet.y - (o.bron ? 62 : 0)); }
      else { ctx.textAlign = 'right'; ctx.strokeStyle = T.buur; ctx.lineWidth = 5; ctx.strokeText(COPYRIGHT, F.w - L.voet.x, L.voet.y); ctx.fillText(COPYRIGHT, F.w - L.voet.x, L.voet.y); }
      ctx.textAlign = 'left';
    }
    const logo = o.logo || { modus: 'geen' };
    if (logo.modus === 'beeld' && logo.img && logo.img.width) {
      const maxW = L.paneel ? 220 : 190 * s + 20, maxH = L.paneel ? 110 : 100 * s + 10;
      const f = Math.min(maxW / logo.img.width, maxH / logo.img.height), w = Math.round(logo.img.width * f), h = Math.round(logo.img.height * f);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(logo.img, L.paneel ? L.merk.x : L.merk.x - w, L.merk.y, w, h);
    } else if (logo.modus === 'woordmerk') {
      ctx.font = '700 ' + (L.paneel ? 34 : 34 * s) + 'px ' + FONT; ctx.textAlign = L.paneel ? 'left' : 'right'; ctx.fillStyle = T.tekst;
      const by = L.merk.y + 30 * s;
      ctx.fillText('weerlab', L.merk.x - (L.paneel ? 0 : ctx.measureText('.nl').width), by);
      ctx.fillStyle = T.accent; if (L.paneel) ctx.fillText('.nl', L.merk.x + ctx.measureText('weerlab').width, by); else ctx.fillText('.nl', L.merk.x, by);
    }
    if (o.markeer && blokken[o.markeer]) {
      const b = blokken[o.markeer];
      ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = T.accent; afgerond(ctx, b.x - 8, b.y - 8, b.w + 16, b.h + 16, 14); ctx.stroke(); ctx.setLineDash([]);
    }
    return { blokken, buitenBeeld };
  }

  root.SocialKaart = { teken, symbool, THEMA, LAYOUT, wisCache: () => basisCache.clear() };
})(typeof globalThis === 'object' ? globalThis : this);
