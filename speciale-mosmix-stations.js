// Speciale MOS/MIX en TV gebruiken voor iedere stationswaarde hetzelfde roosterpunt.
window.WeerlabMosStations = (() => {
// De modelkeuze in het menu heeft geen invloed op deze drie Weerlab-bronnen.
const lokaal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || new URLSearchParams(location.search).has('localData');
const DATA = lokaal ? '' : 'https://data.weerlab.nl/';
const WGT = lokaal ? 'wgt/' : DATA;
const eigen = Object.freeze({
  tx: WGT + 'wgt_tx_dagen.json',
  tn: WGT + 'wgt_nachten.json',
  wind: WGT + 'wgt_wind.json'
});
const WIND_KUST = new Set(['Vlieland','Terschelling','Den Helder','Hoek van Holland','Vlissingen']);
function temperatuur(raw){
  const v=TemperatureMap.decode16(raw);
  return v>=-90 && v<=65 ? v : NaN;
}
// KNMI-stations van de TX-MOS (identiek aan `stations` in wgt_tx_latest.json; EDR-coördinaten).
const KNMI = [['Berkhout', 52.6428, 4.9789],
  ['Cabauw', 51.9692, 4.9258],
  ['De Bilt', 52.0989, 5.1797],
  ['Deelen', 52.0589, 5.8731],
  ['Den Helder', 52.9269, 4.7811],
  ['Eelde', 53.1236, 6.5847],
  ['Eindhoven', 51.4631, 5.3856],
  ['Ell', 51.1967, 5.7625],
  ['Gilze-Rijen', 51.565, 4.9353],
  ['Heino', 52.4344, 6.2589],
  ['Herwijnen', 51.8578, 5.1453],
  ['Hoek van Holland', 51.9911, 4.1217],
  ['Hoogeveen', 52.7489, 6.5731],
  ['Horst', 51.4869, 6.0561],
  ['Hupsel', 52.0678, 6.6567],
  ['Lauwersoog', 53.4117, 6.1992],
  ['Leeuwarden', 53.2231, 5.7517],
  ['Lelystad', 52.4483, 5.5081],
  ['Maastricht', 50.9053, 5.7619],
  ['Marknesse', 52.7019, 5.8875],
  ['Nieuw Beerta', 53.1944, 7.1492],
  ['Rotterdam Airport', 51.9606, 4.4469],
  ['Schiphol', 52.3172, 4.7897],
  ['Stavoren', 52.8967, 5.3833],
  ['Terschelling', 53.3911, 5.3458],
  ['Twenthe', 52.2731, 6.8908],
  ['Vlieland', 53.24, 4.9208],
  ['Vlissingen', 51.4414, 3.5958],
  ['Volkel', 51.6586, 5.7067],
  ['Voorschoten', 52.1397, 4.4364],
  ['Westdorpe', 51.2247, 3.8611],
  ['Wijk aan Zee', 52.5053, 4.6031],
  ['Wilhelminadorp', 51.5258, 3.8836],
  ['Woensdrecht', 51.4478, 4.3419]];
function celVoor(R,lat,lon){
  if(!R)return null;
  let best=null, afstand=Infinity;
  for(let i=0;i<R.iy.length;i++){
    const d=(R.lat0+R.iy[i]*R.dlat-lat)**2+((R.lon0+R.ix[i]*R.dlon-lon)*.62)**2;
    if(d<afstand){best=i;afstand=d}
  }
  return best;
}
  return {KNMI,celVoor,temperatuur,WIND_KUST,eigen,WGT,DATA};
})();
