/*
 * Weerlab — centrale huisstijl voor ALLE ensemblepluimen.
 *
 * Eén bron van waarheid voor kleuren, lijndiktes, transparantie, lijnpatronen,
 * laagvolgorde en legendanamen. Pas hier iets aan (bijv. groene leden iets
 * donkerder) en alle pluimen volgen: SVG-pagina's, Chart.js-pagina's,
 * PNG-exports en de Python-scripts (die lezen het JSON-blok hieronder via
 * weerlab/pluim_theme.py).
 *
 * Lijndiktes en streeppatronen staan in CSS-pixels bij een normale
 * desktopweergave. SVG-pagina's met een groot intern canvas (bijv. A4 van
 * 2970 eenheden breed) rekenen dat om met WeerlabPluimTheme.unitFor(pageW).
 *
 * Laat het blok tussen de THEME-JSON-markers geldige JSON (dubbele quotes,
 * geen komma na het laatste item): Python leest exact dat stuk.
 */
(function (root) {
  'use strict';

  /*THEME-JSON-START*/
  const THEME = {
    "version": "2026-12-12",
    "referenceCssWidth": 1400,
    "background": "#FFFFFF",

    "operational": { "color": "#CC3333", "width": 3.2, "opacity": 1,    "dash": [],      "z": 10, "label": "Oper." },
    "control":     { "color": "#3333CC", "width": 3.2, "opacity": 1,    "dash": [],      "z": 9,  "label": "Controle" },
    "members":     { "color": "#339900", "width": 1.3, "opacity": 0.30, "dash": [],      "z": 6,  "label": "Leden" },
    "mean":        { "color": "#222222", "width": 3.0, "opacity": 1,    "dash": [2, 3],  "z": 8,  "label": "gemiddelde" },
    "median":      { "color": "#CC00FF", "width": 2.5, "opacity": 1,    "dash": [12, 6], "z": 7,  "label": "mediaan (middelste waarde)" },
    "zeroLine":    { "color": "#000000", "width": 2.5, "opacity": 1,    "dash": [],      "z": 11 },

    "grid": {
      "majorVertical": { "color": "#777777", "width": 1.2 },
      "minorVertical": { "color": "#DDDDDD", "width": 0.8, "everyHours": 6 },
      "horizontal":    { "color": "#DDDDDD", "width": 0.8 },
      "border":        { "color": "#111111", "width": 1.2 }
    },

    "temperatureZones": {
      "enabled": true,
      "belowZero": "#EAF5FF",
      "normal": "#FFFFFF",
      "aboveTen": "#FFF3F3",
      "aboveTenMonths": [11, 12, 1, 2, 3]
    },

    "typography": {
      "title": "#3D3D3D",
      "labels": "#222222",
      "metadata": "#999999"
    },

    "dayNames": ["Zo", "Ma", "Di", "Wo", "Do", "Vr", "Za"],
    "legendOrder": ["operational", "control", "members", "mean", "median"],
    "layerOrder": ["background", "temperatureZones", "horizontalGrid", "minorVertical", "majorVertical",
                   "members", "median", "mean", "control", "operational", "zeroLine", "border", "tooltip"]
  };
  /*THEME-JSON-END*/

  function hexToRgb(hex) {
    const h = String(hex).replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgba(hex, opacity) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${opacity == null ? 1 : opacity})`;
  }
  function series(kind) {
    const s = THEME[kind];
    if (!s || !s.color) throw new Error(`Onbekende pluimreeks: ${kind}`);
    return s;
  }

  /** SVG-eenheden per CSS-pixel voor een tekening die op referentiebreedte wordt getoond. */
  function unitFor(svgWidth, cssWidth) {
    return svgWidth / (cssWidth || THEME.referenceCssWidth);
  }

  /** SVG-attributen voor een reeks; unit = SVG-eenheden per CSS-pixel. */
  function svgStroke(kind, unit = 1) {
    const s = series(kind);
    const dash = s.dash && s.dash.length ? ` stroke-dasharray="${s.dash.map(v => +(v * unit).toFixed(2)).join(' ')}"` : '';
    const op = s.opacity < 1 ? ` stroke-opacity="${s.opacity}"` : '';
    // Stippels krijgen ronde koppen niet: exacte, korte streepjes zoals de referentie.
    return `stroke="${s.color}" stroke-width="${+(s.width * unit).toFixed(2)}"${op}${dash} stroke-linecap="butt" stroke-linejoin="round" fill="none"`;
  }
  function svgGrid(kind, unit = 1) {
    const g = THEME.grid[kind];
    return `stroke="${g.color}" stroke-width="${+(g.width * unit).toFixed(2)}"`;
  }

  /** Chart.js-datasetopties (lijndikte in CSS-px; Chart.js schaalt zelf voor devicePixelRatio). */
  function chartjs(kind) {
    const s = series(kind);
    return {
      borderColor: s.opacity < 1 ? rgba(s.color, s.opacity) : s.color,
      borderWidth: s.width,
      borderDash: s.dash.slice(),
      borderCapStyle: 'butt',
      borderJoinStyle: 'round',
      pointRadius: 0,
      pointHoverRadius: 0,
      tension: 0,
      cubicInterpolationMode: 'default',
      fill: false,
      backgroundColor: 'transparent',
      order: 11 - s.z  // Chart.js: lagere order = bovenop (oper 1 … leden 5)
    };
  }

  /** Canvas 2D: zet strokeStyle/lineWidth/dash; unit = canvaspixels per CSS-pixel. */
  function applyCanvas(ctx, kind, unit = 1) {
    const s = series(kind);
    ctx.strokeStyle = s.color;
    ctx.globalAlpha = s.opacity;
    ctx.lineWidth = s.width * unit;
    ctx.setLineDash((s.dash || []).map(v => v * unit));
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
  }

  /** Achtergrondkleur voor een temperatuurwaarde (alleen als zones aan staan). */
  function zoneColor(tempC) {
    const z = THEME.temperatureZones;
    if (tempC < 0) return z.belowZero;
    if (tempC > 10) return z.aboveTen;
    return z.normal;
  }

  /** Lichtrood boven 10 °C alleen in het winterhalfjaar (maanden uit aboveTenMonths). */
  function aboveTenActive(date) {
    const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
    return (THEME.temperatureZones.aboveTenMonths || []).includes(d.getUTCMonth() + 1);
  }

  /** "Za 12" in de gekozen tijdzone (standaard UTC, zoals de modeltijden). */
  function dayLabel(date, timeZone = 'UTC') {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric' }).formatToParts(date);
    const wd = parts.find(p => p.type === 'weekday').value;
    const map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const day = parts.find(p => p.type === 'day').value;
    return `${THEME.dayNames[map[wd]]} ${day}`;
  }

  const api = { theme: THEME, rgba, hexToRgb, unitFor, svgStroke, svgGrid, chartjs, applyCanvas, zoneColor, aboveTenActive, dayLabel };
  root.WEERLAB_ENSEMBLE_THEME = THEME;
  root.WeerlabPluimTheme = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
