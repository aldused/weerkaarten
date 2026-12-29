// Positions for numbers on a map: a regular grid in degrees, so the numbers
// stay on the same place when the map is moved or the hour changes.
const steps=[.05,.1,.15,.2,.25,.3,.4,.5,.6,.75,1,1.5,2,3,5];
const step=degrees=>steps.find(s=>s>=degrees)??10;
export function gridSpots({west,north,east,south},pxLon,pxLat,minX,minY){
 const dx=step(minX/pxLon),dy=step(minY/pxLat),spots=[];
 for(let j=Math.ceil(south/dy);j*dy<=north;j++)for(let i=Math.ceil(west/dx);i*dx<=east;i++)spots.push([+(i*dx).toFixed(4),+(j*dy).toFixed(4)]);
 return spots;
}
