// Which part of the map is in view. A pane can only show area that has data, so the
// centre asked for and the centre shown may differ. Only the first one is remembered:
// otherwise a tall pane would push the map north for the next, wider pane.
export const HOME={lat:52.12,lon:5.27,zoom:1};
const NL={south:50.75,north:53.56},clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const isHome=v=>v.lat===HOME.lat&&v.lon===HOME.lon;
// Default view: the whole Netherlands, Limburg included, below a header that lies on the map.
export function homeLat(height,scale,header=0){
 const visible=height/scale,top=header/scale,margin=clamp((visible-top-(NL.north-NL.south))/2,0,.1);
 return Math.min(NL.south-margin+visible/2,Math.max(HOME.lat,NL.north+margin+top-visible/2));
}
export function shownCentre(want,{width,height,scale,horizontal,limits,header=0}){
 // The small margin absorbs rounding when the pane fits the area exactly.
 const halfX=width/2/(scale*horizontal),halfY=height/2/scale;
 const lat=isHome(want)?homeLat(height,scale,header):want.lat;
 return {lon:halfX*2>limits.east-limits.west+1e-6?HOME.lon:clamp(want.lon,limits.west+halfX,limits.east-halfX),
  lat:halfY*2>limits.north-limits.south+1e-6?HOME.lat:clamp(lat,limits.south+halfY,limits.north-halfY)};
}
// Numbers stay clear of the model name and the label below it. Above the map (no header
// space) only that label is left; in a 2x2 pane both are as narrow as their text.
export const behindHeader=(x,y,header=0,narrow=false)=>y<(header?92:46)&&(!!header&&!narrow||x<350);
export function mapScale(zoom,{width,height,horizontal,limits,header=0,quad=false,fill=false}){
 const overview=Math.min(width/(4.25*horizontal),height/4.4);
 const high=header?(height-header)/2.95:height/(quad?3.08:3.25);
 const paneFill=width/height>1.55?Math.min(width/(7.2*horizontal),high):overview;
 // Fill the pane with data, but on very wide panes keep the whole country in view.
 const cover=Math.max(height/(limits.north-limits.south),Math.min(width/((limits.east-limits.west)*horizontal),height/2.95));
 // A video never shows a strip beside the model area, however wide it is.
 return Math.max(overview*zoom,paneFill*zoom,cover,fill?width/((limits.east-limits.west)*horizontal):0);
}
