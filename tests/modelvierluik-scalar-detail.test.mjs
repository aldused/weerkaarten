
import test from 'node:test';
import assert from 'node:assert/strict';
import {scalarCatalog,scalarGrid,regularScalarFeed} from '../vierluik/scalar-catalog.js';
import {temperatureScales,temperatureColor,capeColor,capeLegend,humidityColor,humidityLegend,relativeHumidity,temperatureLegend,sunLevels,sunColors,band,discreteRasterLayer} from '../vierluik/scalar-colors.js';
import {snowScale} from '../vierluik/rain-scale.js';
import {freezingColor,freezingLevels,freezingLegend} from '../vierluik/height-levels.js';
const g=(n_lat=195,n_lon=186)=>({lat_min:49,lat_max:56.002,lon_min:.522,lon_max:11.281,n_lat,n_lon});
const run='2026-12-26T02:00:00Z',times=['2026-12-26T04:00','2026-12-26T05:00'];
const standard=(key='harmonie',time=run)=>({schema:1,key,grid:{w:269,h:221,dx:.025,dy:-.025,lon0:1.7,lat0:54.3},runs:[{id:time.slice(0,13).replace(/[-T]/g,''),time,steps:[{lead:1,valid:'2026-12-26T03:00:00Z'},{lead:2,valid:'2026-12-26T04:00:00Z'}]}]});
const response=(body,ok=true)=>({ok,headers:{get:n=>n==='ETag'?'"sample"':null},json:async()=>body});
function fixture(key='harmonie',flags={}){
 const stem=key==='ecmwf'?'ecmwf_native':key,id=standard(key).runs[0].id;
 const make=(name,n=1,high=false)=>({file:(key==='ecmwf'?'ecmwf-native/'+id+'/':'')+stem+(high?'_native_':'_data_')+name+'.bin',components:n,grid:high?g(390,372):g()});
 const meta={run_utc:run,tijden:times,grid:g(),parameters:{temp:make('temp'),temp_hr:make('temp',1,true),wind:make('wind',2),wind_hr:make('wind',2,true),dauwpunt:make('dauwpunt'),zicht:make('zicht'),zicht_hr:make('zicht',1,true),temperature_850hPa:make('temperature_850hPa'),snow_depth:make('snow_depth'),zon:make('zon')}};
 let reads=0;
 const opt={preferHR:true,fetcher:async(url,{method}={})=>method==='HEAD'?response(null,!flags.missing?.some(n=>url.includes(n))):response(++reads>1&&flags.changed?{...meta,bijgewerkt:'other'}:meta)};
 return {meta,opt};
}
test('native temperatuur en zicht kiezen uitsluitend geverifieerd HR-rooster',async()=>{
 const {opt}=fixture();const f=await scalarCatalog('harmonie','t2m',standard(),undefined,opt);
 assert.equal(f.grid.w,372);assert.equal(f.grid.h,390);assert.deepEqual(f.runs[0].native.fields,['temp']);assert.equal(f.runs[0].steps[0].nativeIndex,0);
 const v=await scalarCatalog('harmonie','vis',standard(),undefined,fixture().opt);assert.equal(v.grid.h,390);
});
test('afgeleide gevoelstemperatuur gebruikt één werkelijk gemeenschappelijk rooster',async()=>{
 const f=await scalarCatalog('harmonie','windchill',standard(),undefined,fixture('harmonie',{missing:['native_wind.bin']}).opt);
 assert.equal(f.grid.h,195);assert.deepEqual(f.runs[0].native.fields,['temp','wind']);assert.equal(f.runs[0].native.meta.parameters.temp.highResolution,false);
});
test('geen HR op databesparing, en geen stille run-mismatch of veranderde bron',async()=>{
 const f=await scalarCatalog('harmonie','td2m',standard(),undefined,{...fixture().opt,preferHR:false});
 assert.equal(f.grid.h,195);
 const a=fixture();a.meta.run_utc='2026-12-26T01:00Z';await assert.rejects(scalarCatalog('harmonie','t2m',standard(),undefined,a.opt),/modelrun/);
 await assert.rejects(scalarCatalog('harmonie','t2m',standard(),undefined,fixture('harmonie',{changed:true}).opt),/wijzigt/);
 assert.equal(regularScalarFeed(standard()).grid.scalarFallback,true);
});
test('sneeuwdikte en temperatuur 850 zijn aparte, echte bronvelden; zonduur per uur', async()=>{
 const a=fixture('ecmwf');const f=await scalarCatalog('ecmwf','sdep',standard('ecmwf'),undefined,a.opt);assert.deepEqual(f.runs[0].native.fields,['snow_depth']);
 const z=await scalarCatalog('icond2','sunTotal',standard('icond2'),undefined,fixture('icond2').opt);assert.equal(z.runs[0].steps[0].sunHours,1);assert.equal(z.runs[0].steps[0].sunEstimated,false);
});
test('gedeelde detaillegenda’s hebben geldige kleuren en meerdere klassen rond nul',()=>{
 for(const layer of Object.keys(temperatureScales)){assert.equal(temperatureScales[layer].step,.1);assert.ok(temperatureLegend(layer).colors.length>100);assert.equal(temperatureColor(layer,NaN),null);}
 assert.notDeepEqual(temperatureColor('t2m',-.1),temperatureColor('t2m',.1));
 assert.equal(sunLevels.length,sunColors.length);assert.equal(band(sunLevels,NaN),-1);
 assert.equal(discreteRasterLayer('vis'),false);assert.equal(discreteRasterLayer('ptypeMap'),true);assert.equal(discreteRasterLayer('t2m'),false);assert.equal(discreteRasterLayer('sdep'),false);
});

