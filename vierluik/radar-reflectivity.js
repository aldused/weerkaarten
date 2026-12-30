// Simulated radar with the colours and the conversion of "Simulated radar (from precipitation
// rate)" on woutervanbernebeek.nl, calibrated on HARMONIE 30 December 2026 03Z, +14 and +60 h:
// dBZ = 28 + 19.1 log10(R), R in mm/h for rain, snow and graupel together. Below 0 dBZ
// the colour fades out; from -10 dBZ (about 0.01 mm/h) there is none.
export const dbzFromRate=rate=>28+19.1*Math.log10(rate);
const first=-10,last=75,stops=[[-10,'#c6cbd2'],[0,'#ccd1d8'],[2.5,'#bcccd6'],[5,'#a4c2d4'],[7.5,'#8abbd5'],[10,'#6eafc9'],[12.5,'#4e9fb5'],
 [15,'#2f8f9d'],[17.5,'#2f8d7a'],[20,'#2e8b58'],[22.5,'#419b4d'],[25,'#57ab44'],[27.5,'#6bba3d'],[30,'#8cc838'],[32.5,'#b3d535'],[35,'#d0da34'],
 [37.5,'#e1d638'],[40,'#f2d23a'],[42.5,'#f3b634'],[45,'#f39a2e'],[47.5,'#ed712e'],[50,'#e5492f'],[52.5,'#cc302c'],[55,'#b4172b'],[57.5,'#c2307f'],
 [60,'#d14bd0'],[62.5,'#b046d5'],[65,'#8d41d8'],[66.5,'#884cdb'],[68,'#a479e1'],[70,'#cbb4e9'],[72,'#f2f2f2'],[75,'#fcfcfc']]
 .map(([v,c])=>[v,[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))]);
const color=dbz=>{
  const k=stops.findIndex(([v])=>v>=dbz);
  if(k<1)return stops.at(k).at(1);
  const [a,from]=stops[k-1],[b,to]=stops[k],t=(dbz-a)/(b-a);
  return from.map((v,i)=>Math.round(v+(to[i]-v)*t));
};
const css=v=>'rgb('+color(v).join(',')+')';
export const radarScale={
  min:first,color,
  // ICON-D2 stores 0 dBZ for no echo and hourly ECMWF rain is coarse near zero, so those fade out from 6 to 0 dBZ.
  alpha:(dbz,kind='instant')=>Math.round(255*Math.min(1,Math.max(0,kind==='instant'?(dbz+9.8)/10.6:dbz/6))),
  legend:Array.from({length:last-first},(_,i)=>{const v=first+i;return `${css(v+.5)} linear-gradient(90deg,${css(v)},${css(v+1)})`;}),
  ticks:Array.from({length:18},(_,i)=>(first+i*5)%20?'':String(first+i*5))
};
export const radarSources={
  column:'kolommaximum',
  instant:'uit momentane neerslag',
  estimated:'schatting uit neerslag'
};
export const radarExplanation='Gesimuleerde radar in dBZ. HARMONIE: berekend uit de neerslagintensiteit op het moment zelf, regen, sneeuw en korrelhagel samen. ICON-D2: de radarreflectiviteit die het model zelf uitrekent, het hoogste niveau in de kolom. Overige modellen: geschat uit de neerslag over het modeltijdvak. Kijk bij elke kaart welke bron is gebruikt. Omrekening: 28 dBZ is 1 mm/u, 47 dBZ is 10 mm/u. Onder 0 dBZ vervaagt de kleur; dat is zeer lichte neerslag die een echte radar vaak niet ziet.';

export function estimateReflectivity(rate){
  return Float32Array.from(rate,r=>!Number.isFinite(r)?NaN:r<.0005?-99:dbzFromRate(r));
}
