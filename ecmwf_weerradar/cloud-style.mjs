// Sub-grid shapes are illustrative. Model fractions control covered area;
// height controls colour and the opacity of an occupied cloud fragment.
export const CLOUD_STYLES=Object.freeze({
  high:{label:'Hoge bewolking',rgb:[215,215,217],opacity:[.10,.25],sample:.12},
  mid:{label:'Middelbare bewolking',rgb:[200,200,201],opacity:[.50,.75],sample:.65},
  low:{label:'Lage bewolking',rgb:[184,184,186],opacity:[.60,.95],sample:.85},
});
// Display threshold, not an official aviation/warning category. Only an
// actual model cloud-base field may select this style; never cloud fraction.
export const VERY_LOW_CLOUD=Object.freeze({maxBase:150,rgb:[222,220,202],opacity:.85});
export const isVeryLowCloud=metres=>Number.isFinite(metres)&&metres>=0&&metres<VERY_LOW_CLOUD.maxBase;
const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
// Visible-light approximation for an IFS grid cell. The input paths are
// column masses per square metre of grid area. Assume 10 µm liquid droplets
// and 30 µm ice particles (spherical equivalent); 3/(2ρr) gives the mass
// extinction coefficients. Ice shape, sun angle, and vertical profiles
// would require a radiative transfer model such as RTTOV.
export function cloudReflectance(cover,liquid,ice){
  if(!(cover>0&&cover<=100&&Number.isFinite(liquid)&&Number.isFinite(ice))||liquid<0||ice<0)return NaN;
  const fraction=Math.max(.08,cover/100);
  const extinction=150*liquid+55*ice;
  return extinction/(extinction+7.7*fraction);
}
export function writeOpticalCloud(alpha,rgb,reflectance,pixels,offset){
  const brightness=.58*reflectance;
  for(let i=0;i<3;i++)pixels[offset+i]=rgb[i]+(208-rgb[i])*brightness;
  const opacity=alpha*(1-.34*(1-reflectance)+.60*(1-alpha)*reflectance);
  pixels[offset+3]=255*opacity;
}
function hash(x,y){let h=Math.imul(x,374761393)+Math.imul(y,668265263);h=Math.imul(h^(h>>>13),1274126177);return (h^(h>>>16))>>>0;}
const F=(Math.sqrt(3)-1)/2,G=(3-Math.sqrt(3))/6;
function corner(ix,iy,x,y){
  let a=.5-x*x-y*y;if(a<=0)return 0;
  const g=hash(ix,iy)&7;
  const dot=g<4?((g&1)?-x:x)+((g&2)?-y:y):g<6?((g&1)?-x:x):((g&1)?-y:y);
  a*=a;return a*a*dot;
}
function noise(x,y){
  // Simplex support is round, unlike the visible square cells of value noise.
  const s=(x+y)*F,i=Math.floor(x+s),j=Math.floor(y+s),t=(i+j)*G;
  const a=x-i+t,b=y-j+t,ix=a>b?1:0,iy=1-ix;
  return 70*(corner(i,j,a,b)+corner(i+ix,j+iy,a-ix+G,b-iy+G)+corner(i+1,j+1,a-1+2*G,b-1+2*G));
}
function visibility(scale,pixel){
  // Fade wavelengths smaller than a few screen pixels, rather than aliasing
  // them into scratches when the map is zoomed out.
  const f=clamp((scale/Math.max(pixel,.01)-1)/3);return f*f*(3-2*f);
}
// A global empirical CDF turns simplex noise into a uniform coverage rank.
// No per-tile normalization: patterns stay continuous across tile boundaries.
const cdf=new Float32Array(256);
for(let i=0;i<4096;i++)cdf[Math.round(clamp((noise(i*.754877666,i*.569840296)+1)/2)*255)]++;
for(let i=0,sum=0;i<cdf.length;i++){sum+=cdf[i];cdf[i]=sum/4096;}
const rank=n=>{const x=clamp((n+1)/2)*255,i=Math.min(254,Math.floor(x));return cdf[i]+(cdf[i+1]-cdf[i])*(x-i);};
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
// The broad shapes survive at country scale. Finer modulation comes in when
// the map can show it, so neither tiled edges nor pixel-size speckles appear.
const TEXTURE={
  high:{scale:28,along:92,across:28,skewX:.49,skewY:-.28,offsetX:0,offsetY:0},
  mid:{scale:41,along:58,across:44,skewX:-.14,skewY:.12,offsetX:67,offsetY:-19},
  low:{scale:34,along:43,across:34,skewX:.24,skewY:-.14,offsetX:-41,offsetY:23},
};
/** How much of a layer covers this point, as opacity. Identical formula to
 * the array-returning cloudLayerStyle; a tile renderer calls this millions of
 * times, so it allocates nothing and may reuse a precomputed `resolved`. */
