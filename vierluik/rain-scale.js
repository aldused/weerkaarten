// Precipitation colours, measured from the legends of the map viewer on
// woutervanbernebeek.nl (29 December 2026). There are two scales: intensity
// turns green at 2 mm/h, accumulated precipitation at 4 mm.
// Between two stops the colour follows the logarithm of the amount; checked
// against the numbers printed on the source map. The legend gives every
// interval between two ticks the same width.
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const PER_OCTAVE=64;
function between(list,v){
 let k=list.findLastIndex(x=>v>=x);k=Math.max(0,Math.min(list.length-2,k));
 return [k,Math.max(0,Math.min(1,Math.log(v/list[k])/Math.log(list[k+1]/list[k])))];
}
// Shared by every scale with unequal steps; `labels` replaces the plain numbers.
export function logScale(ticks,stops,labels){
 const values=stops.map(s=>s[0]),colors=stops.map(s=>rgb(s[1]));
 const exact=v=>{const [k,f]=between(values,v);return colors[k].map((c,i)=>Math.round(c+(colors[k+1][i]-c)*f));};
 const low=Math.log2(values[0]),size=Math.ceil((Math.log2(values.at(-1))-low)*PER_OCTAVE)+1;
 const table=Array.from({length:size},(_,i)=>exact(2**(low+i/PER_OCTAVE)));
 const parts=16;
 return {
  min:values[0],stops,
  color:v=>table[Math.min(size-1,Math.max(0,Math.round((Math.log2(v)-low)*PER_OCTAVE)))],
  // Smooth on screen; the solid middle colour is what the PNG export draws.
  legend:ticks.slice(1).flatMap((next,k)=>{
   const at=f=>'rgb('+exact(ticks[k]*(next/ticks[k])**f).join(',')+')';
   return Array.from({length:parts},(_,i)=>`${at((i+.5)/parts)} linear-gradient(90deg,${at(i/parts)},${at((i+1)/parts)})`);
  }),
  ticks:labels||ticks.map(v=>String(v).replace('.',','))
 };
}
export const intensityScale=logScale([.1,.2,.5,1,2,5,10,20,50,100],[
 [.1,'#cbe7f8'],[.2,'#a3d1f2'],[.5,'#5ba8e6'],[1,'#2f7fd6'],[2,'#1f9e6a'],
 [5,'#8cd13a'],[10,'#f2d43a'],[20,'#f28a2e'],[50,'#d9262e'],[100,'#b02fd7']]);
export const accumulationScale=logScale([.1,.2,.5,1,2,5,10,20,50,100,200,400],[
 [.1,'#e8f5fc'],[.15,'#d9edf9'],[.2,'#cbe6f7'],[.25,'#bfe0f6'],[.3,'#b4dbf4'],[.4,'#a3d2f1'],[.5,'#96ccf0'],
 [.6,'#8cc6ee'],[.8,'#73b6ea'],[1,'#5fa9e6'],[1.25,'#509ee1'],[1.5,'#4395dc'],[1.75,'#3a8fd7'],[2,'#3594bf'],
 [2.5,'#2d9a9c'],[3,'#2ba182'],[4,'#2fae5c'],[5,'#5abb4b'],[6,'#7cc63c'],[7,'#a2d03a'],[8,'#c3d838'],
 [10,'#f2d43a'],[12.5,'#f3c135'],[15,'#f4b331'],[20,'#f39c2f'],[25,'#f2892e'],[30,'#ea6f2d'],[40,'#df452c'],
 [50,'#d9262f'],[60,'#c7295e'],[75,'#b02c95'],[100,'#8a2fc8'],[125,'#7b2cbe'],[150,'#6e28b6'],[175,'#7533bd'],
 [200,'#8746cb'],[250,'#a262e2'],[300,'#bd88ee'],[400,'#e7c3ff']]);
// Snow in cm, measured from the "Snow depth" legend; below 0.5 cm the source map stays empty.
export const snowScale=logScale([.5,1,2,5,10,20,50,100,200],[
 [0.5,'#fbeaf8'],[0.75,'#f7d4f0'],[1,'#f3bfea'],[1.5,'#eeaae3'],[2,'#ea9cde'],[2.5,'#e590da'],[3,'#e187d7'],[4,'#d978d2'],[5,'#d46cce'],
 [7.5,'#bf52c4'],[10,'#b13fbd'],[12.5,'#a439b6'],[15,'#9a33b1'],[20,'#8a2aa8'],[25,'#7d2aa5'],[30,'#702aa2'],[40,'#5f2b9f'],[50,'#5133ac'],
 [60,'#453ab9'],[70,'#3c40c3'],[75,'#394eca'],[80,'#375bd0'],[100,'#3187e6'],[125,'#5ba2eb'],[150,'#7fb9ef'],[175,'#aad2f8'],[200,'#d0eaff']]);
// Snowfall in cm, measured from the legends of "Snowfall 1 h / 3 h" and "Accumulated snowfall".
export const snowfallScale=logScale([.1,.2,.5,1,2,5,10,20],[
 [0.1,'#fbeaf7'],[0.15,'#fae2f4'],[0.2,'#f8daf2'],[0.3,'#f6cfef'],[0.4,'#f5c7ec'],[0.5,'#f3bfea'],[0.75,'#eeaae3'],[1,'#eb9ade'],[1.5,'#dd81d5'],[2,'#d46cce'],
 [2.5,'#c054c5'],[3,'#b03ebc'],[4,'#9b33b1'],[5,'#8a2aa8'],[7.5,'#642a9f'],[10,'#4b36b3'],[12.5,'#3b46c6'],[15,'#365fd2'],[20,'#2f84e5']]);
export const snowfallTotalScale=logScale([.5,1,2,5,10,20,50,100,150],[
 [0.5,'#fbe9f6'],[0.75,'#f6d5f0'],[1,'#f3bfea'],[1.5,'#edabe1'],[2,'#ea9cde'],[3,'#e187d6'],[4,'#d97bd1'],[5,'#d46ece'],[7.5,'#c053c3'],[10,'#b240bc'],
 [15,'#9b32b0'],[20,'#8a2aa8'],[30,'#702ba2'],[40,'#5f2a9c'],[50,'#5033aa'],[75,'#3a4dc6'],[100,'#3287e5'],[125,'#89bef3'],[150,'#cae7fd']]);
export const snowfallScaleFor=layer=>layer==='snowSum'?snowfallTotalScale:snowfallScale;
