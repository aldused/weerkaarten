import {elevationLabels} from './height-levels.js';
import {logScale} from './rain-scale.js?v=20261230-windkracht';
export {METERS_PER_FOOT} from './height-levels.js';
// Measured from the "Cloud base" legend on woutervanbernebeek.nl (29 December 2026):
// purple and red for low cloud, yellow at 500 m, green at 1 to 2 km, pale blue above.
export const cloudBaseLevels=[30,50,100,200,500,1000,2000,6000];
export const cloudBaseScale=logScale(cloudBaseLevels,[
 [30,'#2b0b5b'],[34,'#37106c'],[39,'#441580'],[44,'#501993'],[50,'#5d1ea6'],[59,'#7025b1'],[71,'#832cbd'],
 [84,'#9a31ae'],[100,'#b23593'],[119,'#b22b6a'],[141,'#b12142'],[168,'#c22b30'],[200,'#dc3f2b'],[251,'#e76031'],
 [316,'#f08638'],[398,'#f5b84a'],[500,'#f2dc5c'],[595,'#d9d95a'],[707,'#c1d55a'],[841,'#a0cb57'],[1000,'#80c055'],
 [1189,'#71bd62'],[1414,'#63b96f'],[1682,'#6fc081'],[2000,'#87cc99'],[2632,'#9ed5c9'],[3464,'#b8dde5'],[4559,'#d3e5f5'],
 [6000,'#eff4fa']]);
export function cloudBaseData(raw,info={}){
 const clearSky=info.clearSky===undefined?9999:info.clearSky,status=new Uint8Array(raw.length);
 const values=Float32Array.from(raw,(value,i)=>{
  // Do not present the 20 km upper-limit code as a diagnosed cloud layer.
  // Keep lower high-cloud values, including the packed ECMWF 31,750 ft value.
  if(!Number.isFinite(value)||value<0||value>=20000)return NaN;
  if(clearSky!==null&&value===clearSky){status[i]=2;return NaN;}
  status[i]=1;return value;
 });
 return {values,status};
}
export function heightLabels(meters,ceiling=false){
 if(!Number.isFinite(meters)||meters<0)return null;
 const limited=ceiling&&meters>=5000,value=limited?5000:meters,prefix=limited?'≥':'';
 return elevationLabels(value).map(label => prefix + label);
}
