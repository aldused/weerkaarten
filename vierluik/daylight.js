// Dezelfde iteratieve Meeus/NOAA-berekening als Daglengte, station De Bilt (260).
const LAT=52.1,LON=5.18,RAD=Math.PI/180;
const HOUR=3600000;
const localHour=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',hourCycle:'h23'});

function solar(ms){
 const t=(ms/86400000+2440587.5-2451545)/36525;
 const l=((280.46646+t*(36000.76983+t*0.0003032))%360+360)%360;
 const m=357.52911+t*(35999.05029-0.0001537*t), e=0.016708634-t*(0.000042037+0.0000001267*t);
 const c=Math.sin(m*RAD)*(1.914602-t*(0.004817+0.000014*t))+Math.sin(2*m*RAD)*(0.019993-0.000101*t)+Math.sin(3*m*RAD)*0.000289;
 const omega=125.04-1934.136*t, lambda=l+c-0.00569-0.00478*Math.sin(omega*RAD);
 const eps=23+(26+(21.448-t*(46.815+t*(0.00059-t*0.001813)))/60)/60+0.00256*Math.cos(omega*RAD);
 const dec=Math.asin(Math.sin(eps*RAD)*Math.sin(lambda*RAD));
 const y=Math.tan(eps*RAD/2)**2;
 const eq=4/RAD*(y*Math.sin(2*l*RAD)-2*e*Math.sin(m*RAD)+4*e*y*Math.sin(m*RAD)*Math.cos(2*l*RAD)-0.5*y*y*Math.sin(4*l*RAD)-1.25*e*e*Math.sin(2*m*RAD));
 return {dec,eq};
}
function event(day,sign){
 let minutes=720-4*LON+sign*360;
 for(let n=0;n<6;n++){
  const {dec,eq}=solar(day+minutes*60000);
  const ha=Math.acos((Math.cos(90.833*RAD)-Math.sin(LAT*RAD)*Math.sin(dec))/(Math.cos(LAT*RAD)*Math.cos(dec)))/RAD;
  minutes=720-4*LON-eq+sign*4*ha;
 }
 return day+minutes*60000;
}

export function sunTimes(localDate){
  // In De Bilt vallen opkomst en ondergang altijd op dezelfde UTC-datum als de lokale dag.
  const day=Date.parse(localDate+'T00:00:00Z');
  return {rise:event(day,-1),set:event(day,1)};
}

// De positie van een uur is het midden van de knop. Tussen twee knoppen
// interpoleren we over het werkelijke tijdverschil, ook bij ontbrekende uren.
export function hourLight(times,index,{rise,set}){
  const center=times[index];
  const left=((times[index-1]??(center-HOUR))+center)/2;
  const right=((times[index+1]??(center+HOUR))+center)/2;
  function position(stamp){
    if(stamp<=left)return 0;
    if(stamp>=right)return 100;
    return 50+50*(stamp-center)/(stamp<center?center-left:right-center);
  }
  return {start:position(rise),end:position(set),midnight:Number(localHour.format(center))===0};
}
