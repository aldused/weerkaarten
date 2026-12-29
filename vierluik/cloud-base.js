import {elevationLabels} from './height-levels.js';
import {logScale} from './rain-scale.js?v=20261229-d2kwartier';
import {visibilityScale} from './visibility-labels.js?v=20261229-d2kwartier';
export {METERS_PER_FOOT} from './height-levels.js';
// Visibility colours at a third of the distance, so that red means below about
// 150 m (500 ft), ordinary low cloud is yellow and fair-weather cloud is green.
export const cloudBaseLevels=[20,50,100,200,500,1000,2000,5000];
export const cloudBaseScale=logScale(cloudBaseLevels,visibilityScale.stops.map(([v,color])=>[v/3,color]));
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