export function cloudLayerOpacity(type,cover,lon,lat,detail=true,kmPerPixel=0,resolved){
  const style=CLOUD_STYLES[type],c=clamp(cover/100);
  if(!Number.isFinite(c)||c===0)return 0;
  if(!detail)return c*style.sample;
  const texture=TEXTURE[type];
  if(resolved===undefined)resolved=visibility(texture.scale,kmPerPixel);
  // Zoomed far out the structure is invisible; then the result is exactly the
  // averaged area and the noise need not be evaluated at all.
  if(resolved===0)return c*style.sample;
  const east=lon*70,north=lat*111;
  const x=(east+texture.skewX*north)/texture.along+texture.offsetX;
  const y=(north+texture.skewY*east)/texture.across+texture.offsetY;
  const broadRank=rank(noise(x,y));
  // Symmetric feathering preserves the requested area. Its width shrinks at
  // the endpoints so very small fractions stay confined and a full deck closes.
  const feather=Math.min(.09,c,1-c);
  const mask=c===1?1:smooth((c-broadRank+feather)/(2*feather));
  // At coarse zoom / with texture disabled, fractional area is averaged;
  // the intrinsic cloud opacity remains the same for every cover value.
  const area=c*(1-resolved)+mask*resolved;
  if(!area)return 0;
  const min=style.opacity[0],max=style.opacity[1];
  const fineStrength=.43*visibility(texture.scale*.39,kmPerPixel);
  const broadDensity=1-broadRank;
  const fineDensity=fineStrength?rank(noise(x*2.7+.6*y+19,y*2.4-.4*x-11)):broadDensity;
  const density=broadDensity+(fineDensity-broadDensity)*fineStrength;
  const occupied=density<.5?min+(style.sample-min)*2*density:style.sample+(max-style.sample)*(2*density-1);
  const opacity=style.sample+(occupied-style.sample)*resolved;
  return area*opacity;
}
/** Per-row structure visibility for the three layers; only kmPerPixel varies. */
export function cloudResolved(detail,kmPerPixel,out=new Float64Array(3)){
  out[0]=detail?visibility(TEXTURE.high.scale,kmPerPixel):0;
  out[1]=detail?visibility(TEXTURE.mid.scale,kmPerPixel):0;
  out[2]=detail?visibility(TEXTURE.low.scale,kmPerPixel):0;
  return out;
}
export function cloudLayerStyle(type,cover,lon,lat,detail=true,kmPerPixel=0){
  return [...CLOUD_STYLES[type].rgb,cloudLayerOpacity(type,cover,lon,lat,detail,kmPerPixel)];
}
// Visual priority, not an optical simulation: the compact low deck must
// retain its grey tone instead of being bleached by two lighter overlays.
// Higher layers remain visible through openings; legend switches expose
// each original field when a closed low deck obscures their contribution.
const LAYERS=Object.freeze([Object.freeze({type:'high',bit:4}),Object.freeze({type:'mid',bit:2}),Object.freeze({type:'low',bit:1})]);
const scratch=new Float64Array(3);
/** Blends the three layers into `rgb` and returns the resulting opacity.
 * Allocates nothing: a single tile calls this 65 536 times. `resolved` is the
 * optional per-row result of cloudResolved(). */
