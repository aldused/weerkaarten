// Per-model run status for the shared timeline. A model always shows one
// complete run, so "late" describes the whole run and never a single hour.
import {hourlyTimes} from './forecast-core.js?v=20261128-uurbestanden';
const HOUR=3600000;
// Oldest run age, in hours, that is still normal: run interval plus usual
// processing time plus margin. Beyond it a newer run should have been in.
export const normalAge={harmonie:7,harmonie46:7,icond2:7,icond2ruc:4,arome:13,ukv:13,gfs:14,iconeu:12,ecmwf:16};
export function hourStates(feed,times,rainHours=0){
 const run=feed.runs[0],start=Date.parse(run.time);
 const source=new Set(run.steps.map(s=>Date.parse(s.valid))),known=new Set([...source,...hourlyTimes(feed)]);
 const last=Math.max(...known);
 return times.map(t=>{
  if(t>last)return 'beyond';
  if(feed.momentUnavailable||feed.rainUnavailable||!known.has(t))return 'gap';
  if(rainHours){
   const from=t-rainHours*HOUR;
   if(from<start||(from!==start&&!known.has(from)))return 'gap';
   if(rainHours===3&&[1,2].some(h=>!known.has(t-h*HOUR)))return 'gap';
  }
  return source.has(t)?'source':'between';
 });
}
export function mergeStates(states){
 const out=[];
 for(const s of states)if(out.at(-1)?.state===s)out.at(-1).hours++;else out.push({state:s,hours:1});
 return out;
}
export function runStatus(feed,times,{rainHours=0,now=Date.now()}={}){
 const time=Date.parse(feed.runs[0].time),age=(now-time)/HOUR;
 return {time,age,late:age>(normalAge[feed.key]??16),segments:mergeStates(hourStates(feed,times,rainHours))};
}
