// Cells and runs without reliable precipitation. The producer lists them in
// `neerslag_controle`; the byte files contain 0 there, so without this list a
// missing cell would look dry. Missing is never drawn as "no precipitation".
export const rainOutageMessage='Geen neerslag in deze modelrun: het bronbestand bevat fouten. Andere kaartlagen zijn wel bruikbaar.';
export const hasRainOutage=meta=>meta?.neerslag_controle?.status==='weg';
export class RainOutage extends Error{
 constructor(){super(rainOutageMessage);this.name='RainOutage';}
}
// Returns {hours:{lead:[cell]},total} for the parameter record, or undefined.
export function rainGaps(meta,name){
 const check=meta?.neerslag_controle;
 if(check?.status!=='deels'||!['neerslag','cumul'].includes(name))return undefined;
 const own=meta.parameters?.[name]?.grid||meta.grid,rain=meta.parameters?.neerslag?.grid||meta.grid;
 const same=own&&rain&&['n_lat','n_lon','lat_min','lat_max','lon_min','lon_max'].every(k=>own[k]===rain[k]);
 const hours=check.ontbrekend,size=rain?.n_lat*rain?.n_lon;
 if(!same||!hours||typeof hours!=='object'||!Object.keys(hours).length||
   Object.entries(hours).some(([lead,cells])=>!/^[1-9]\d{0,2}$/.test(lead)||!Array.isArray(cells)||
     cells.some(i=>!Number.isInteger(i)||i<0||i>=size)))throw Error('Ongeldige lijst met ontbrekende neerslag');
 return {hours,total:name==='cumul'};
}
// An hourly field misses its own hours. A total since the run start misses
// every later hour as well.
export function missingCells(gaps,lead){
 if(!gaps)return null;
 const out=new Set();
 for(const [hour,cells] of Object.entries(gaps.hours))
  if(gaps.total?Number(hour)<=lead:Number(hour)===lead)for(const i of cells)out.add(i);
 return out.size?out:null;
}
