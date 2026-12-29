export const cloudColors={high:[112,189,245],middle:[226,177,12],low:[164,21,26]};
// Eight explicit color anchors. Mix by each independent cloud layer's
// percentage, never by an estimated total-cloud amount or a hidden layer.
const clear=[242,247,250],HM=[68,169,111],HL=[137,86,195],ML=[205,100,28],HML=[82,96,123];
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

// View from below, after "Cloud layers" on woutervanbernebeek.nl (measured 29
// December 2026): low cloud over middle over high, on green land and dark sea.
// Each layer runs from pale to deep with its cover, and hides what is behind it
// in proportion to that cover. Actual overlap cannot be inferred from the model.
const hex=list=>list.split(' ').map(c=>[0,2,4].map(i=>parseInt(c.slice(i,i+2),16)));
const cloudRamps={
 low:hex('f5a9a5 f2948e ef7e78 eb6962 e65851 de4942 d63a34 cc2d28 be2524 b21d1f a4151a'),
 middle:hex('f9e294 f8db7b f6d45f f4ce44 efc42f e8ba1e e2b10c d9a600 cb9b01 be9002 b18400'),
 high:hex('e2f3ff d8eeff cde9ff c2e4ff b7dffe aad9fe 9fd4fc 94cefa 87c8f9 7cc3f7 70bdf5')};
const rampColor=(ramp,f)=>{const n=Math.min(9,Math.floor(f*10)),p=f*10-n;return ramp[n].map((v,i)=>v+(ramp[n+1][i]-v)*p);};
// Returns red, green, blue and opacity (0-255) for drawing over the base map.
export function cloudLowFirstColor(high,middle,low){
 if(![high,middle,low].every(v=>Number.isFinite(v)&&v>=0&&v<=100))return null;
 const sum=[0,0,0];let opacity=0;
 for(const [cover,ramp] of [[low,cloudRamps.low],[middle,cloudRamps.middle],[high,cloudRamps.high]]){
  const f=cover/100,weight=(1-opacity)*f;if(!weight)continue;
  rampColor(ramp,f).forEach((v,i)=>sum[i]+=v*weight);opacity+=weight;
 }
 return [...sum.map(v=>opacity?Math.round(v/opacity):0),Math.round(255*opacity)];
}
export const cloudLowFirstLegend=[['Laag','low'],['Midden','middle'],['Hoog','high']]
 .map(([label,key])=>[label,Array.from({length:20},(_,i)=>'rgb('+rampColor(cloudRamps[key],(i+.5)/20).map(Math.round).join(',')+')')]);
export const cloudLowFirstNote='Kijk van onderaf: lage bewolking (rood) heeft voorrang, dan midden (goudgeel), dan hoog (blauw). Een donkerdere kleur is meer bedekking. Volledige lage bedekking maskeert de hogere lagen; bij gedeeltelijke bedekking schijnen de lagen erboven en het groene land of de donkere zee erdoor. Dit is een kleurweergave van de drie afzonderlijke modelpercentages, geen berekening van het zicht of de totale bewolking. De getallen zijn van boven naar beneden laag, midden en hoog: de echte bronpercentages.';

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
