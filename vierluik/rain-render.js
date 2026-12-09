// Closed classes shared by the map renderer and the comparison legend.
export const rainRateLevels=[.05,.1,.2,.5,1,2,4,8,15,25,40,60];
export const rainRateColors=['#9bd4ef','#70b8ec','#408fd4','#226dbc','#216ba0','#168773','#47aa58','#a6c64a','#f7d64e','#ff9d39','#eb5133','#cf378c'];
export const rainRateTicks=['0,05','','0,2','','1','','4','','15','','40','≥60'];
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
