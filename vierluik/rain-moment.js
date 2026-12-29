// Trial layer: instantaneous rain intensity for HARMONIE 43 and 46.
// The source file stores dBZ derived from the instantaneous rain rate with
// Z = 200 R^1.6. Inverting that relation gives the model's own rate back;
// it is not an hourly sum. Snow and graupel are not part of the source field.
export const momentModels=new Set(['harmonie','harmonie46']);
export const momentExplanation='Regenintensiteit op het gekozen moment, in mm/u. Dit is geen uursom: een trekkende bui staat op één plek in plaats van als streep. Alleen regen; sneeuw en korrelhagel tellen nog niet mee. Minder dan 0,1 mm/u krijgt geen kleur. Deze proeflaag is er voor HARMONIE 43 en 46.';
export const momentMissing='Momentane regen is in deze proef alleen beschikbaar voor HARMONIE 43 en 46.';
export const momentFailed='Momentane regen is voor deze modelrun tijdelijk niet beschikbaar.';

export function rateFromReflectivity(dbz){
 return Float32Array.from(dbz,v=>!Number.isFinite(v)?NaN:v<=0?0:(10**(v/10)/200)**(1/1.6));
}
const rates=new WeakMap();
export function momentFields(fields){
 if(!fields?.radar||fields.radarKind!=='instant')return {momentUnavailable:momentFailed};
 if(!rates.has(fields.radar))rates.set(fields.radar,rateFromReflectivity(fields.radar));
 return {...fields,rainNow:rates.get(fields.radar)};
}
