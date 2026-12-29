// One colour scale for both model reflectivity and the precipitation proxy.
export const radarLevels=[4,8,12,16,20,24,28,32,36,40,45,50,55,60,65,72];
export const radarColors=['#d3e7f9','#bcdaf5','#a0c9ef','#84b7e9','#65a2df','#4a8ed4','#3178c4','#1d5ba8','#f9d534','#f5b42b','#f08a24','#d22b2b','#b32843','#9b2670','#7a1f86','#4d145c'];
export const radarTicks=radarLevels.map(level=>[4,12,20,28,36,45,55,65].includes(level)?String(level):level===72?'72+':'');
export const radarSources={
  column:'kolommaximum',
  instant:'schatting uit momentane regen',
  estimated:'schatting uit neerslag'
};
export const radarExplanation='ICON-D2 toont waar beschikbaar de gesimuleerde kolommaximumreflectiviteit. HARMONIE gebruikt waar beschikbaar de momentane regenintensiteit. Overige kaarten schatten dBZ uit de neerslagintensiteit over het modeltijdvak (Marshall–Palmer). Kijk bij elke kaart welke bron is gebruikt.';

export function estimateReflectivity(rainRate){
  return Float32Array.from(rainRate,rate=>!Number.isFinite(rate)?NaN:rate<=0?0:10*Math.log10(200*rate**1.6));
}
