// Shared quiet base map. The coast leads, national borders follow, lakes and
// provinces stay in the background. The palettes keep the same hierarchy:
// open  – weather on a light map (precipitation, snow)
// full  – a colour in every pixel (temperature, wind)
// cloud – cloud cover, light to dark
// veil  – clouds in white over green land and dark sea, also under the weather map
// dark  – the RGB cloud composite with light lines
const light={sea:'#ebf0f3',land:'#fdfdfb',casing:'#ffffffb3',coast:'#1f2c42',border:'#4d5a6e',lake:'#6f7f92',province:'#3c4b5f66'};
export const baseMaps={
 open:light,
 full:{...light,casing:'#ffffff99',border:'#3f4d60',lake:'#45566bb0',province:'#2b3a4e66'},
 // Clouds run from near white to dark slate, so every line carries a casing.
 cloud:{...light,casing:'#f7fafde0',border:'#3f4d60',lake:'#33455ccc',lakeCasing:'#f7fafd80',province:'#2b3a4eb0',provinceCasing:'#f7fafd70'},
 veil:{sea:'#0d2853',land:'#4e6a3c',casing:'#0d285326',coast:'#a9b8e6',border:'#c3cde9',lake:'#a9b8e6',province:'#c9d3e8a0'},
 dark:{...light,casing:'#15202de0',coast:'#f2f6fa',border:'#d3dde6',lake:'#dfe7ee',lakeCasing:'#15202da0',province:'#e6edf4d0',provinceCasing:'#15202d80'}
};
const openLayers=new Set(['rate','rainNow','radar','ptot','ptypeMap','sdep','snow1','snow3','snowSum']);
const cloudLayers=new Set(['clouds']);
const veilLayers=new Set(['weather','cloudTotal','cloudLowFirst','cloudHigh','cloudMiddle','cloudLow']);
export function baseMapFor(layer){
 return baseMaps[layer==='cloudRgb'?'dark':veilLayers.has(layer)?'veil':openLayers.has(layer)?'open':cloudLayers.has(layer)?'cloud':'full'];
}
