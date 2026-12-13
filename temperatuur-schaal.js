// Weerlab · vaste temperatuurlegenda en lineaire interpolatie in sRGB.
window.WeerlabTemperatuur=(()=>{
  'use strict';
  const temperatureScale = [
    [-25, '#FF00FF'],
    [-20, '#C414EF'],
    [-15, '#7900DB'],
    [-10, '#08145E'],
    [ -5, '#0A9AE3'],
    [  0, '#89EAF2'],
    [  5, '#5BD85B'],
    [ 10, '#B0D86A'],
    [ 15, '#ECE854'],
    [ 20, '#FCC846'],
    [ 25, '#F08332'],
    [ 30, '#D12A31'],
    [ 35, '#A5111F'],
    [ 38, '#680E18']
  ];
  const min=temperatureScale[0][0],max=temperatureScale.at(-1)[0];
  const stops=Object.freeze(temperatureScale.map(([waarde,hex])=>Object.freeze({
    waarde,hex,fractie:(waarde-min)/(max-min),
    rgb:Object.freeze(hex.slice(1).match(/../g).map(h=>parseInt(h,16)))
  })));

  // Gebruik de ongeronde temperatuur. Alleen de uiteindelijke RGB-kanalen
  // worden afgerond. Een pixelbuffer als doel bespaart een array per pixel.
  function rgb(v,doel=[],index=0){
    if(!Number.isFinite(v))return null;
    v=Math.max(min,Math.min(max,v));
    let i=1;
    while(v>stops[i].waarde)i++;
    const a=stops[i-1],b=stops[i],f=(v-a.waarde)/(b.waarde-a.waarde);
    for(let k=0;k<3;k++)doel[index+k]=Math.round(a.rgb[k]+f*(b.rgb[k]-a.rgb[k]));
    return doel;
  }
  function kleur(v){
    const c=rgb(v);
    return c?'#'+c.map(k=>k.toString(16).padStart(2,'0')).join('').toUpperCase():null;
  }
  const getal=v=>Number.isFinite(v)?v.toFixed(1).replace('-0.0','0.0').replace('.',','):'–';
  return Object.freeze({stops,min,max,kleur,rgb,getal,
    water:'#E7EDF1',buren:'#F5F6F7',leeg:'#C4CFD6',kust:'#748696',provincie:'#FFFFFF',inkt:'#15344C'
  });
})();