export function blendCloudLayers(low,mid,high,lon,lat,detail,kmPerPixel,visible,cloudBase,rgb,resolved){
  if(!Number.isFinite(low)||!Number.isFinite(mid)||!Number.isFinite(high))return 0;
  let r=0,g=0,b=0,a=0;
  for(let i=0;i<3;i++){
    const {type,bit}=LAYERS[i],cover=bit===4?high:bit===2?mid:low;
    if(!(visible&bit)||cover<=0)continue;
    const veryLow=bit===1&&isVeryLowCloud(cloudBase);
    const colour=veryLow?VERY_LOW_CLOUD.rgb:CLOUD_STYLES[type].rgb;
    const alpha=veryLow?clamp(cover/100)*VERY_LOW_CLOUD.opacity
      :cloudLayerOpacity(type,cover,lon,lat,detail,kmPerPixel,resolved?resolved[i]:undefined);
    if(!alpha)continue;
    r=colour[0]*alpha+r*(1-alpha);g=colour[1]*alpha+g*(1-alpha);b=colour[2]*alpha+b*(1-alpha);a=alpha+a*(1-alpha);
  }
  if(!a)return 0;
  rgb[0]=r/a;rgb[1]=g/a;rgb[2]=b/a;
  return a;
}
export function cloudStyle(low,mid,high,lon,lat,detail=true,kmPerPixel=0,visible=7,cloudBase=NaN){
  const a=blendCloudLayers(low,mid,high,lon,lat,detail,kmPerPixel,visible,cloudBase,scratch);
  return a?[Math.round(scratch[0]),Math.round(scratch[1]),Math.round(scratch[2]),a]:[0,0,0,0];
}
// Presentation-only icon classification: a full high veil must not use the
// same solid-cloud icon as a full low deck. Never expose this as model cover.
export function cloudIconType(low,mid,high){
  if(![low,mid,high].every(Number.isFinite))return null;
  // The icon only needs composited opacity; skip RGB blending and arrays.
  const highAlpha=cloudLayerOpacity('high',high,0,0,false);
  const midAlpha=cloudLayerOpacity('mid',mid,0,0,false);
  const lowAlpha=cloudLayerOpacity('low',low,0,0,false);
  const above=midAlpha+highAlpha*(1-midAlpha);
  const opacity=lowAlpha+above*(1-lowAlpha);
  // A full 12% high veil still filters sunshine: it is not a clear sky.
  return opacity<.08?'clear':opacity<.60?'filtered':'overcast';
}

// Normal cloud maps use averaged coverage. Compose their three fixed colours
// directly, without allocating or traversing style objects for every pixel.
// Keep the same high → middle → low operations and byte rounding as the
// general textured renderer, including missing layers and very low cloud.
export function writeAveragedCloud(low,mid,high,visible,cloudBase,pixels,offset){
  if(!Number.isFinite(low)||!Number.isFinite(mid)||!Number.isFinite(high))return;
  const styles=CLOUD_STYLES;
  const h=(visible&4)&&high>0?Math.min(1,high/100)*styles.high.sample:0;
  const m=(visible&2)&&mid>0?Math.min(1,mid/100)*styles.mid.sample:0;
  const l=(visible&1)&&low>0?Math.min(1,low/100)*styles.low.sample:0;
  const above=1-m,below=1-l;
  const a=l+(m+h*above)*below;
  if(!a)return;
  const veryLow=l>0&&isVeryLowCloud(cloudBase);
  const lowRGB=veryLow?VERY_LOW_CLOUD.rgb:styles.low.rgb,midRGB=styles.mid.rgb,highRGB=styles.high.rgb;
  const r=lowRGB[0]*l+(midRGB[0]*m+highRGB[0]*h*above)*below;
  const g=lowRGB[1]*l+(midRGB[1]*m+highRGB[1]*h*above)*below;
  const b=lowRGB[2]*l+(midRGB[2]*m+highRGB[2]*h*above)*below;
  pixels[offset]=Math.round(r/a);pixels[offset+1]=Math.round(g/a);pixels[offset+2]=Math.round(b/a);pixels[offset+3]=a*255;
}
