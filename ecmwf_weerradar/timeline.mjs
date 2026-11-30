import { HOUR, localDateKey, fmt, nearestIndex } from './core.mjs';

// All controls refer to the original frame index/UTC instant. Calendar days
// are Amsterdam days; never add 24 elapsed hours to obtain a local day.
export function forecastLabel(time,runTime,model='ECMWF') {
  time=new Date(time).getTime();
  const capital=s=>s.charAt(0).toUpperCase()+s.slice(1);
  const date=capital(fmt(time,{weekday:'long',day:'numeric',month:'long',year:'numeric'}));
  const mobileDate=capital(fmt(time,{weekday:'short',day:'numeric',month:'short'}));
  const clock=fmt(time,{hour:'2-digit',minute:'2-digit'});
  const repeated=[time-HOUR,time+HOUR].some(t=>localDateKey(t)===localDateKey(time)&&fmt(t,{hour:'2-digit',minute:'2-digit'})===clock);
  const offset=fmt(time,{timeZoneName:'shortOffset'}).split(' ').at(-1).replace('GMT','UTC');
  const zone=`Nederlandse ${offset==='UTC+2'?'zomertijd':'wintertijd'} (${offset})`;
  const text=`${date} • ${clock} uur${repeated?' ('+offset+')':''}`;
  const run=runTime===undefined?NaN:new Date(runTime).getTime();
  const runDate=Number.isFinite(run)?fmt(run,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):null;
  const runClock=Number.isFinite(run)?fmt(run,{hour:'2-digit',minute:'2-digit',timeZone:'UTC'}):null;
  const lead=Number.isFinite(run)?(time-run)/HOUR:null;
  return {date,mobileDate,clock,displayClock:clock+(repeated?' '+offset:''),text,full:`${text} • ${zone}`,zone,offset,runDate,runClock,lead,
    runLabel:runDate?`${model}-run ${runDate} • ${runClock} UTC`:null,leadLabel:lead===null?null:`verwachting +${lead} uur`};
}

export function nowFrameIndex(frames,now=Date.now()) {
  return frames.length?nearestIndex(frames,now):-1;
}

// A day tab changes the local calendar day, not the selected hour. Work with
// existing frames only: the target day can have fewer hours, coarser steps,
// or a missing/repeated hour at a daylight-saving transition.
export function chooseDayEntry(day, selectedTime) {
  if (!day?.entries?.length) return undefined;
  if (!Number.isFinite(selectedTime)) return day.target || day.entries[0];
  const sameInstant=day.entries.find(entry=>entry.time===selectedTime);
  if (sameInstant) return sameInstant;
  const clockMinutes=clock=>{
    const [hour,minute]=clock.split(':').map(Number);
    return hour*60+minute;
  };
  const selectedMinutes=clockMinutes(fmt(selectedTime,{hour:'2-digit',minute:'2-digit'}));
  return day.entries.reduce((best,entry)=>{
    const distance=Math.abs(clockMinutes(entry.clock)-selectedMinutes);
    const bestDistance=Math.abs(clockMinutes(best.clock)-selectedMinutes);
    // Equally near available hours use the earlier frame. On an autumn day
    // this also selects the first repeated hour unless that exact day/frame
    // was already selected (handled above).
    return distance<bestDistance || (distance===bestDistance && entry.time<best.time)?entry:best;
  });
}
export function groupForecastDays(frames, now=Date.now()) {
  const today=localDateKey(now),groups=new Map();
  frames.forEach((frame,index)=>{
    const key=localDateKey(frame.time);
    let day=groups.get(key);
    if(!day){
      const distance=Math.round((Date.parse(key)-Date.parse(today))/(24*HOUR));
      day={key,distance,label:['Vandaag','Morgen','Overmorgen'][distance]||fmt(frame.time,{weekday:'short'}),date:fmt(frame.time,{day:'numeric',month:'short'}),full:fmt(frame.time,{dateStyle:'full'}),hoursVisible:true,entries:[]};
      groups.set(key,day);
    }
    day.entries.push({index,time:frame.time,iso:frame.iso,clock:forecastLabel(frame.time).clock,interpolated:!!frame.between});
  });
  for(const day of groups.values()){
    const clocks=new Map();
    for(const entry of day.entries)clocks.set(entry.clock,(clocks.get(entry.clock)||0)+1);
    for(const entry of day.entries){
      // The repeated autumn hour is two different forecasts, not a duplicate.
      entry.label=entry.clock+(clocks.get(entry.clock)>1?` ${fmt(entry.time,{timeZoneName:'shortOffset'}).split(' ').at(-1)}`:'');
    }
    day.target=day.distance===0?day.entries[0]:day.entries.reduce((best,e)=>Math.abs(Number(e.clock.slice(0,2))-12)<Math.abs(Number(best.clock.slice(0,2))-12)?e:best);
  }
  return [...groups.values()];
}

// Display spacing is distinct from the source precipitation accumulation.
export function frameSpacingHours(timeline,index){
 const a=timeline[index],b=timeline[index+1]||timeline[index-1];
 return a&&b?Math.abs(b.time-a.time)/HOUR:null;
}
