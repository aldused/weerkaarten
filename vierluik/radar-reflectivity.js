import {intensityScale} from './rain-scale.js?v=20261229-radarschaal';
// Reflectivity uses the colours of the intensity scale: a dBZ value gets the
// colour of the rain rate it stands for (Marshall-Palmer, Z = 200 R^1.6).
// 7 dBZ = 0.1 mm/h, 23 = 1, 39 = 10 and 55 = 100 mm/h; higher keeps the last colour.
export const rateFromDbz=dbz=>(10**(dbz/10)/200)**(1/1.6);
const first=7,last=55,step=8,parts=16;
const at=dbz=>'rgb('+intensityScale.color(rateFromDbz(dbz)).join(',')+')';
export const radarScale={
  min:first,
  color:dbz=>intensityScale.color(rateFromDbz(dbz)),
  legend:Array.from({length:(last-first)/step*parts},(_,i)=>{
    const d=step/parts,v=first+i*d;return `${at(v+d/2)} linear-gradient(90deg,${at(v)},${at(v+d)})`;
  }),
  ticks:Array.from({length:(last-first)/step+1},(_,i)=>(first+i*step)+(i===(last-first)/step?'+':''))
};
export const radarSources={
  column:'kolommaximum',
  instant:'schatting uit momentane regen',
  estimated:'schatting uit neerslag'
};
export const radarExplanation='ICON-D2 toont waar beschikbaar de gesimuleerde kolommaximumreflectiviteit. HARMONIE gebruikt waar beschikbaar de momentane regenintensiteit. Overige kaarten schatten dBZ uit de neerslagintensiteit over het modeltijdvak (Marshall–Palmer). Kijk bij elke kaart welke bron is gebruikt. De kleuren zijn gelijk aan die van neerslagintensiteit: 7 dBZ komt overeen met 0,1 mm/u, 23 met 1, 39 met 10 en 55 met 100 mm/u.';

export function estimateReflectivity(rainRate){
  return Float32Array.from(rainRate,rate=>!Number.isFinite(rate)?NaN:rate<=0?0:10*Math.log10(200*rate**1.6));
}