test('Air temperature follows the measured scale, with a jump at freezing point',()=>{
 const near=(v,want)=>temperatureColor('t2m',v).forEach((c,i)=>assert.ok(Math.abs(c-want[i])<=2,v+': '+temperatureColor('t2m',v)));
 near(-20,[45,42,166]);near(-.05,[177,235,251]);near(0,[38,162,105]);near(5,[77,191,60]);near(7.5,[121,205,51]);near(15,[245,226,28]);near(30,[232,51,28]);near(60,[242,180,231]);
 const legend=temperatureLegend('t2m');assert.equal(legend.colors.length,201);assert.equal(legend.ticks[5],'0');
});
test('Dew point and wind chill use the same colour per degree as air temperature',()=>{
 for(const v of [-45,-20.3,-5,-.05,0,3.7,9.9])for(const layer of ['td2m','windchill'])assert.deepEqual(temperatureColor(layer,v),temperatureColor('t2m',v),layer+' '+v);
 assert.deepEqual(temperatureColor('td2m',24),temperatureColor('t2m',24));
 const legend=temperatureLegend('windchill');assert.equal(legend.colors.length,121);assert.deepEqual([legend.ticks[0],legend.ticks.at(-1)],['−50','10']);
});
test('Temperature at 850 hPa follows its own measured scale, with a jump at -5',()=>{
 const near=(v,want)=>temperatureColor('t850',v).forEach((c,i)=>assert.ok(Math.abs(c-want[i])<=4,v+': '+temperatureColor('t850',v)));
 near(-40,[189,151,237]);near(-20,[112,56,194]);near(-10,[28,127,240]);near(-5.05,[177,235,251]);near(-5,[38,162,105]);near(0,[112,202,52]);near(20,[181,13,47]);near(28.3,[125,12,85]);near(45,temperatureColor('t850',30));
 const legend=temperatureLegend('t850');assert.equal(legend.colors.length,141);assert.equal(legend.ticks[4],'0');
});
test('Temperature at 500 hPa follows its own measured scale, with a jump at -25',()=>{
 const near=(v,want)=>temperatureColor('t500',v).forEach((c,i)=>assert.ok(Math.abs(c-want[i])<=4,v+': '+temperatureColor('t500',v)));
 near(-60,[239,227,255]);near(-40,[112,56,194]);near(-30,[28,127,240]);near(-25.05,[177,235,251]);near(-25,[38,162,105]);near(-15,[165,218,41]);near(0,[255,116,20]);near(10,[181,13,47]);near(-75,temperatureColor('t500',-60));
 const legend=temperatureLegend('t500');assert.equal(legend.colors.length,141);assert.equal(legend.ticks[6],'0');
});
test('Snow depth follows the measured snow depth scale and starts at half a centimetre',()=>{
 const near=(v,want)=>snowScale.color(v).forEach((c,i)=>assert.ok(Math.abs(c-want[i])<=4,v+': '+snowScale.color(v)));
 assert.equal(snowScale.min,.5);near(1,[243,191,234]);near(5,[212,108,206]);near(20,[138,42,168]);near(50,[81,51,172]);near(100,[49,135,230]);near(150,[127,185,239]);near(400,snowScale.color(200));
 assert.deepEqual(snowScale.ticks,['0,5','1','2','5','10','20','50','100','200']);
});
test('Freezing level runs smoothly from blue at the ground to red at 5000 m',()=>{
 assert.deepEqual(freezingColor(0),[45,42,166]);assert.deepEqual(freezingColor(-20),freezingColor(0));
 assert.deepEqual(freezingColor(3000),[245,226,28]);assert.deepEqual(freezingColor(5000),[181,13,47]);assert.deepEqual(freezingColor(7000),freezingColor(5000));
 for(let m=0;m<5000;m+=10)freezingColor(m).forEach((c,i)=>assert.ok(Math.abs(c-freezingColor(m+10)[i])<=4,'jump at '+m));
 assert.equal(freezingLegend.length,101);assert.equal(freezingLevels.at(-1),5000);
});
test('Relative humidity follows from temperature and dew point, in the measured colours',()=>{
 assert.equal(relativeHumidity(10,10),100);assert.equal(relativeHumidity(10,10.2),100);assert.ok(Number.isNaN(relativeHumidity(NaN,4)));
 assert.ok(Math.abs(relativeHumidity(20,9.3)-50)<.3);assert.ok(Math.abs(relativeHumidity(0,-5)-69)<.6);
 assert.deepEqual(humidityColor(0),[77,5,5]);assert.deepEqual(humidityColor(45),[236,230,160]);assert.deepEqual(humidityColor(100),[42,63,160]);assert.equal(humidityColor(NaN),null);
 assert.equal(humidityLegend.colors.length,101);assert.equal(humidityLegend.ticks.length,11);
});
test('Humidity uses one shared grid for temperature and dew point',async()=>{
 const f=await scalarCatalog('harmonie','rh',standard(),undefined,{...fixture().opt,preferHR:false});
 assert.deepEqual(f.runs[0].native.fields,['temp','dauwpunt']);assert.equal(f.grid.h,195);
});
test('CAPE follows the measured scale and its unevenly spaced ticks',()=>{
 assert.deepEqual(capeColor(0),[246,247,245]);assert.deepEqual(capeColor(100),[124,180,210]);assert.deepEqual(capeColor(1000),[242,152,47]);assert.deepEqual(capeColor(9000),[53,208,230]);assert.equal(capeColor(NaN),null);
 assert.equal(capeLegend.ticks.length,10);assert.equal(capeLegend.colors.length,180);
});
test('CAPE has its own source field, and a model without it is refused',async()=>{
 await assert.rejects(scalarCatalog('harmonie','cape',standard(),undefined,fixture().opt),/ontbreekt/);
});
