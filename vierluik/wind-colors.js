// Shared between the map and its parent. Fixed values across all models.
const hex=s=>s.match(/[0-9a-f]{2}/gi).map(v=>parseInt(v,16));
const toHex=v=>'#'+v.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
function ramp(stops,value){
 const i=stops.findIndex(([v])=>v>=value);
 if(i===0)return stops[0][1];if(i<0)return stops.at(-1)[1];
 const [a,c]=stops[i-1],[b,d]=stops[i],f=(value-a)/(b-a);
 return toHex(hex(c).map((v,j)=>v+(hex(d)[j]-v)*f));
}
// Measured from the legends on woutervanbernebeek.nl (29 December 2026), in km/h.
// Gusts jump to red at 75 and to purple at 100 km/h: two stops on one value.
const mean=[[0,'#f9fbfc'],[6.3,'#eaf0f8'],[9.3,'#d4e4f3'],[13.1,'#afd1ec'],[19.6,'#94d0d4'],[26.9,'#87cc99'],[34.8,'#60b874'],[41.8,'#7ec055'],[50.2,'#c6d75a'],[56,'#f0dc5c'],[62.7,'#f5b248'],[69.5,'#ef7d36'],[75,'#e4582f'],[79.3,'#db3e2c'],[87.9,'#b21e34'],[99.9,'#b23593'],[114.7,'#8b2fc0'],[129.9,'#5d1ea6'],[150,'#2b0b5b']];
const gust=[[0,'#f9fbfc'],[5.8,'#ecf2f8'],[10.7,'#c8def0'],[12.9,'#b2d1ec'],[19.9,'#94d0d3'],[26.9,'#87cc99'],[34.7,'#60b874'],[42,'#80c055'],[50,'#c5d65a'],[57.8,'#f2dc5c'],[75,'#f39b3a'],
 [75,'#ee6731'],[83.1,'#db332b'],[91.1,'#b7192c'],[100,'#8a0b26'],[100,'#ce68d8'],[112.1,'#a53dd0'],[125.6,'#7825ba'],[143.1,'#4f1798'],[180,'#22094a']];
// From here the scale is red or purple, and the source map writes its numbers in white.
export const redGust=75;
// Wind at 300 hPa, measured from the same site, from 20 to 220 knots.
const jet=[[20,'#fbfcfd'],[35,'#f4f8fb'],[40,'#edf3f9'],[45,'#d6e6f3'],[50,'#b1d1eb'],[55,'#a2d1e1'],[60,'#94d0d1'],[65,'#8dceb4'],[70,'#85cc99'],[75,'#74c288'],[80,'#63b974'],[85,'#93c768'],[90,'#c3d558'],[95,'#dcd95d'],[100,'#f1dc5d'],[105,'#f3cb54'],[110,'#f7b94a'],[115,'#f29a3f'],[120,'#f07a36'],[125,'#e35c30'],[130,'#dc402c'],[135,'#c72e30'],[140,'#b11e35'],[150,'#b02a63'],[160,'#b23592'],[170,'#a032ab'],[180,'#8b2fbe'],[190,'#7327b3'],[200,'#5e1da5'],[210,'#431481'],[220,'#2b0b5b']];
export const jetFrom=20,jetColors=Array.from({length:200},(_,i)=>ramp(jet,jetFrom+i+.5));
// Numbers inside the bar, black up to 120 and white from 140, as in the source legend.
export const jetMarks=Array.from({length:9},(_,i)=>40+20*i).map(kt=>({text:String(kt),at:(kt-jetFrom)/jetColors.length,light:kt>=140}));
// From here arrows turn white, as on the source map.
export const lightArrows={ws:75,wind100:75,wind300:118};
const perKmh=(stops,end)=>Array.from({length:end},(_,i)=>ramp(stops,i+.5));
export const meanWindColors=perKmh(mean,150),gustColors=perKmh(gust,180);
// Evenly spaced labels; the scale itself runs in equal steps too.
export const meanWindTicks=['0','25','50','75','100','125','≥150'];
export const gustTicks=['0','20','40','60','80','100','120','140','160','≥180'];
// One colour per Beaufort force. The source legend starts at 1; calm takes the
// lightest colour of the continuous scale.
export const beaufortColors=['#f9fbfc','#e3ecf4','#cadef0','#a2d1e1','#8bceaf','#65bb79','#94c757','#f2dc5c','#f0873a','#d0362e','#b22c6d','#9731b1','#5e1ea7'];
// Wind force on the km/h scale, each number where that force starts, as in the source
// legend of the 100 m map (limits 1.6 to 32.7 m/s). White from force 9 on.
export const windForceMarks=[1.6,3.4,5.5,8,10.8,13.9,17.2,20.8,24.5,28.5,32.7].map((ms,i)=>({text:String(i+2),at:ms*3.6/150,light:i+2>=9}));
export const windBandIndex=(value,step,count)=>Math.max(0,Math.min(count-1,Math.floor(value/step)));

// Same physical speed bins for both continuous wind maps; only the displayed
// units change. The native loader already supplies km/u, so divide once.
export const meanWindMsTicks=meanWindTicks.map(t=>(t.startsWith('≥')?'≥':'')+Number((Number(t.replace('≥',''))/3.6).toFixed(1)).toLocaleString('nl-NL'));
export const meanWindUnits={bft:'Bft',ms:'m/s',kmh:'km/u'};
export const meanWindUnitLabel=unit=>meanWindUnits[unit]||meanWindUnits.bft;
export const meanWindDisplay=(kmh,unit)=>unit==='ms'?kmh/3.6:kmh;
export const meanWindMenuValue=unit=>unit==='ms'?'wsMs':unit==='kmh'?'wsKmh':'ws';
export const meanWindMenuUnit=value=>({ws:'bft',wsMs:'ms',wsKmh:'kmh'})[value]||null;
