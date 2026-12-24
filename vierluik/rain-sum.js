// Both endpoints must be from the same run. A missing grid is not dry weather.
export const rainSumLevels = [0,.1,.5,1,2,5,10,15,20,30,50,75,100,150,200];
export const rainSumColors = ['#eef2f5','#d4eefe','#a5e1f7','#6bcbf4','#32afe9','#258acb','#3269b7','#5256b7',
  '#7851b2','#a348b1','#ca46a1','#de5385','#e76465','#f08c54','#faba62'];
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
