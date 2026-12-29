import {rainRateLevels,rainRateColors,rainRateTicks} from './rain-render.js?v=20261228-demo';
// Both endpoints must be from the same run. A missing grid is not dry weather.
export const rainSumLevels = [0,.1,.25,.5,1,2,3,5,7.5,10,15,20,30,50,75,100,150,200];
export const rainSumColors = ['#fbfbf9','#d3e7f9','#c3def6','#b0d3f3','#9bc6ee','#84b7e9','#6ca7e1','#5495d9','#3d84ce','#2b70be','#1d5ba8','#f9d534','#f5b42b','#f08a24','#d22b2b','#b32843','#9b2670','#7a1f86'];
export const rainSumTicks=rainSumLevels.map((v,i)=>i===rainSumLevels.length-1?'≥200':[0,3,4,5,7,9,11,13,15].includes(i)?String(v).replace('.',','):'');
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

// One hour uses exactly the colours of the hourly intensity layer; three hours
// turn yellow at 10 mm and longer periods at 20 mm.
const three=[0,.1,.25,.5,1,1.5,2,3,4,6,8,10,15,20,30,40,60,80];
const comma=v=>String(v).replace('.',',');
export function rainSumScale(hours){
  if(hours===1)return {levels:[0,...rainRateLevels],colors:[rainSumColors[0],...rainRateColors],ticks:['',...rainRateTicks]};
  if(hours===3)return {levels:three,colors:rainSumColors,ticks:three.map((v,i)=>i===17?'≥80':[0,3,4,6,8,11,13,15].includes(i)?comma(v):'')};
  return {levels:rainSumLevels,colors:rainSumColors,ticks:rainSumTicks};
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
