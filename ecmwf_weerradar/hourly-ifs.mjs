import {CLOUD_CONDENSATE_KEYS,CLOUD_KEYS} from './cloud-fields.mjs';
import {HOUR,nearestIndex} from './core.mjs';

const periodFields=new Set(['precipitation','snowfall_water_equivalent','wind_gusts_10m']);
export const usesIFSPeriod=variable=>periodFields.has(variable);

export function hourlyIFSFrames(native,now){
  const frames=[];
  for(const [i,after] of native.entries()){
    const before=native[i-1];
    if(before)for(let time=before.time+HOUR;time<after.time;time+=HOUR){
      frames.push({...after,time,iso:new Date(time).toISOString(),url:`${after.url}/hourly/${time}`,
        between:{before,after,fraction:(time-before.time)/(after.time-before.time)}});
    }
    frames.push(after);
  }
  return frames.slice(nearestIndex(frames,now));
}

export function blendIFSFields(before,after,frame,variable){
  const {fraction}=frame.between;
  const first=before.data,second=after.data;
  if(before.packed.kind!=='regular'||after.packed.kind!=='regular'||
      JSON.stringify(before.packed.grid)!==JSON.stringify(after.packed.grid))throw Error('ECMWF-roosters voor het tussenuur wijken af');
  const mix=(a,b)=>Float32Array.from(a,(value,i)=>value+fraction*(b[i]-value));
  const packed={...after.packed,source:frame.url},data={...second,metadata:packed,values:mix(first.values,second.values)};
  const output={...after,data,packed,key:`${before.key}|${after.key}|${frame.time}`};
  for(const key of [...CLOUD_KEYS,...CLOUD_CONDENSATE_KEYS]){
    delete output[key];delete data[key];
    if(first[key]&&second[key])output[key]=data[key]=mix(first[key],second[key]);
  }
  if(first.directions&&second.directions){
    // Interpolating vector components handles both 359°→1° and calm winds.
    data.directions=new Float32Array(first.directions.length);
    for(let i=0;i<data.directions.length;i++){
      const a=first.directions[i]*Math.PI/180,b=second.directions[i]*Math.PI/180;
      const u=first.values[i]*(1-fraction),v=second.values[i]*fraction;
      const x=u*Math.sin(a)+v*Math.sin(b),y=u*Math.cos(a)+v*Math.cos(b);
      data.values[i]=Math.hypot(x,y);
      data.directions[i]=(Math.atan2(x,y)*180/Math.PI+360)%360;
    }
  }
  if(variable.endsWith('_total')){
    if(first.start!==second.start||first.end!==frame.between.before.time||second.end!==frame.between.after.time)throw Error('ECMWF-somtijdvakken voor het tussenuur wijken af');
    data.end=frame.time;
    packed.accumulation={...packed.accumulation,end:frame.time};
  }
  return output;
}
