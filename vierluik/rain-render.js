// Closed classes shared by the map renderer and the comparison legend.
export const rainRateLevels=[.05,.1,.2,.3,.5,.75,1,1.5,2,3,4,5,8,10,15,20,25,40,60];
export const rainRateColors=['#d3e7f9','#c3def6','#b0d3f3','#a0c9ef','#8bbceb','#78afe5','#65a2df','#5194d8','#3d84ce','#2b70be','#1d5ba8','#f9d534','#f5b42b','#f08a24','#e86527','#d22b2b','#b32843','#9b2670','#7a1f86'];
export const rainRateTicks=rainRateLevels.map((v,i)=>i===rainRateLevels.length-1?'≥60':[0,2,4,6,8,11,13,15].includes(i)?String(v).replace('.',','):'');
export const weatherCloudColors=['#f6f4eb','#e4e3df','#d2d3d2','#bfbfc4','#adb4bb'];
export const fogSightLegend=[
 ['Zicht 200 m–1 km','repeating-linear-gradient(135deg,#af6e22 0 2px,#e7ddd0 2px 4px)'],
 ['Zicht <200 m','repeating-linear-gradient(135deg,#853e15 0 2px,#e7ddd0 2px 4px)']
];

// Mean 10-m wind, one colour per 5 km/h up to the open-ended top class.
const anchors=['#edf4fc','#c5e5fa','#8bd4ed','#49b8be','#55b384','#98c15b','#d4cc54','#f3bb54','#f3914f','#e55d4a','#d13b58','#b52d71','#90247e'];
const rgb=s=>s.match(/[0-9a-f]{2}/g).map(v=>parseInt(v,16));
export const windDetailColors=Array.from({length:25},(_,i)=>{
 const lo=rgb(anchors[Math.floor(i/2)]);
 if(i%2===0)return anchors[i/2];
 const hi=rgb(anchors[Math.ceil(i/2)]);
 return '#'+lo.map((v,j)=>Math.round((v+hi[j])/2).toString(16).padStart(2,'0')).join('');
});
export const windDetailTicks=windDetailColors.map((_,i)=>i===24?'≥120':i%4===0?String(i*5):'');
