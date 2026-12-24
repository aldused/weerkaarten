import {scales} from './core.mjs';
// Lowest drawn class starts at 0.1 mm/h. A 3- or 6-hour model mean below that
// is mostly drizzle-level noise that paints whole sea areas as rain.
export const PRECIPITATION_THRESHOLD = scales.precipitation.breakpoints[3];
export const isPrecipitation = variable => variable==='precipitation'||variable==='snowfall_water_equivalent';
const BAND_OPACITY=.94;
// Exact piecewise mapping: the former uniform lookup rounded 0.047619 mm/h
// upwards across the 0.05 visibility threshold. Do not round weather values.
export function writePrecipitationColor(variable,value,output,offset=0) {
  if(!Number.isFinite(value)||value<PRECIPITATION_THRESHOLD){output.fill(0,offset,offset+4);return;}
  const {breakpoints:points,colors}=scales[variable];
  let i=3;
  while(i<points.length-2&&value>points[i+1])i++;
  // Flat classes: every intensity band has one colour and a hard edge. The
  // band from points[i] up to points[i+1] takes the upper stop's colour.
  for(let c=0;c<3;c++)output[offset+c]=colors[i+1][c];
  output[offset+3]=BAND_OPACITY*255;
}
export function precipitationColor(variable,value) {
  const color=new Uint8ClampedArray(4);writePrecipitationColor(variable,value,color);return [...color];
}
const ticks={precipitation:[.1,.3,1,4,30],snowfall_water_equivalent:[.1,.2,.5,2,8]};
export function precipitationLegend(variable='precipitation') {
  const values=ticks[variable];
  const position=value=>{
    let i=0;while(i<values.length-2&&value>values[i+1])i++;
    return (i+(value-values[i])/(values[i+1]-values[i]))*25;
  };
  const points=scales[variable].breakpoints.slice(3);
  // Two stops per class boundary give the legend the same hard steps.
  const stops=points.flatMap((value,i)=>{
    const percent=position(value),above=precipitationColor(variable,i===points.length-1?value:(value+points[i+1])/2);
    if(!i)return [{value,percent,rgba:above}];
    const below=precipitationColor(variable,(points[i-1]+value)/2);
    return i===points.length-1?[{value,percent,rgba:below}]:[{value,percent,rgba:below},{value,percent,rgba:above}];
  });
  return {values,labels:values.map((v,i)=>v.toLocaleString('nl-NL')+(i===values.length-1?'+':'')),stops,
    gradient:`linear-gradient(to right,${stops.map(({percent,rgba:[r,g,b,a]})=>`rgba(${r},${g},${b},${a/255}) ${percent}%`).join(',')})`};
}
