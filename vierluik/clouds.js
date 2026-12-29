export const cloudColors={high:[83,171,228],middle:[244,203,43],low:[209,43,62]};
// Eight explicit color anchors. Mix by each independent cloud layer's
// percentage, never by an estimated total-cloud amount or a hidden layer.
const clear=[242,247,250],HM=[68,169,111],HL=[137,86,195],ML=[232,127,33],HML=[82,96,123];
const frac=cover=>Math.max(0,Math.min(1,cover/100));
export function cloudColor(high,middle,low){
 if(![high,middle,low].every(Number.isFinite))return null;
 const h=frac(high),m=frac(middle),l=frac(low),H=cloudColors.high,M=cloudColors.middle,L=cloudColors.low;
 const a=(1-h)*(1-m)*(1-l),b=h*(1-m)*(1-l),c=(1-h)*m*(1-l),d=(1-h)*(1-m)*l;
 const e=h*m*(1-l),f=h*(1-m)*l,g=(1-h)*m*l,k=h*m*l;
 return clear.map((v,i)=>Math.round(a*v+b*H[i]+c*M[i]+d*L[i]+e*HM[i]+f*HL[i]+g*ML[i]+k*HML[i]));
}
export const cloudMixLegend=[
 ['H+M',100,100,0],['H+L',100,0,100],['M+L',0,100,100],['H+M+L',100,100,100]
].map(([label,...values])=>[label,'rgb('+cloudColor(...values).join(',')+')']);

// Additive RGB from the original four-panel viewer. Inputs are cloud cover in %.
export function cloudRgbColor(high, middle, low) {
  if (!Number.isFinite(high) || !Number.isFinite(middle) || !Number.isFinite(low)) return null;
  return [low, middle, high].map(cover =>
    Math.round(255 * Math.pow(Math.max(0, Math.min(1, cover / 100)), .70))
  );
}

export const cloudRgbLegend = [
  ['Helder', 0, 0, 0], ['Laag', 0, 0, 100], ['Midden', 0, 100, 0], ['Hoog', 100, 0, 0],
  ['Laag + midden', 0, 100, 100], ['Midden + hoog', 100, 100, 0],
  ['Laag + hoog', 100, 0, 100], ['Alle lagen', 100, 100, 100]
].map(([label, ...covers]) => [label, 'rgb(' + cloudRgbColor(...covers).join(',') + ')']);

// View from below: first paint the farthest (high) cloud layer, then middle,
// then the nearest (low). Model cover is used only as alpha for this rendering;
// the juxtaposition of actual clouds or total cover cannot be inferred.
export function cloudLowFirstColor(high,middle,low){
 if(![high,middle,low].every(v=>Number.isFinite(v)&&v>=0&&v<=100))return null;
 const h=frac(high),m=frac(middle),l=frac(low),H=cloudColors.high,M=cloudColors.middle,L=cloudColors.low;
 return clear.map((v,i)=>Math.round(((v*(1-h)+H[i]*h)*(1-m)+M[i]*m)*(1-l)+L[i]*l));
}
export const cloudLowFirstLegend=[
 ['Helder',0,0,0],['Hoog',100,0,0],['Midden voorop',100,100,0],['Laag voorop',100,100,100]
].map(([label,...values])=>[label,'rgb('+cloudLowFirstColor(...values).join(',')+')']);
export const cloudLowFirstNote='Kijk van onderaf: lage bewolking (rood) heeft voorrang, dan midden (geel), dan hoog (blauw). Volledige lage bedekking maskeert de hogere lagen; bij gedeeltelijke bedekking mengen de kleuren. Dit is een kleurweergave van de drie afzonderlijke modelpercentages, geen berekening van het zicht of de totale bewolking. De getallen zijn van boven naar beneden laag, midden en hoog: de echte bronpercentages.';

// One cloud layer as a satellite view, after woutervanbernebeek.nl: white over
// green land and dark sea. Measured there: full cover hides 94.5% of the map,
// and partial cover is a little denser than proportional.
export const cloudVeilAlpha=cover=>Number.isFinite(cover)?Math.round(255*.945*frac(cover)**.8):NaN;
const veiled=(ground,cover)=>'rgb('+ground.map(v=>Math.round(v+(255-v)*cloudVeilAlpha(cover)/255)).join(',')+')';
// Upper half: above land, lower half: above sea.
export const cloudVeilLegend=Array.from({length:40},(_,i)=>{
 const cover=(i+.5)*2.5,land=veiled([78,106,60],cover),sea=veiled([13,40,83],cover);
 return `${land} linear-gradient(180deg,${land} 50%,${sea} 50%)`;
});
export const cloudVeilTicks=['0%','25%','50%','75%','100%'];
