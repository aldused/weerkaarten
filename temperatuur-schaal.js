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
  // Temperatuur gebruikt lineaire afstanden. Voor neerslag krijgen de lage
  // hoeveelheden en kleine kansen extra ruimte in dezelfde legenda als op de kaart.
  function schaal(punten,eenheid,lineair=false){
    const min=punten[0][0],max=punten.at(-1)[0];
    const stops=Object.freeze(punten.map(([waarde,hex],i)=>Object.freeze({
      waarde,hex,fractie:lineair?(waarde-min)/(max-min):i/(punten.length-1),
      rgb:Object.freeze(hex.slice(1).match(/../g).map(h=>parseInt(h,16)))
    })));

    // Gebruik de ongeronde waarde. Alleen de uiteindelijke RGB-kanalen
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
    return Object.freeze({stops,min,max,kleur,rgb,eenheid});
  }
  const getal=v=>Number.isFinite(v)?v.toFixed(1).replace('-0.0','0.0').replace('.',','):'–';
  return Object.freeze({...schaal(temperatureScale,'°C',true),getal,
    neerslagsom:schaal([[0,'#D6EEE9'],[0.2,'#ABE7E9'],[0.5,'#79D6EA'],[1,'#43BAE2'],
      [2,'#229BD7'],[3,'#187AC1'],[5,'#1252A7'],[7,'#363B9D'],[10,'#642CA4'],
      [15,'#9935A2'],[20,'#C53683'],[30,'#E14252'],[40,'#FF7630'],[60,'#FFCB40']],'mm'),
    sneeuwkans:schaal([[0,'#DCEBF9'],[1,'#ABDDF9'],[2,'#76CCF4'],[5,'#39AFE8'],[10,'#138CD9'],
      [20,'#1069BE'],[30,'#2946A2'],[40,'#4936A6'],[50,'#682CA9'],[60,'#8423A4'],
      [70,'#A11D98'],[80,'#BD187D'],[90,'#C31056'],[100,'#870C45']],'%'),
    water:'#E7EDF1',buren:'#F5F6F7',leeg:'#C4CFD6',kust:'#748696',provincie:'#FFFFFF',inkt:'#15344C'
  });
})();
