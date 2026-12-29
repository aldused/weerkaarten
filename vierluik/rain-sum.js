// Both endpoints must be from the same run. A missing grid is not dry weather.
const HOUR = 3600000;
export function rainWindow(run,end,hours){
  if(![6,12,24].includes(hours)||!Number.isFinite(end))return null;
  const start=end-hours*HOUR, runStart=Date.parse(run.time);
  if(!Number.isFinite(runStart)||start<runStart)return null;
  const endStep=run.steps[run.byTime.get(end)];
  const startStep=run.steps[run.byTime.get(start)];
  if(!endStep||(!startStep&&start!==runStart))return null;
  return {startStep,endStep,fromRunStart:start===runStart,estimated:!!(startStep?.interpolation||endStep.interpolation)};
}
export function differenceRain(end,start,fromRunStart){
  if(!end||(!fromRunStart&&(!start||start.length!==end.length)))return null;
  const total=Float32Array.from(end,(value,i)=>{
    const prior=fromRunStart?0:start[i];
    return Number.isFinite(value)&&Number.isFinite(prior)&&prior>=0&&value>=prior?value-prior:NaN;
  });
  return total.some(Number.isFinite)?total:null;
}

// Short sums add the separate hourly fields. Subtracting two run totals would
// lose precision, because those totals are stored more coarsely.
export const isShortSum=hours=>hours===1||hours===3;
export function shortRainWindow(run,end,hours){
  if(!isShortSum(hours)||!Number.isFinite(end)||end-hours*HOUR<Date.parse(run.time))return null;
  const hourly=Array.from({length:hours},(_,i)=>run.steps[run.byTime.get(end-i*HOUR)]);
  if(hourly.some(s=>!s))return null;
  // An intermediate hour belongs to the source period that ends at its right-hand step.
  const steps=hourly.map(s=>s.interpolation?s.interpolation.right:s);
  // A sum is exact when it starts and ends on source steps.
  const first=run.steps[run.byTime.get(end-hours*HOUR)];
  return {steps,estimated:!!(hourly[0].interpolation||first?.interpolation)};
}
export function addRain(rates){
  if(!rates.length||rates.some(r=>!r||r.length!==rates[0].length))return null;
  return Float32Array.from(rates[0],(_,i)=>rates.reduce((sum,r)=>sum+r[i],0));
}
