// Shared between the map and its parent. Fixed values across all models.
const hex=s=>s.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16));
const toHex=v=>'#'+v.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
function ramp(stops,value){
 const i=stops.findIndex(([v])=>v>=value);
 if(i===0)return stops[0][1];if(i<0)return stops.at(-1)[1];
 const [a,c]=stops[i-1],[b,d]=stops[i],f=(value-a)/(b-a);
 return toHex(hex(c).map((v,j)=>v+(hex(d)[j]-v)*f));
}
const mean=[[0,'#edf4fc'],[10,'#c5e5fa'],[20,'#8bd4ed'],[30,'#49b8be'],[40,'#55b384'],[50,'#98c15b'],[60,'#d4cc54'],[70,'#f3bb54'],[80,'#f3914f'],[90,'#e55d4a'],[100,'#d13b58'],[110,'#b52d71'],[120,'#90247e']];
const gust=[[0,'#edf4fc'],[20,'#8bd4ed'],[35,'#38a6c1'],[50,'#62b88b'],[60,'#c3d66a'],[70,'#f9ce61'],[75,'#f5a444'],[85,'#e86a36'],[95,'#d33a49'],[105,'#b92967'],[125,'#782673'],[145,'#49205e'],[160,'#281840']];
export const meanWindColors=Array.from({length:49},(_,i)=>ramp(mean,i*2.5));
export const meanWindTicks=meanWindColors.map((_,i)=>i===48?'≥120':i%8===0?String(i*2.5):'');
export const gustColors=Array.from({length:33},(_,i)=>ramp(gust,i*5));
export const gustTicks=gustColors.map((_,i)=>i===32?'≥160':[0,4,8,12,15,18,22,26].includes(i)?String(i*5):'');
export const windBandIndex=(value,step,count)=>Math.max(0,Math.min(count-1,Math.floor(value/step)));
