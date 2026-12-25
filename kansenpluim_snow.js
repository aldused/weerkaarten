/* Exact same-run ECMWF point archive: snowfall amounts are already in cm, built
 * from native accumulated sf using 0.7 cm/mm water-equivalent. Member 0 is not PF. */
(function(root){
  'use strict';
  const HOUR=3600000, DAY=24*HOUR, THRESHOLD=.1;
  const valid=v=>typeof v==='number' && Number.isFinite(v) && v>=0;
  const unavailable=days=>Array.from({length:50},()=>days.map(()=>null));
  function dailySnow(payload,days,run,lat,lon){
    const blank=unavailable(days), start=Date.parse(run), times=payload?.times_ms, rows=payload?.members?.snowfall;
    if(!Number.isFinite(start)||payload?.schema!==1||Date.parse(payload.run)!==start||payload.latitude!==lat||payload.longitude!==lon||!Array.isArray(times)||!Array.isArray(rows)||rows.length!==51||times[0]!==start)return blank;
    const hours=[0,12].includes(new Date(start).getUTCHours())?360:144;
    if(times.at(-1)!==start+hours*HOUR)return blank;
    // Native 3/6-hour steps or the producer's hourly, mass-conserving subdivision.
    const hourly=times.length===hours+1;
    const expected=hourly?Array.from({length:hours+1},(_,i)=>i):[0,...Array.from({length:Math.min(hours,144)/3},(_,i)=>(i+1)*3),...Array.from({length:Math.max(0,hours-144)/6},(_,i)=>150+i*6)];
    if(times.length!==expected.length||times.some((t,i)=>t!==start+expected[i]*HOUR))return blank;
    const indices=new Map(times.map((t,i)=>[t,i]));
    return rows.slice(1).map(row=>days.map(day=>{
      const a=Date.parse(day+'T00:00:00Z'),i=indices.get(a),j=indices.get(a+DAY);
      if(i===undefined||j===undefined||!Array.isArray(row)||row.length!==times.length)return null;
      let sum=0;
      // Each value is the snowfall for the preceding interval. Midnight itself is excluded at the start.
      for(let k=i+1;k<=j;k++){if(!valid(row[k]))return null;sum+=row[k];}
      return sum;
    }));
  }
  function values(matrix,i){
    if(!Array.isArray(matrix)||matrix.length!==50)return null;
    const a=matrix.map(row=>row?.[i]);return a.every(valid)?a:null;
  }
  function probability(matrix,i,threshold=THRESHOLD){
    const a=values(matrix,i);return a?2*a.filter(v=>v+1e-10>=threshold).length:null;
  }
  function discussion(matrix,days){
    const f=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1}), label=d=>new Intl.DateTimeFormat('nl-NL',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
    const known=days.map((day,i)=>({day,i,p:probability(matrix,i)})).filter(d=>d.p!==null);
    if(!known.length)return 'Voor deze modelrun zijn geen volledige sneeuwgegevens van alle 50 ensembleleden beschikbaar. De sneeuwkans is daarom onbekend.';
    const missing=known.length!==days.length?' Voor '+(days.length-known.length===1?'één dag ontbreken volledige sneeuwgegevens.':`${days.length-known.length} dagen ontbreken volledige sneeuwgegevens.`):'';
    const peak=known.reduce((a,b)=>a.p>=b.p?a:b);
    if(!peak.p)return `Van ${label(known[0].day)} tot en met ${label(known.at(-1).day)} berekent geen van de 50 ensembleleden op de beschikbare dagen minstens 0,1 cm nieuwe sneeuw. Er is dus geen sneeuwsignaal in deze berekeningen.`+missing;
    const first=known.find(d=>d.p>0), preceding=known.filter(d=>d.i<first.i);
    const lead=preceding.length===first.i&&preceding.length ? `Tot en met ${label(preceding.at(-1).day)} haalt geen lid de sneeuwgrens van 0,1 cm. ` : '';
    const onset=first.i!==peak.i ? `Op ${label(first.day)} verschijnt het eerste sneeuwsignaal (${first.p}%). ` : '';
    const snowy=values(matrix,peak.i).filter(v=>v+1e-10>=THRESHOLD),lo=Math.min(...snowy),hi=Math.max(...snowy);
    const amount=f.format(lo)===f.format(hi)?`circa ${f.format(hi)} cm`:`circa ${f.format(lo)} tot ${f.format(hi)} cm`;
    return lead+onset+`De grootste kans op minstens 0,1 cm nieuwe sneeuw ligt op ${label(peak.day)}: ${peak.p}% (${peak.p/2} van de 50 berekeningen). De leden die sneeuw berekenen komen die dag uit op ${amount}; dit zegt niets over hoeveel sneeuw blijft liggen.`+missing;
  }
  const api={dailySnow,values,probability,discussion,unavailable,THRESHOLD};
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.WeerlabKansenSnow=api;
})(typeof globalThis==='undefined'?null:globalThis);
