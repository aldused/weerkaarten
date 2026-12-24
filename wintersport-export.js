/* Downloads van de wintersport-vierdaagse: PNG (1920×1080 en 4K), PDF, CSV, Excel en JSON.
   Geen externe bibliotheken. Getekend uit hetzelfde tabelmodel als de pagina (WSNiveau.tabel). */
(function (root) {
  "use strict";
  var N = root.WSNiveau || (typeof require === "function" ? require("./wintersport-niveaus.js") : null);
  var B = 1920, HOOG = 1080, M = 60, LICHT = "#c9d6f7", WIT = "#ffffff";
  var ok = Number.isFinite, enc = new TextEncoder();
  var SOORTEN = [["dorp", "Dorp"], ["top", "Bergtop"], ["gebied", "Skigebied"], ["alle", "Alle drie weergaven"], ["sneeuw", "Sneeuwgegevens"], ["lawine", "Lawinebericht"]];
  var FORMATEN = [["png", "PNG 1920 × 1080"], ["png4k", "PNG 4K (3840 × 2160)"], ["pdf", "PDF"], ["csv", "CSV"], ["xlsx", "Excel"], ["json", "JSON"]];

  // ---------------------------------------------------------------- bestandsnamen
  function deel(s) {
    return s.replace(/\s*\([^)]*\)/g, "").split(/\s+[\/–-]\s+/)[0].normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ł/g, "l").replace(/Ł/g, "L")
      .split(/[^A-Za-z0-9]+/).filter(Boolean).map(function (w) { return w[0].toUpperCase() + w.slice(1).toLowerCase(); }).join("-").slice(0, 48);
  }
  function bestandsnaam(doc, soort, ext) {
    var naam = { dorp: "Dorp", top: "Bergtop", gebied: "Skigebied", alle: "Alle-weergaven", sneeuw: "Sneeuwgegevens", lawine: "Lawinebericht" }[soort];
    var d = new Intl.DateTimeFormat("sv-SE", { timeZone: doc.tijdzone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(doc.gegenereerd));
    return "Weerlab_" + deel(soort === "gebied" || soort === "lawine" || soort === "sneeuw" ? doc.skigebied : doc.naam) + "_" + naam + "_" + d + "." + ext;
  }

  // ---------------------------------------------------------------- zip, xlsx, pdf, csv
  var CRC = (function () { var t = [], n, k, c; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function plak(d) { var n = d.reduce(function (a, x) { return a + x.length; }, 0), o = new Uint8Array(n), p = 0; d.forEach(function (x) { o.set(x, p); p += x.length; }); return o; }
  function zip(bestanden) {
    var d = new Date(), tijd = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, dag = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate(), uit = [], mid = [], pos = 0;
    bestanden.forEach(function (f) {
      var nm = enc.encode(f.naam), c = crc(f.data), h = new DataView(new ArrayBuffer(30)), m = new DataView(new ArrayBuffer(46));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [8, 0, 2], [10, tijd, 2], [12, dag, 2], [14, c, 4], [18, f.data.length, 4], [22, f.data.length, 4], [26, nm.length, 2], [28, 0, 2]].forEach(function (x) { x[2] === 4 ? h.setUint32(x[0], x[1], true) : h.setUint16(x[0], x[1], true); });
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [12, tijd, 2], [14, dag, 2], [16, c, 4], [20, f.data.length, 4], [24, f.data.length, 4], [28, nm.length, 2], [42, pos, 4]].forEach(function (x) { x[2] === 4 ? m.setUint32(x[0], x[1], true) : m.setUint16(x[0], x[1], true); });
      uit.push(new Uint8Array(h.buffer), nm, f.data); mid.push(new Uint8Array(m.buffer), nm); pos += 30 + nm.length + f.data.length;
    });
    var dir = plak(mid), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, bestanden.length, true); e.setUint16(10, bestanden.length, true); e.setUint32(12, dir.length, true); e.setUint32(16, pos, true);
    return plak(uit.concat([dir, new Uint8Array(e.buffer)]));
  }
  function xml(s) { return String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function kolomnaam(i) { var s = ""; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }
  function xlsx(bladen) {
    var kop = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', f = [], t = function (n, s) { f.push({ naam: n, data: enc.encode(kop + s) }); };
    t("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + bladen.map(function (b, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") + "</Types>");
    t("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    t("xl/workbook.xml", '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + bladen.map(function (b, i) { return '<sheet name="' + xml(b.naam.slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + "</sheets></workbook>");
    t("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + bladen.map(function (b, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") + '<Relationship Id="rId' + (bladen.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    t("xl/styles.xml", '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF152D7C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf></cellXfs></styleSheet>');
    bladen.forEach(function (b, i) {
      var br = b.kop.map(function (k, j) { return Math.min(60, Math.max(10, Math.max.apply(null, b.rijen.map(function (r) { return r[j] === null || r[j] === undefined ? 0 : String(r[j]).length; }).concat([Math.ceil(String(k).length / 2)])) + 2)); });
      t("xl/worksheets/sheet" + (i + 1) + ".xml", '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + br.map(function (w, j) { return '<col min="' + (j + 1) + '" max="' + (j + 1) + '" width="' + w + '" customWidth="1"/>'; }).join("") + "</cols><sheetData>" +
        [b.kop].concat(b.rijen).map(function (r, n) { return '<row r="' + (n + 1) + '"' + (n ? "" : ' ht="32" customHeight="1"') + ">" + r.map(function (v, j) { var ref = kolomnaam(j) + (n + 1), st = n ? "" : ' s="1"'; return v === null || v === undefined || v === "" ? "" : typeof v === "number" ? '<c r="' + ref + '"' + st + "><v>" + v + "</v></c>" : '<c r="' + ref + '" t="inlineStr"' + st + '><is><t xml:space="preserve">' + xml(v) + "</t></is></c>"; }).join("") + "</row>"; }).join("") + "</sheetData></worksheet>");
    });
    return zip(f);
  }
  function pdf(paginas) {   // paginas: [{jpeg, b, h}]; paginavullend 16:9, dus geen witte randen
    var d = [], pos = 0, xref = [], s = function (x) { var b = typeof x === "string" ? enc.encode(x) : x; d.push(b); pos += b.length; };
    var obj = function (n, f) { xref[n] = pos; s(n + " 0 obj\n"); f(); s("\nendobj\n"); };
    s("%PDF-1.4\n");
    obj(1, function () { s("<</Type/Catalog/Pages 2 0 R>>"); });
    obj(2, function () { s("<</Type/Pages/Count " + paginas.length + "/Kids[" + paginas.map(function (p, i) { return 3 + i * 3 + " 0 R"; }).join(" ") + "]>>"); });
    paginas.forEach(function (p, i) {
      var n = 3 + i * 3, c = "q 960 0 0 540 0 0 cm /I Do Q";
      obj(n, function () { s("<</Type/Page/Parent 2 0 R/MediaBox[0 0 960 540]/Resources<</XObject<</I " + (n + 2) + " 0 R>>>>/Contents " + (n + 1) + " 0 R>>"); });
      obj(n + 1, function () { s("<</Length " + c.length + ">>stream\n" + c + "\nendstream"); });
      obj(n + 2, function () { s("<</Type/XObject/Subtype/Image/Width " + p.b + "/Height " + p.h + "/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length " + p.jpeg.length + ">>stream\n"); s(p.jpeg); s("\nendstream"); });
    });
    var start = pos, n = xref.length;
    s("xref\n0 " + n + "\n0000000000 65535 f \n"); for (var i = 1; i < n; i++) s(String(xref[i]).padStart(10, "0") + " 00000 n \n");
    s("trailer<</Size " + n + "/Root 1 0 R>>\nstartxref\n" + start + "\n%%EOF");
    return plak(d);
  }
  function csv(kop, rijen) {   // puntkomma en decimale komma: opent direct goed in Nederlandstalig Excel
    var c = function (v) { if (v === null || v === undefined) return ""; if (typeof v === "number") return String(v).replace(".", ","); v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return enc.encode("﻿" + [kop].concat(rijen).map(function (r) { return r.map(c).join(";"); }).join("\r\n") + "\r\n");
  }

  // ---------------------------------------------------------------- tabelgegevens
  function rijenWeer(doc, v) { return { kop: N.VELDEN.map(function (f) { return f[1]; }), rijen: N.gegevens(doc, v).map(function (r) { return N.VELDEN.map(function (f) { return r[f[0]]; }); }) }; }
  function rijenSneeuw(doc) {
    return { kop: ["Waar", "Meetpunt", "Hoogte (m)", "Sneeuwhoogte (cm)", "Verse sneeuw 24 uur volgens dienst (cm)", "Verandering sneeuwhoogte 24 uur (cm)", "Gemeten (UTC)", "Methode", "Bron"],
      rijen: N.sneeuwmetingen(doc).map(function (x) { var s = x.s; return [x.waar, s.naam, Math.round(s.hoogte), s.hs, s.hn24, s.hs_d24, s.tijd, s.methode, s.net]; }) };
  }
  function rijenLawine(doc) {
    var L = N.lawineNu(doc.lawine), uit = [];
    L.actueel.forEach(function (g) {
      (g.niveaus.length ? g.niveaus : [{ niveau: null, reden: null }]).forEach(function (n) {
        uit.push([g.dienst, g.regios.map(function (r) { return r.naam || r.id; }).join(", "), n.niveau, n.niveau ? N.NIVEAU[n.niveau].naam : N.reden(n.reden), N.grens(n), N.dagdeel(n.dagdeel) || "hele periode",
          g.problemen.filter(function (p) { return N.PROBLEEM[p.type]; }).map(function (p) { return N.PROBLEEM[p.type] + " (" + N.grens(p).toLowerCase() + (N.hellingen(p.hellingen) ? ", " + N.hellingen(p.hellingen) : "") + ")"; }).join("; "), g.tendens.map(function (t) { return N.TENDENS[t.richting]; }).join(", "), g.van, g.tot, g.gepubliceerd, g.link]);
      });
    });
    if (!uit.length) uit.push([N.GEEN_BERICHT, null, null, null, null, null, null, null, null, null, null, null]);
    return { kop: ["Dienst", "Regio", "Gevarenniveau", "Betekenis", "Hoogte", "Dagdeel", "Lawineproblemen", "Tendens volgens de dienst", "Geldig van (UTC)", "Geldig tot (UTC)", "Gepubliceerd (UTC)", "Volledig bericht"], rijen: uit };
  }
  function weergaven(doc, soort) { return (soort === "alle" ? ["dorp", "top", "gebied"] : [soort]).filter(function (v) { return N.heeft(doc, v); }); }

  // ---------------------------------------------------------------- tekenen
  function fontReeks(g, px) { return g + " " + px + 'px "DM Sans", system-ui, sans-serif'; }
  function Teken(c, schaal) {
    var x = c.getContext("2d"); x.scale(schaal, schaal); x.textBaseline = "alphabetic";
    var o = { x: x };
    o.t = function (s, px, py, gr, kl, lijn, gew, max) {
      x.font = fontReeks(gew || 500, gr); x.fillStyle = kl || WIT; x.textAlign = lijn || "left"; s = String(s);
      if (max) { while (gr > 13 && x.measureText(s).width > max) { gr -= 1; x.font = fontReeks(gew || 500, gr); } if (x.measureText(s).width > max) { while (s.length > 2 && x.measureText(s + "…").width > max) s = s.slice(0, -1); s = s.trim() + "…"; } }
      x.fillText(s, px, py); return x.measureText(s).width;
    };
    o.maat = function (s, gr, gew) { x.font = fontReeks(gew || 500, gr); return x.measureText(s).width; };
    o.regels = function (s, gr, max, gew) { x.font = fontReeks(gew || 500, gr); var uit = [], r = ""; String(s).split(/\s+/).forEach(function (w) { var p = r ? r + " " + w : w; if (r && x.measureText(p).width > max) { uit.push(r); r = w; } else r = p; }); if (r) uit.push(r); return uit; };
    o.lijn = function (a, b, c2, d, kl) { x.strokeStyle = kl; x.lineWidth = 1.5; x.beginPath(); x.moveTo(a, b); x.lineTo(c2, d); x.stroke(); };
    o.icoon = function (im, px, py, m) { if (im) x.drawImage(im, px, py, m, m); };
    return o;
  }
  var beelden = {};
  function beeld(naam, hoek, kleur) {
    var k = naam + "|" + hoek + "|" + kleur;
    return beelden[k] || (beelden[k] = new Promise(function (ja) {
      var im = new Image(); im.onload = function () { ja(im); }; im.onerror = function () { ja(null); };
      im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(N.svg(naam, hoek).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" ').replace(/currentColor/g, kleur));
    }));
  }
  function tegel(T, n, px, py, m) {
    var x = T.x;
    if (n === 5) { for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? "#ff0000" : "#000000"; x.fillRect(px + i * m / 4, py + j * m / 4, m / 4, m / 4); } }
    else { x.fillStyle = n ? N.NIVEAU[n].kleur : "#ffffff"; x.fillRect(px, py, m, m); }
    x.strokeStyle = "rgba(0,0,0,.6)"; x.lineWidth = 1.5; x.strokeRect(px, py, m, m);
    if (n === 5) { x.lineWidth = m * 0.12; x.strokeStyle = "#000"; x.font = fontReeks(800, m * 0.66); x.textAlign = "center"; x.strokeText("5", px + m / 2, py + m * 0.74); }
    T.t(n || "?", px + m / 2, py + m * 0.74, m * 0.66, n === 4 || n === 5 ? "#fff" : "#111", "center", 800);
  }
  function kader(T, doc, titel, sub) {
    var x = T.x, g = x.createLinearGradient(0, 0, 0, HOOG);
    g.addColorStop(0, "#152d7c"); g.addColorStop(0.72, "#14286a"); g.addColorStop(1, "#101d44");
    x.fillStyle = g; x.fillRect(0, 0, B, HOOG);
    T.t(titel, M, 92, 56, WIT, "left", 750, B - 2 * M - 420);
    T.t(sub, M, 134, 27, LICHT, "left", 500, B - 2 * M - 420);
    T.t("Weerlab", B - M, 84, 40, WIT, "right", 800);
    T.t("Uitgifte " + N.tijd(doc.gegenereerd), B - M, 118, 21, LICHT, "right");
    T.t("weerlab.nl", B - M, 146, 19, LICHT, "right");
  }
  function voet(T, s) { T.t(s, M, HOOG - 28, 17, LICHT, "left", 500, B - 2 * M); }
  function bronregel(doc, v) {
    var m = {}; (v === "gebied" ? [].concat.apply([], doc.gebied.zones.map(function (z) { return z.dagen; })) : doc[v].dagen).forEach(function (d) { if (d) (d.modellen || [d.model, d.model_t]).forEach(function (k) { if (k) m[k] = 1; }); });
    return "Bronnen: " + Object.keys(m).join(", ") + ", ECMWF-ensemble (neerslagkans). Runs: " + Object.keys(doc.runs).map(function (k) { return k + " " + N.run(doc.runs[k]); }).join(", ") + ". Berekening: Weerlab.";
  }
  function lawineStrook(T, doc, y, h) {
    var L = N.lawineNu(doc.lawine), a = L.actueel.slice(0, 3), b = B - 2 * M;
    T.x.fillStyle = "rgba(255,255,255,.09)"; T.x.fillRect(M, y, b, h);
    T.t("Actueel lawinegevaar", M + 18, y + 32, 22, WIT, "left", 750);
    if (!a.length) { T.t(N.GEEN_BERICHT, M + 18, y + 68, 22, WIT); return; }
    var br = (b - 36) / a.length;
    a.forEach(function (g, i) {
      var px = M + 18 + i * br, ns = N.volgorde(g.niveaus).slice(0, 4), m = 42, p2 = px;
      ns.forEach(function (n) {
        tegel(T, n.niveau, p2, y + 46, m);
        var dd = N.dagdeel(n.dagdeel), w = Math.max(T.maat(n.niveau ? N.NIVEAU[n.niveau].naam : "Geen niveau", 19, 700), T.maat(N.grens(n) + (dd ? ", " + dd : ""), 16)), mx = (br - 20) / ns.length - m - 22;
        T.t(n.niveau ? N.NIVEAU[n.niveau].naam : "Geen niveau", p2 + m + 10, y + 64, 19, WIT, "left", 700, mx);
        T.t(N.grens(n) + (dd ? ", " + dd : ""), p2 + m + 10, y + 85, 16, LICHT, "left", 500, mx);
        p2 += m + 10 + Math.min(w, mx) + 22;
      });
      T.t(g.dienst + ": " + g.regios.map(function (r) { return r.naam || r.id; }).join(", "), px, y + 112, 16, LICHT, "left", 500, br - 24);
      T.t("Geldig " + N.tijd(g.van, doc.tijdzone) + " tot " + N.tijd(g.tot, doc.tijdzone), px, y + 133, 16, LICHT, "left", 500, br - 24);
    });
    T.t((L.actueel.length > 3 ? "Meer regio's op weerlab.nl. " : "") + "Regionaal bericht; zegt niets over een afzonderlijke helling of piste.", B - M - 18, y + 32, 16, LICHT, "right");
  }
  async function paginaWeer(T, doc, v, uitgebreid, lawine) {
    var t = N.tabel(doc, v, uitgebreid), x = T.x;
    kader(T, doc, t.titel, t.sub + (v === "gebied" ? "" : " · " + doc.skigebied));
    var lh = lawine ? 146 : 0, onder = HOOG - 58 - lh - (lh ? 16 : 0), noten = [];
    var vol = t.rijen.length > 13;
    (vol ? [t.noten.join(" ")] : t.noten).forEach(function (n) { if (n) T.regels(n, 18, B - 2 * M).forEach(function (r) { noten.push(r); }); });
    noten = noten.slice(0, vol ? 2 : 5);
    var y0 = vol ? 160 : 172, kop = vol ? 56 : 66, n = t.rijen.length - 1, ruimte = onder - y0 - kop - noten.length * 25 - 12, weerH = vol ? 92 : Math.min(130, Math.max(78, ruimte * 0.2)), rh = Math.min(82, (ruimte - weerH) / n);
    weerH = Math.min(170, ruimte - rh * n);
    var lb = 400, kb = (B - 2 * M - lb) / 4, kx = function (i) { return M + lb + kb * (i + 0.5); }, ye = y0 + kop + weerH + rh * n, compact = rh < 56;
    for (var i = 0; i <= 4; i++) T.lijn(M + lb + kb * i, y0, M + lb + kb * i, ye, "rgba(255,255,255,.4)");
    t.kolommen.forEach(function (k, j) { T.t(k.dag + " " + k.dd + (k.onvolledig ? " *" : ""), kx(j), y0 + 40, 29, WIT, "center", 750, kb - 16); });
    var y = y0 + kop;
    for (var r = 0; r < t.rijen.length; r++) {
      var rij = t.rijen[r], h = r ? rh : weerH, my = y + h / 2, g = Math.min(28, rh * 0.62), kl = Math.min(17, g * 0.76);
      if (r) T.lijn(M, y, B - M, y, "rgba(255,255,255,.14)");
      if (rij.icoon) T.icoon(await beeld(rij.icoon, null, "#a9c1ff"), M, my - g * 0.65, g * 1.3);
      if (compact) { var w = T.t(rij.label, M + 46, my + g * 0.34, Math.min(22, g), WIT, "left", 650); if (rij.sub) T.t(rij.sub, M + 46 + w + 10, my + g * 0.34, 16, LICHT, "left", 500, lb - w - 70); }
      else { T.t(rij.label, M + 46, my + (rij.sub ? -2 : 8), 23, WIT, "left", 650, lb - 60); if (rij.sub) T.t(rij.sub, M + 46, my + 21, 16, LICHT, "left", 500, lb - 60); }
      for (var j = 0; j < 4; j++) {
        var c = rij.cellen[j], cx = kx(j);
        if (!r) { var m = Math.min(130, h - 34); if (c.icoon) T.icoon(await beeld(c.icoon, null, "#ffffff"), cx - m / 2, y + 2, m); T.t(c.t, cx, y + h - 10, 19, "#dfe7fb", "center", 500, kb - 12); continue; }
        var kleur = c.accent ? "#9fe7ff" : c.t === "droog" || c.t === "—" ? "#b7c5ea" : WIT, gg = c.groot ? g * 1.12 : g, tekst = c.t + (c.ster ? " " + c.ster : ""), pijl = c.icoon === "pijl" && ok(c.hoek) ? g * 1.25 : 0;
        if (compact || pijl) {
          var w1 = T.maat(tekst, gg, 700), w2 = c.s ? T.maat(c.s, kl) + 10 : 0, tot = (pijl ? pijl + 8 : 0) + w1 + w2, f = Math.min(1, (kb - 16) / tot), px = cx - tot * f / 2;
          if (pijl) { T.icoon(await beeld("pijl", c.hoek, "#ffffff"), px, my - pijl / 2, pijl); px += (pijl + 8) * f; }
          px += T.t(tekst, px, my + gg * 0.34, gg * f, kleur, "left", 700); if (c.s) T.t(c.s, px + 10 * f, my + gg * 0.34, kl * f, LICHT);
        } else { T.t(tekst, cx, my + (c.s ? 0 : gg * 0.34), gg, kleur, "center", 700, kb - 12); if (c.s) T.t(c.s, cx, my + kl + 6, kl, LICHT, "center", 500, kb - 12); }
      }
      y += h;
    }
    noten.forEach(function (s, k) { T.t(s, M, ye + 28 + k * 25, 18, "#dfe7fb"); });
    if (lawine) lawineStrook(T, doc, HOOG - 58 - lh, lh);
    voet(T, bronregel(doc, v));
  }
  function paginaSneeuw(T, doc) {
    kader(T, doc, "Actuele sneeuwhoogte " + doc.naam.replace(/\s*\([^)]*\)\s*$/, ""), doc.skigebied + " · " + N.LAND[doc.land]);
    var m = N.sneeuwmetingen(doc), kx = [M, 820, 1010, 1260, 1580], y = 230;
    if (!m.length) T.t("Geen actuele sneeuwmeting van een open meetnet in dit gebied.", M, 300, 30);
    else {
      ["Meetpunt", "Hoogte", "Sneeuwhoogte", "Laatste 24 uur", "Gemeten"].forEach(function (s, i) { T.t(s, kx[i], y, 22, LICHT, "left", 650); });
      m.slice(0, 10).forEach(function (x) {
        T.lijn(M, y + 26, B - M, y + 26, "rgba(255,255,255,.2)"); y += 74; var n = N.nieuw(x.s);
        T.t(x.s.naam, kx[0], y - 6, 27, WIT, "left", 700, 720); T.t(x.waar + " · " + x.s.net, kx[0], y + 16, 16, LICHT, "left", 500, 720);
        T.t(Math.round(x.s.hoogte) + " m", kx[1], y + 4, 25); T.t(N.cm(x.s.hs), kx[2], y + 4, 30, WIT, "left", 750); T.t(n.t, kx[3], n.s ? y - 6 : y + 4, 25, WIT, "left", 650); if (n.s) T.t(n.s, kx[3], y + 16, 15, LICHT, "left", 500, 300);
        T.t(N.tijd(x.s.tijd, doc.tijdzone), kx[4], y + 4, 22, WIT, "left", 500, 280);
      });
    }
    T.t("Meetveld met natuurlijke sneeuw; de laag op geprepareerde pistes kan sterk afwijken. Een verandering van de sneeuwhoogte kan ook inklinken of smelt zijn.", M, HOOG - 62, 18, "#dfe7fb", "left", 500, B - 2 * M);
    voet(T, "Bronnen: " + (m.map(function (x) { return x.s.net; }).filter(function (a, i, l) { return l.indexOf(a) === i; }).join(", ") || "geen meetstation beschikbaar") + ".");
  }
  function paginaLawine(T, doc) {
    kader(T, doc, "Actueel lawinegevaar " + doc.skigebied.split(" / ")[0], doc.naam + " · " + N.LAND[doc.land]);
    var L = N.lawineNu(doc.lawine), a = L.actueel.slice(0, 3), br = (B - 2 * M) / Math.max(1, a.length);
    if (!a.length) T.t(N.GEEN_BERICHT, M, 300, 32, WIT, "left", 650, B - 2 * M);
    a.forEach(function (g, i) {
      var px = M + i * br, mx = br - 40, y = 220; if (i) T.lijn(px - 20, 190, px - 20, HOOG - 110, "rgba(255,255,255,.4)");
      T.regels(g.regios.map(function (r) { return r.naam || r.id; }).join(" · "), 28, mx, 750).slice(0, 2).forEach(function (s) { T.t(s, px, y, 28, WIT, "left", 750); y += 34; });
      T.t(g.dienst, px, y, 21, LICHT, "left", 500, mx); y += 26;
      if (!g.niveaus.length) { T.t("Geen gevarenniveau in dit bericht.", px, y + 24, 22); y += 50; }
      N.volgorde(g.niveaus).slice(0, 5).forEach(function (n) { var dd = N.dagdeel(n.dagdeel); tegel(T, n.niveau, px, y, 66); T.t(n.niveau ? n.niveau + " · " + N.NIVEAU[n.niveau].naam : N.reden(n.reden), px + 84, y + 30, 27, WIT, "left", 750, mx - 84); T.t(N.grens(n) + (dd ? ", " + dd : ""), px + 84, y + 57, 20, LICHT, "left", 500, mx - 84); y += 80; });
      y += 16;
      var pr = g.problemen.filter(function (p) { return N.PROBLEEM[p.type]; }); if (pr.length) { T.t("Lawineproblemen", px, y + 14, 21, LICHT, "left", 650); y += 46; }
      pr.slice(0, 5).forEach(function (p) { var hl = N.hellingen(p.hellingen), dd = N.dagdeel(p.dagdeel); T.t(N.PROBLEEM[p.type], px, y, 24, WIT, "left", 700, mx); T.t(N.grens(p) + (hl ? " · hellingen: " + hl : "") + (dd ? " · " + dd : ""), px, y + 26, 18, LICHT, "left", 500, mx); y += 62; });
      if (g.tendens.length) { T.t("Tendens volgens de dienst: " + g.tendens.map(function (t) { return N.TENDENS[t.richting]; }).join(", "), px, y + 6, 20, WIT, "left", 600, mx); }
      T.t("Geldig " + N.tijd(g.van, doc.tijdzone) + " tot " + N.tijd(g.tot, doc.tijdzone), px, HOOG - 142, 19, WIT, "left", 600, mx);
      T.t((g.link || "").replace(/^https:\/\//, ""), px, HOOG - 116, 16, LICHT, "left", 500, mx);
    });
    T.t(N.REGIONAAL + " Lees altijd het volledige bericht." + (L.actueel.length > 3 ? " Nog " + (L.actueel.length - 3) + " andere regio('s) op weerlab.nl." : ""), M, HOOG - 62, 19, "#dfe7fb", "left", 500, B - 2 * M);
    voet(T, "Gevarenniveaus en problemen 1 op 1 overgenomen van de genoemde dienst (via EAWS). Samenvatting in het Nederlands: Weerlab.");
  }
  async function canvasVoor(doc, soort, o, schaal) {
    var c = document.createElement("canvas"); c.width = B * schaal; c.height = HOOG * schaal;
    await Promise.all([500, 600, 700, 800].map(function (g) { return document.fonts.load(fontReeks(g, 30), "Weerlab ñüé−°"); })).catch(function () {});
    var T = Teken(c, schaal);
    if (soort === "sneeuw") paginaSneeuw(T, doc); else if (soort === "lawine") paginaLawine(T, doc); else await paginaWeer(T, doc, soort, o.uitgebreid, o.lawine);
    return c;
  }
  async function bytes(c, type, q) { var b = await new Promise(function (ja) { c.toBlob(ja, type, q); }); if (!b) throw new Error("afbeelding te groot voor deze browser"); return new Uint8Array(await b.arrayBuffer()); }

  // ---------------------------------------------------------------- één download samenstellen
  async function maak(doc, soort, formaat, o) {
    var delen = soort === "sneeuw" || soort === "lawine" ? [soort] : weergaven(doc, soort), r;
    if (formaat === "png" || formaat === "png4k") {
      var sch = formaat === "png4k" ? 2 : 1, uit = [];
      for (var i = 0; i < delen.length; i++) uit.push({ naam: bestandsnaam(doc, delen[i], "png").replace(/\.png$/, sch === 2 ? "_4K.png" : ".png"), data: await bytes(await canvasVoor(doc, delen[i], o, sch), "image/png") });
      return uit.length === 1 ? Object.assign(uit[0], { type: "image/png" }) : { naam: bestandsnaam(doc, "alle", "zip"), data: zip(uit), type: "application/zip" };
    }
    if (formaat === "pdf") {
      var p = []; for (var j = 0; j < delen.length; j++) p.push({ jpeg: await bytes(await canvasVoor(doc, delen[j], o, 2), "image/jpeg", 0.93), b: B * 2, h: HOOG * 2 });
      return { naam: bestandsnaam(doc, soort, "pdf"), data: pdf(p), type: "application/pdf" };
    }
    if (formaat === "csv") {
      r = soort === "sneeuw" ? rijenSneeuw(doc) : soort === "lawine" ? rijenLawine(doc) : rijenWeer(doc, delen);
      return { naam: bestandsnaam(doc, soort, "csv"), data: csv(r.kop, r.rijen), type: "text/csv" };
    }
    if (formaat === "xlsx") {
      var bl = delen.map(function (v) { var q = v === "sneeuw" ? rijenSneeuw(doc) : v === "lawine" ? rijenLawine(doc) : rijenWeer(doc, [v]); return { naam: SOORTEN.find(function (s) { return s[0] === v; })[1], kop: q.kop, rijen: q.rijen }; });
      if (o.lawine && soort !== "lawine") bl.push(Object.assign({ naam: "Lawinebericht" }, rijenLawine(doc)));
      bl.push({ naam: "Toelichting", kop: ["Onderdeel", "Waarde"], rijen: [["Plaats", doc.naam], ["Skigebied", doc.skigebied], ["Uitgifte (UTC)", doc.gegenereerd], ["Tijdzone", doc.tijdzone]].concat(Object.keys(doc.runs).map(function (k) { return ["Run " + k, doc.runs[k]]; })).concat([["Lege cel", "Geen betrouwbare waarde beschikbaar"], ["Temperatuur", "Laagste en hoogste waarde 0-24 uur lokale tijd"], ["Wind", "Sterkste gemiddelde wind in de ski-uren, met de richting op dat moment"], ["Lawinebericht", N.REGIONAAL], ["Berekening", "Weerlab, weerlab.nl"]]) });
      return { naam: bestandsnaam(doc, soort, "xlsx"), data: xlsx(bl), type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
    }
    var basis = { bron: "Weerlab, weerlab.nl", gegenereerd: doc.gegenereerd, plaats: doc.naam, skigebied: doc.skigebied, land: doc.land, tijdzone: doc.tijdzone, runs: doc.runs };
    if (soort === "sneeuw") basis.metingen = doc.metingen; else if (soort === "lawine") basis.lawine = Object.assign({ let_op: N.REGIONAAL }, N.lawineNu(doc.lawine));
    else { basis.dagen = doc.dagen; delen.forEach(function (v) { basis[v] = doc[v]; }); if (o.lawine) basis.lawine = Object.assign({ let_op: N.REGIONAAL }, N.lawineNu(doc.lawine)); }
    return { naam: bestandsnaam(doc, soort, "json"), data: enc.encode(JSON.stringify(basis, null, 1)), type: "application/json" };
  }

  // ---------------------------------------------------------------- venster
  function open(doc, weergave, uitgebreid) {
    var d = document.createElement("dialog"); d.className = "wsn-dl"; d.setAttribute("aria-labelledby", "wsn-dl-t");
    var radio = function (naam, l, aan) { return l.map(function (x) { var uit = (x[0] === "dorp" || x[0] === "top") && !N.heeft(doc, x[0]); return '<label><input type="radio" name="' + naam + '" value="' + x[0] + '"' + (x[0] === aan ? " checked" : "") + (uit ? " disabled" : "") + ">" + x[1] + "</label>"; }).join(""); };
    d.innerHTML = '<form method="dialog"><h3 id="wsn-dl-t"></h3><fieldset><legend>Wat</legend>' + radio("wat", SOORTEN, weergave) + "</fieldset><fieldset><legend>Formaat</legend>" + radio("formaat", FORMATEN, "png") + '</fieldset><fieldset><legend>Opties</legend><label><input type="checkbox" name="lawine" checked>Met lawineblok</label><label><input type="checkbox" name="uitgebreid"' + (uitgebreid ? " checked" : "") + '>Uitgebreide tabel</label></fieldset><p class="wsn-klein" role="status"></p><div class="knoppen"><button type="button" value="sluit">Sluiten</button><button type="submit" value="ok">Downloaden</button></div></form>';
    d.querySelector("h3").textContent = "Downloaden: " + doc.naam;
    var f = d.querySelector("form"), st = d.querySelector("[role=status]"), knop = d.querySelector("[value=ok]");
    f.querySelector("[value=sluit]").onclick = function () { d.close(); };
    d.addEventListener("close", function () { d.remove(); });
    var opties = function () { var w = f.elements.wat.value, los = w === "sneeuw" || w === "lawine", beeldig = /png|pdf/.test(f.elements.formaat.value); f.elements.lawine.disabled = los || f.elements.formaat.value === "csv"; f.elements.uitgebreid.disabled = los || !beeldig; };
    f.addEventListener("change", opties); opties();
    f.addEventListener("submit", async function (e) {
      e.preventDefault(); knop.disabled = true; st.textContent = "Bestand maken…";
      try {
        var b = await maak(doc, f.elements.wat.value, f.elements.formaat.value, { lawine: f.elements.lawine.checked, uitgebreid: f.elements.uitgebreid.checked });
        var a = document.createElement("a"), u = URL.createObjectURL(new Blob([b.data], { type: b.type })); a.href = u; a.download = b.naam; document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
        st.textContent = b.naam + " is gedownload.";
      } catch (err) { st.textContent = "Downloaden is mislukt: " + err.message; }
      knop.disabled = false;
    });
    document.body.append(d); d.showModal();
  }

  var api = { open: open, maak: maak, zip: zip, xlsx: xlsx, pdf: pdf, csv: csv, bestandsnaam: bestandsnaam, rijenWeer: rijenWeer, rijenLawine: rijenLawine, rijenSneeuw: rijenSneeuw };
  if (typeof module === "object" && module.exports) module.exports = api; else root.WSExport = api;
})(typeof window === "undefined" ? globalThis : window);
