// Zelfde NOAA-benadering als editor-src/regio-sun.js, voor De Bilt.
// Reken in UTC, zodat de zonsopkomst ook op de klokwisseldag goed ligt.
const HOUR=3600000, DAY=24*HOUR;
const localHour=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',hourCycle:'h23'});

function solarEvents(midnight){
  const year=new Date(midnight).getUTCFullYear();
  const day=1+(midnight-Date.UTC(year,0,1))/86400000;
  const yearDays=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000;
  const g=2*Math.PI/yearDays*(day-1), rad=Math.PI/180;
  const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
  const dec=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
  const lat=52.10*rad, ha=Math.acos(Math.cos(90.833*rad)/(Math.cos(lat)*Math.cos(dec))-Math.tan(lat)*Math.tan(dec))/rad;
  const noon=midnight+(720-4*5.18-eq)*60000;
  return [{time:noon-ha*240000,kind:'day'},{time:noon+ha*240000,kind:'night'}];
}

// De schuif verdeelt modelstappen gelijkmatig, ook als er uren ontbreken.
export function daylightMarks(times){
  if(times.length<2)return [];
  const first=times[0],last=times.at(-1),marks=[];
  let i=1;
  for(let utc=Math.floor(first/DAY)*DAY;utc<=last+DAY;utc+=DAY){
    const midnight=utc-(Number(localHour.format(utc)))*HOUR;
    for(const event of [{time:midnight,kind:'midnight'},...solarEvents(utc)]){
      if(event.time<=first){
        if(event.kind!=='midnight')marks[0]={kind:event.kind,percent:0};
        continue;
      }
      if(event.time>=last)break;
      while(times[i]<event.time)i++;
      const part=(event.time-times[i-1])/(times[i]-times[i-1]);
      marks.push({kind:event.kind,percent:100*(i-1+part)/(times.length-1)});
    }
  }
  if(marks[0]?.percent!==0)marks.unshift({kind:'night',percent:0});
  return marks;
}
