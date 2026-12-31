const harmonieModels = new Set(['harmonie', 'harmonie46']);
const iconModels = new Set(['icond2', 'icond2ruc']);
const knmiSource = 'knmi-p1-surface-hour';
const dwdSource = 'dwd-ww-surface-hour';
const knmiTypes = [1, 2, 4, 9, 8];
const dwdTypes = [1, 2, 5, 8];

const derived = ' Zonder type van het model geldt neerslag duidelijk boven het vriespunt als regen; rond en onder het vriespunt is het type onbekend (grijs).';

// Kleuren en klassegrenzen van "Precipitation type" op woutervanbernebeek.nl (30 december 2026), geijkt
// op dezelfde HARMONIE-run en hetzelfde uur. Natte sneeuw en regen/sneeuw zijn geel;
// korrelhagel en ijskorrels apart in oranje. Zonder type: grijs.
export const precipitationIntensity = [.1, .3, .5, 1, 2, 3, 5, 10, 20, 50];
export const precipitationTicks = ['0,1', '0,3', '0,5', '1', '2', '3', '5', '10', '20', '≥50'];
const groups = {
  1: ['#d2e5fa', '#b2d3f7', '#91bff1', '#6fabeb', '#4e97e7', '#4384d0', '#3a6eb7', '#2c589e', '#1c4995', '#143781'],
  2: ['#f7ddf4', '#f1c7ed', '#e9ade5', '#e390da', '#dc78d3', '#ca63c4', '#b550ad', '#a04098', '#893083', '#701d6d'],
  4: ['#fcf2be', '#fae9a3', '#f8df7a', '#f6d454', '#f2c92c', '#dab328', '#c29d1f', '#ae8a12', '#a17a04', '#8b6605'],
  5: ['#fcd0ca', '#f9ada9', '#f38c86', '#f16c63', '#eb4a43', '#dd352c', '#c12a22', '#a81f1b', '#8a150e', '#6f0b09'],
  9: ['#fff0dd', '#ffe0bd', '#ffc68f', '#f4a765', '#e68b38', '#ce7420', '#b45f19', '#984c15', '#7e3912', '#602b10'],
  8: ['#e4e6e9', '#d3d6da', '#c1c5ca', '#aeb3b9', '#9aa0a8', '#878e97', '#747b85', '#626973', '#505761', '#40464f'],
};
export const precipitationGroups = [[1, 'Regen'], [2, 'Sneeuw'], [4, 'Mix: regen en natte sneeuw'], [9, 'Korrelhagel / ijskorrels'], [5, 'IJzel']];
export const precipitationGroup = type => type === 3 ? 4 : type === 6 ? 9 : type;
export const groupLabel = type => ({1: 'Regen', 2: 'Sneeuw', 4: 'Mix: regen en natte sneeuw', 9: 'Korrelhagel / ijskorrels', 5: 'IJzel', 8: 'Type onbekend'})[type];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export const precipitationShades = Array.from({length: 10}, (_, type) => groups[precipitationGroup(type)]?.map(rgb) || null);
// Herkenbare kleur per type voor de legenda: de klasse vanaf 2 mm/u.
export const precipitationColors = precipitationShades.map(shades => shades && shades[4]);
export const precipitationShade = (type, rate) =>
  precipitationShades[type][Math.max(0, precipitationIntensity.findLastIndex(level => rate >= level))];

// Alleen Significant weer deelt de blauwe kleur voor regen en neerslag zonder type.
export function significantColorType(type) {
  return type === 8 ? 1 : type;
}

export function precipitationKind(modelKey, step, type, rain, snow, freezingRain, icePellets) {
  if (harmonieModels.has(modelKey)) {
    return step.ptypeSource === knmiSource && knmiTypes.includes(type) ? type : 8;
  }
  if (iconModels.has(modelKey)) {
    return step.ptypeSource === dwdSource && dwdTypes.includes(type) ? type : 8;
  }
  // Onderkoelde motregen deelt de kleur van onderkoelde regen.
  if (type === 7) return 5;
  if (type >= 1 && type <= 8) return type;
  if (freezingRain > 0) return 5;
  if (icePellets > 0) return 6;
  return snow > rain ? 2 : 1;
}

// The type known by the model itself, also where the rate at that moment is dry:
// ECMWF gives the type at one moment, but the amount over the hours before it.
export function modelPhase(modelKey, step, type) {
  if (harmonieModels.has(modelKey) || iconModels.has(modelKey)) {
    const kind = precipitationKind(modelKey, step, type, 1, 0, 0, 0);
    return kind === 8 ? 0 : kind;
  }
  return type === 7 ? 5 : type >= 1 && type <= 6 ? type : 0;
}

// Without a type from the model, precipitation well above freezing is rain.
// Close to or below freezing the type stays unknown: that may be sleet, snow
// or freezing rain. The wet-bulb temperature is estimated as T - (T - Td) / 3.
export const RAIN_WET_BULB = 2;
export function fillRain(kind, temperature, dewPoint) {
  if (kind !== 8 || !Number.isFinite(temperature)) return kind;
  const wetBulb = Number.isFinite(dewPoint) ? temperature - (temperature - dewPoint) / 3 : temperature - 2;
  return wetBulb >= RAIN_WET_BULB ? 1 : kind;
}

// `filled`: the page completes missing types with fillRain.
export function precipitationLegend(modelKey, step, regional, filled = false) {
  const extra = filled ? derived : '', missing = filled ? [1, 8] : [8], prefix = filled ? '' : 'Grijs: berekende neerslag, maar ';
  if (harmonieModels.has(modelKey)) {
    return step.ptypeSource === knmiSource
      ? {types: knmiTypes, description: 'Neerslagtype uit KNMI-modelvelden voor regen, sneeuw en korrelhagel aan de grond over het voorgaande uur.' + extra}
      : {types: missing, description: (prefix || 'Berekende neerslag; ') + 'de KNMI-bron levert het neerslagtype niet voor dit uur.' + extra};
  }
  if (iconModels.has(modelKey)) {
    return step.ptypeSource === dwdSource
      ? {types: dwdTypes, description: 'Neerslagtype uit de DWD-weerdiagnose (WW) over het voorgaande uur.' + extra}
      : {types: missing, description: (prefix || 'Berekende neerslag; ') + 'de DWD-weerdiagnose ontbreekt voor dit uur.' + extra};
  }
  if (modelKey === 'arome') {
    return step.ptypeSource === 'arome-hydrometeor-hour'
      ? {types: [1, 2, 4, 9, 8], description: 'AROME: neerslagtype uit uursommen regen, sneeuw en graupel. In weinig onstabiele neerslag met een geschatte natteboltemperatuur rond het vriespunt wordt regen met graupel als smeltende mengvorm geduid; echte korrelhagel blijft apart. Dit is een meteorologische diagnose, geen afzonderlijk berekend natte-sneeuwveld.' + extra}
      : {types: missing, description: (prefix || 'Berekende neerslag; ') + 'de AROME-bron bevat nog geen afzonderlijk neerslagtype.' + extra};
  }
  if (regional) {
    return {types: [1, 2, 3, 8], description: 'Neerslagtype geschat uit temperatuur en dauwpunt.'};
  }
  return {
    types: [1, 2, 3, 4, 5, 6],
    description: step.keys.includes('ptype') ? '' : 'Bij deze stap zijn natte sneeuw en mengvormen samengevoegd met sneeuw.'
  };
}
