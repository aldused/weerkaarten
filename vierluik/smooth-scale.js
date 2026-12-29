// Smooth colours between the class colours of a precipitation scale. Every
// class starts at exactly its own legend colour. Blue never mixes with yellow:
// that would give olive green, so the last blue class keeps one colour.
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const isBlue=c=>c[2]>=c[0];
const mixes=(a,b)=>!isBlue(a)||isBlue(b);
const PER_OCTAVE=24;
export function smoothScale(levels,colors){
 const first=levels.findIndex(v=>v>0),stops=levels.slice(first).map((v,i)=>[v,rgb(colors[first+i])]);
 const low=Math.log2(stops[0][0]),size=Math.ceil((Math.log2(stops.at(-1)[0])-low)*PER_OCTAVE)+1;
 const table=Array.from({length:size},(_,i)=>{
  const v=2**(low+i/PER_OCTAVE)*1.000001;
  let k=stops.findLastIndex(s=>v>=s[0]);if(k<0)k=0;
  const [a,c]=stops[k],next=stops[k+1];
  if(!next||!mixes(c,next[1]))return c;
  const f=Math.log(v/a)/Math.log(next[0]/a);
  return c.map((p,j)=>Math.round(p+(next[1][j]-p)*f));
 });
 return {min:stops[0][0],color:v=>table[Math.min(size-1,Math.max(0,Math.floor((Math.log2(v)-low)*PER_OCTAVE)))]};
}
// The same transitions for a legend with one swatch per class.
export function smoothSwatches(colors){
 return colors.map((c,i)=>{
  const next=colors[i+1];
  return next&&mixes(rgb(c),rgb(next))?`linear-gradient(90deg,${c},${next})`:c;
 });
}
