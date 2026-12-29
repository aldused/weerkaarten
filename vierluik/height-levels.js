export const METERS_PER_FOOT = .3048;

export function elevationLabels(meters) {
  if (!Number.isFinite(meters)) return null;
  const m = Math.round(meters) || 0;
  const ft = Math.round(meters / METERS_PER_FOOT / 10) * 10 || 0;
  return [m.toLocaleString('nl-NL') + ' m', ft.toLocaleString('nl-NL') + ' ft'];
}

// Freezing level: our own spread over height, because the source of the other
// colours has no such map. The colours are those of the temperature scale, from
// blue (low) to red (high), without the pale blue and the jump to green.
const freezingStops=[[0,[45,42,166]],[400,[31,79,210]],[800,[28,127,240]],[1200,[47,180,242]],[1700,[38,162,105]],[2100,[77,191,60]],
 [2600,[165,218,41]],[3000,[245,226,28]],[3500,[255,177,26]],[4000,[255,116,20]],[4500,[232,51,28]],[5000,[181,13,47]]];
const FREEZING_STEP=10;
const freezingTable=Array.from({length:5000/FREEZING_STEP+1},(_,n)=>{
  const v=n*FREEZING_STEP,i=Math.max(1,freezingStops.findIndex(([m])=>v<=m)),[a,p]=freezingStops[i-1],[b,q]=freezingStops[i];
  return p.map((c,j)=>Math.round(c+(q[j]-c)*(v-a)/(b-a)));
});
export const freezingColor=meters=>freezingTable[Math.min(freezingTable.length-1,Math.max(0,Math.round(meters/FREEZING_STEP)))];
export const freezingLevels=[0,1000,2000,3000,4000,5000];
export const freezingLegend=freezingTable.filter((_,i)=>i%5===0).map(c=>'rgb('+c.join(',')+')');
