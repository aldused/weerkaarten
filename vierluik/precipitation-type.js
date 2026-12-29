const harmonieModels = new Set(['harmonie', 'harmonie46']);
const iconModels = new Set(['icond2', 'icond2ruc']);
const knmiSource = 'knmi-p1-surface-hour';
const dwdSource = 'dwd-ww-surface-hour';
const knmiTypes = [1, 2, 4, 9, 8];
const dwdTypes = [1, 2, 5, 8];

export const precipitationColors = [
  null,
  [18, 106, 194],  // Regen
  [192, 70, 153],  // Sneeuw
  [173, 126, 214], // Natte sneeuw
  [107, 48, 134],  // Regen en sneeuw
  [224, 35, 113],  // IJzel / onderkoelde regen
  [245, 129, 24],  // IJsregen
  [192, 43, 50],
  [20, 148, 112],  // Neerslag, type onbekend; groenblauw onderscheidt dit van bewolking
  [178, 141, 23],  // Korrelhagel
];
const derived = ' Zonder type van het model geldt neerslag duidelijk boven het vriespunt als regen; rond en onder het vriespunt is die groenblauw.';
export const precipitationIntensity = [.05, .2, .5, 1, 2, 5, 10];
export const precipitationShades = precipitationColors.map(color => {
  if (!color) return null;
  return precipitationIntensity.map((_, level) => {
    const lightness = (1 - level / (precipitationIntensity.length - 1)) * 115;
    return color.map(channel => Math.min(255, Math.round(channel * .83 + lightness)));
  });
});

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
  const extra = filled ? derived : '', missing = filled ? [1, 8] : [8], prefix = filled ? '' : 'Groenblauw: berekende neerslag, maar ';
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
  if (regional) {
    return {types: [1, 2, 3, 8], description: 'Neerslagtype geschat uit temperatuur en dauwpunt.'};
  }
  return {
    types: [1, 2, 3, 4, 5, 6],
    description: step.keys.includes('ptype') ? '' : 'Bij deze stap zijn natte sneeuw en mengvormen samengevoegd met sneeuw.'
  };
}
