// Precipitation that the source file does not deliver reliably. The bytes hold
// 0 in those cells; only the manifest tells missing apart from dry weather.
export const PRECIPITATION_OUTAGE='Geen neerslag in deze modelrun: het bronbestand bevat fouten. Andere kaartlagen zijn wel bruikbaar.';
export const PRECIPITATION_GAPS='Donker gestreepte plekken: geen betrouwbare neerslaggegevens.';
// Set only by an explicit notice in the source manifest, never inferred.
export const hasPrecipitation=meta=>!meta?.precipitationMissing;
export function gapCells(manifest,step){
 const check=manifest?.precipitation_check;
 if(check?.status!=='partial')return null;
 const grid=manifest.fields?.precipitation?.grid,size=grid?.n_lat*grid?.n_lon;
 if(!check.missing||typeof check.missing!=='object'||!Object.keys(check.missing).length)throw Error('Lijst met ontbrekende neerslag is ongeldig');
 const cells=check.missing[step];
 if(cells===undefined)return null;
 if(!Array.isArray(cells)||cells.some(i=>!Number.isInteger(i)||i<0||i>=size))throw Error('Lijst met ontbrekende neerslag is ongeldig');
 return cells.length?new Set(cells):null;
}
// Bilinear sampling loses every pixel next to a missing cell. Fall back to the
// nearest source cell there, so that a gap keeps the size of the source cell.
export function sampleAroundGap(value,field,values,lat,lon){
 return Number.isFinite(value)?value:field.grid.getNearestNeighborValue(values,lat,lon);
}
// Category for a gap inside the model area; outside that area stays empty.
export const MISSING_WEATHER=10;
export const insideGrid=(g,lat,lon)=>lat>=g.lat_min&&lat<=g.lat_max&&lon>=g.lon_min&&lon<=g.lon_max;
// Dark, dense stripes: a single cell can be only a few pixels wide.
export function writeMissing(pixels,offset,x,y){
 const dark=(x+y)%4<2;
 pixels[offset]=dark?52:228;pixels[offset+1]=dark?60:232;pixels[offset+2]=dark?74:236;pixels[offset+3]=255;
}
