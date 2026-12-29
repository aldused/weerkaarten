
// Temperature and dew point at 2 m, measured from the legend on woutervanbernebeek.nl
// (29 December 2026): one colour every 5 degrees, an even blend in between and a
// jump from pale blue to green at freezing point. The source has no wind chill map;
// wind chill uses the same colour per degree, over the JAG/TI range only.
const air=[[-50,'#efe3ff'],[-45,'#d4b8f7'],[-40,'#b48ae9'],[-35,'#935ed8'],[-30,'#7038c2'],[-25,'#4f24ad'],[-20,'#2d2aa6'],[-15,'#1f4fd2'],[-10,'#1c7ff0'],[-5,'#2fb4f2'],[-1e-6,'#b4ecfb'],
 [0,'#26a269'],[5,'#4dbf3c'],[10,'#a5da29'],[15,'#f5e21c'],[20,'#ffb11a'],[25,'#ff7414'],[30,'#e8331c'],[35,'#b50d2f'],[40,'#7d0c55'],[45,'#b5399f'],[50,'#f2b4e7']];
// Temperature at 850 hPa: the same colours at other temperatures, measured from
// the same source. Here the jump to green lies at -5 degrees.
const upper850=[[-46.25,'#d4b8f7'],[-37.5,'#b48ae9'],[-28.75,'#935ed8'],[-20,'#7038c2'],[-17.5,'#4f24ad'],[-15,'#2d2aa6'],[-12.5,'#1f4fd2'],[-10,'#1c7ff0'],[-7.5,'#2fb4f2'],[-5-1e-6,'#b4ecfb'],
 [-5,'#26a269'],[-1.43,'#4dbf3c'],[2.14,'#a5da29'],[5.71,'#f5e21c'],[9.29,'#ffb11a'],[12.86,'#ff7414'],[16.43,'#e8331c'],[20,'#b50d2f'],[28.33,'#7d0c55'],[36.67,'#b5399f']];
// Temperature at 500 hPa: again the same colours, with the jump to green at -25.
const upper500=[-60,-55,-50,-45,-40,-37.5,-35,-32.5,-30,-27.5,-25-1e-6,-25,-20,-15,-10,-5,0,5,10].map((v,i)=>[v,air[i][1]]);
const solar=[[0,'#65758a'],[5,'#939f9e'],[15,'#c6bd90'],[30,'#e7c56e'],[45,'#f7d75e'],[60,'#ffed50']];
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
function blend(stops,value){
 if(value<=stops[0][0])return rgb(stops[0][1]);
 for(let i=1;i<stops.length;i++)if(value<=stops[i][0]){
  const [a,c]=stops[i-1],[b,d]=stops[i],f=(value-a)/(b-a),p=rgb(c),q=rgb(d);
  return p.map((v,j)=>Math.round(v+(q[j]-v)*f));
 }
 return rgb(stops.at(-1)[1]);
}
const css=c=>'rgb('+c.join(',')+')';
const table=(start,end,step,stops)=>({start,end,step,colors:Array.from({length:Math.round((end-start)/step)+1},(_,i)=>blend(stops,start+i*step))});
export const temperatureScales={t2m:table(-50,50,.1,air),td2m:table(-50,50,.1,air),windchill:table(-50,10,.1,air),t850:table(-40,30,.1,upper850),t500:table(-60,10,.1,upper500)};
export function temperatureColor(layer,v){const t=temperatureScales[layer];if(!t||!Number.isFinite(v))return null;return t.colors[Math.min(t.colors.length-1,Math.max(0,Math.floor((v-t.start)/t.step)))];}
export function temperatureLegend(layer){
 const t=temperatureScales[layer];const labels=['t2m','td2m'].includes(layer)?[-50,-40,-30,-20,-10,0,10,20,30,40,50]:layer==='t850'?[-40,-30,-20,-10,0,10,20,30]:layer==='t500'?[-60,-50,-40,-30,-20,-10,0,10]:[-50,-40,-30,-20,-10,0,10];
 const every=Math.round(.5/t.step);
 return {colors:t.colors.filter((_,i)=>i%every===0).map(css),ticks:labels.map(n=>String(n).replace('-','−'))};
}
export const sunLevels=Array.from({length:13},(_,i)=>i*5);
export const sunColors=sunLevels.map(v=>css(blend(solar,v)));
export const sunRGB=sunLevels.map(v=>blend(solar,v));
export const sunTicks=['0','','10','','20','','30','','40','','50','','60'];
export const snowLevels=[0,.1,.25,.5,1,2,3,5,7.5,10,15,20,30,50,75,100];
export const snowColors=['#f3f5f6','#e4f6ff','#cdefff','#b7e5ff','#9fddfc','#83cef6','#68b9ef','#4d9bdf','#377ecb','#365ebd','#5558ba','#6552b3','#924caf','#af4f9f','#c64d81','#9e275a'];
export const snowTicks=['0','','0,25','','1','','3','','7,5','','15','','30','','75','≥100'];
export const band=(levels,v)=>Number.isFinite(v)&&v>=levels[0]?levels.findLastIndex(x=>v>=x):-1;
export const scalarLayers=new Set(['t2m','td2m','windchill','t850','t500','vis','cloudBase','frz','sdep','sun','sunTotal','ptypeMap']);
export const discreteRasterLayer=layer=>['ptypeMap','sdep'].includes(layer);
