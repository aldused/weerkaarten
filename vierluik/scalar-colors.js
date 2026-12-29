
const surface=[[-30,'#23113e'],[-20,'#57258d'],[-10,'#303ab0'],[-5,'#397ad5'],[-1,'#99cefa'],[0,'#d3edf9'],[.5,'#dcf2dc'],[2.5,'#a9dcb4'],[5,'#6cc190'],[7.5,'#3ba377'],[10,'#7fb95a'],[12.5,'#b4cf58'],[15,'#e3de69'],[20,'#ffde64'],[25,'#f2a443'],[30,'#e5653b'],[35,'#c22a42'],[40,'#941a65'],[48,'#55143f']];
const upper850=[[-45,'#21143e'],[-30,'#543394'],[-20,'#3c65d2'],[-10,'#42b0ec'],[-3,'#a5defa'],[0,'#d3f1ff'],[1,'#dcecba'],[8,'#ffd970'],[15,'#f19649'],[22,'#df5848'],[32,'#972959']];
const upper500=[[-70,'#2b1248'],[-55,'#5a3ea9'],[-45,'#4167c6'],[-35,'#408fd2'],[-25,'#71c6df'],[-15,'#dff1c0'],[-5,'#fed671'],[5,'#ec9852'],[15,'#cc554c']];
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
export const temperatureScales={t2m:table(-30,48,.5,surface),td2m:table(-30,48,.5,surface),windchill:table(-50,10,.5,surface),t850:table(-45,32,.5,upper850),t500:table(-70,15,.5,upper500)};
export function temperatureColor(layer,v){const t=temperatureScales[layer];if(!t||!Number.isFinite(v))return null;return t.colors[Math.min(t.colors.length-1,Math.max(0,Math.floor((v-t.start)/t.step)))];}
export function temperatureLegend(layer){
 const t=temperatureScales[layer];const labels=layer==='t850'?[-45,-35,-25,-15,-5,0,10,20,32]:layer==='t500'?[-70,-60,-50,-40,-30,-20,-10,0,15]:layer==='windchill'?[-50,-40,-30,-20,-10,0,10]:[-30,-20,-10,0,10,20,30,40,48];
 return {colors:t.colors.map(css),ticks:labels.map(n=>String(n).replace('-','−'))};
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
export const discreteRasterLayer=layer=>['ptypeMap','cloudBase','vis','sdep'].includes(layer);
