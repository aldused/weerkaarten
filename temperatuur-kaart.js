// Weerlab · eerst het meteorologische veld, daarna de RGB-kleur per meetwaarde.
window.WeerlabTemperatuurKaart=(()=>{
  'use strict';
  const T=WeerlabTemperatuur,geo=WeerlabNL,fin=Number.isFinite;
  const X=lon=>(lon-3.3)*800/4.1,Y=lat=>(53.8-lat)*1100/3.35;
  let volgnummer=0;
  function voeg(parent,tag,attrs={},text){
    const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
    if(text!=null)e.textContent=text;
    parent.append(e);return e;
  }
  // Alleen voor de ruimtelijke weergave van afgeronde roosterdata.
  // Kubische B-spline met positieve gewichten voorkomt trapjes en overshoot.
  function kubisch(a,b,c,d,t){
    if(!fin(b)||!fin(c))return t<.5?b:c;
    if(!fin(a))a=b;
    if(!fin(d))d=c;
    if(a===b&&b===c&&c===d)return b;
    const u=1-t;
    const v=b+((a-b)*u*u*u+(c-b)*(1+3*t+3*t*t-3*t*t*t)+(d-b)*t*t*t)/6;
    return Math.max(Math.min(a,b,c,d),Math.min(Math.max(a,b,c,d),v));
  }
  function model(r,lees,min=-90,max=65){
    const W=r.nx+6,H=r.ny+6,veld=new Float64Array(W*H).fill(NaN),land=new Uint8Array(W*H);
    for(let i=0;i<r.iy.length;i++){
      const k=(r.ny+2-r.iy[i])*W+r.ix[i]+3,v=lees(i);
      land[k]=1;
      if(fin(v)&&v>=min&&v<=max)veld[k]=v;
    }
    // Alleen buiten het landrooster doorrekenen tot de kust. Ontbrekende landcellen blijven leeg.
    for(let i=0;i<4;i++){
      const oud=veld.slice();
      for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
        const k=y*W+x;
        if(land[k]||fin(oud[k]))continue;
        let s=0,w=0;
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const v=oud[k+dx+dy*W],f=dx&&dy?1:2;
          if(fin(v)){s+=v*f;w+=f}
        }
        if(w)veld[k]=s/w;
      }
    }
    const stap=5,w=stap*(W-3)+1,h=stap*(H-3)+1;
    const tussen=new Float64Array(w*H),data=new Float64Array(w*h);
    for(let y=0;y<H;y++)for(let x=0;x<w;x++){
      const k=y*W+1+Math.floor(x/stap);
      tussen[y*w+x]=kubisch(veld[k-1],veld[k],veld[k+1],veld[k+2],x%stap/stap);
    }
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const k=(Math.floor(y/stap)+1)*w+x;
      data[y*w+x]=kubisch(tussen[k-w],tussen[k],tussen[k+w],tussen[k+2*w],y%stap/stap);
    }
    return {data,w,h,x0:X(r.lon0-2*r.dlon),y0:Y(r.lat0+(r.ny+1)*r.dlat),dx:r.dlon*800/4.1/stap,dy:r.dlat*1100/3.35/stap};
  }
  // Gewogen afstandsinterpolatie met positieve gewichten. Exact op de stations.
  function stations(punten){
    const geldig=punten.filter(p=>fin(p.x)&&fin(p.y)&&fin(p.v)&&p.v>=-90&&p.v<=65);
    if(geldig.length<3)return null;
    const w=161,h=221,data=new Float64Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      let som=0,gewicht=0,laag=Infinity,hoog=-Infinity;
      for(const p of geldig){
        const d=(p.x-5*x)**2+(p.y-5*y)**2;
        if(d<=12.5){som=p.v;gewicht=1;laag=hoog=p.v;break}
        const f=1/(d*Math.sqrt(d));
        som+=p.v*f;gewicht+=f;laag=Math.min(laag,p.v);hoog=Math.max(hoog,p.v);
      }
      data[y*w+x]=Math.min(hoog,Math.max(laag,som/gewicht));
    }
    return {data,w,h,x0:0,y0:0,dx:5,dy:5};
  }
  // De pixelmiddens liggen op de punten van het al geïnterpoleerde veld.
  // Alleen het kleurvlak is een bitmap. Masker, lijnen, labels en legenda blijven vectoren.
  function kleurvlak({data,w,h},schaal=T){
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d'),beeld=ctx.createImageData(w,h);
    for(let i=0;i<data.length;i++){
      if(schaal.rgb(data[i],beeld.data,4*i))beeld.data[4*i+3]=255;
    }
    ctx.putImageData(beeld,0,0);
    return canvas;
  }
  // Optionele isothermen staan los van de doorlopende kleurschaal.
  // Verbind alleen geldige buurpunten, ook aan de rand van het rooster.
  function contouren({data,w,h,x0,y0,dx,dy}){
    let laag=Infinity,hoog=-Infinity;
    for(let i=0;i<data.length;i++)if(fin(data[i])){
      laag=Math.min(laag,data[i]);hoog=Math.max(hoog,data[i]);
    }
    const result=[];
    for(let grens=Math.floor(laag)+1;grens<=hoog;grens++){
      const buren=new Map();
      function verbind(a,b){
        for(const [u,v] of [[a,b],[b,a]]){
          const lijst=buren.get(u);
          if(lijst)lijst.push(v);else buren.set(u,[v]);
        }
      }
      for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){
        const i=y*w+x,a=data[i],b=data[i+1],c=data[i+w+1],d=data[i+w];
        if(!fin(a)||!fin(b)||!fin(c)||!fin(d))continue;
        const code=(a>=grens?1:0)|(b>=grens?2:0)|(c>=grens?4:0)|(d>=grens?8:0);
        if(code===0||code===15)continue;
        const top=2*i,right=top+3,bottom=top+2*w,left=top+1;
        switch(code){
          case 1:case 14:verbind(left,top);break;
          case 2:case 13:verbind(top,right);break;
          case 3:case 12:verbind(left,right);break;
          case 4:case 11:verbind(right,bottom);break;
          case 6:case 9:verbind(top,bottom);break;
          case 7:case 8:verbind(left,bottom);break;
          default:
            if((a-grens)*(c-grens)>(b-grens)*(d-grens)){verbind(top,right);verbind(left,bottom)}
            else{verbind(left,top);verbind(right,bottom)}
        }
      }
      let pad='';
      // Begin met open lijnen. Wat daarna overblijft zijn gesloten ringen.
      const einden=[...buren.keys()].filter(k=>buren.get(k).length===1);
      for(const start of [...einden,...buren.keys()]){
        if(!buren.has(start))continue;
        let key=start,vorig=-1;
        let opdracht='M';
        do{
          const i=key>>1,vert=key&1,a=data[i],b=data[i+(vert?w:1)];
          const t=(grens-a)/(b-a);
          const x=x0+(i%w+(vert?0:t))*dx,y=y0+(Math.floor(i/w)+(vert?t:0))*dy;
          pad+=opdracht+x.toFixed(2)+','+y.toFixed(2);
          opdracht=' ';
          const paar=buren.get(key);
          buren.delete(key);
          const volgende=paar[0]===vorig?paar[1]:paar[0];vorig=key;key=volgende;
        }while(key!==undefined&&key!==start);
        if(key===start)pad+='Z';
      }
      if(pad)result.push({niveau:grens,pad});
    }
    return result;
  }
  function legenda(svg,boven=0,schaal=T){
    const id='schaal-temperatuur-'+(++volgnummer),hoogte=560;
    const g=voeg(svg,'g',{class:'wl-temperatuurschaal',transform:'translate(18 '+(boven+15)+')',
      'font-family':'Arial, Helvetica, sans-serif','font-size':25,'font-weight':600,fill:T.inkt});
    const verloop=voeg(voeg(g,'defs'),'linearGradient',{id,x1:0,x2:0,y1:1,y2:0,'color-interpolation':'sRGB'});
    voeg(g,'text',{y:21,'font-size':27,'font-weight':700},schaal.eenheid);
    voeg(g,'rect',{y:42,width:22,height:hoogte,rx:4,fill:'url(#'+id+')',stroke:T.inkt,'stroke-opacity':.25});
    for(const {waarde,hex,fractie} of schaal.stops){
      voeg(verloop,'stop',{offset:fractie,'stop-color':hex,'data-graad':waarde});
      const y=42+(1-fractie)*hoogte;
      if(waarde!==schaal.min&&waarde!==schaal.max){
        voeg(g,'path',{d:'M22 '+y+'h'+(waarde===0?-14:-7),stroke:'#fff','stroke-width':waarde===0?3:2});
      }
      voeg(g,'text',{x:32,y:y+8.5,'font-weight':waarde===0?800:500},String(waarde).replace('-','−').replace('.',','));
    }
  }
  const transformatie='translate(43 20) scale(.94)';
  // Vrije ruimte voor de legenda, in dezelfde coördinaten als de stations.
  const raaktLegenda=(links,boven)=>links<68&&boven<710;
  function teken(svg,raster,{isothermen=false,schaal=T}={}){
    const id='land-temperatuur-'+(++volgnummer);
    const groep=voeg(svg,'g',{class:'temperatuurlaag'});
    voeg(groep,'rect',{width:800,height:1100,fill:T.water});
    const kaart=voeg(groep,'g',{transform:transformatie,'stroke-linejoin':'round'});
    const defs=voeg(kaart,'defs');
    voeg(defs,'path',{id,d:geo.land,'fill-rule':'evenodd','clip-rule':'evenodd'});
    const clip=voeg(defs,'clipPath',{id:id+'-clip'});
    voeg(clip,'use',{href:'#'+id,'clip-rule':'evenodd'});
    voeg(kaart,'path',{d:geo.foreign,fill:T.buren,'fill-rule':'evenodd'});
    voeg(kaart,'use',{href:'#'+id,fill:T.leeg});
    const land=voeg(kaart,'g',{'clip-path':'url(#'+id+'-clip)'});
    if(raster){
      const {x0,y0,dx,dy,w,h}=raster;
      voeg(land,'image',{class:'temperatuurveld',x:x0-dx/2,y:y0-dy/2,width:w*dx,height:h*dy,
        preserveAspectRatio:'none',href:kleurvlak(raster,schaal).toDataURL()});
      if(isothermen)for(const {niveau,pad} of contouren(raster)){
        voeg(land,'path',{d:pad,fill:'none',stroke:'#183547','stroke-opacity':.45,
          'stroke-width':niveau%5===0?1.8:1.2,'data-isotherm':niveau});
      }
    }
    voeg(land,'path',{class:'provinciegrenzen',d:geo.states,fill:'none',stroke:T.provincie,'stroke-width':2.5,'stroke-linecap':'round'});
    voeg(kaart,'use',{href:'#'+id,fill:'none',stroke:T.kust,'stroke-width':1.75});
    const kader=svg.viewBox.baseVal;
    legenda(groep,kader.y,schaal);
    voeg(groep,'text',{x:18,y:kader.y+kader.height-25,fill:T.inkt,'font-size':22,'font-family':'Arial, sans-serif','font-weight':700,'letter-spacing':3},'WEERLAB');
    return voeg(svg,'g',{transform:transformatie,class:'temperatuurwaarden'});
  }
  function meetpunten(svg,items,koppel){
    const lijst=items.filter(s=>fin(s.lon)&&fin(s.lat)&&fin(s.val)).map(s=>({...s,x:X(s.lon),y:Y(s.lat),v:s.val}));
    const laag=teken(svg,stations(lijst)),lijnen=voeg(laag,'g'),vakken=[];
    const maat=Math.max(30,Math.min(36,Math.ceil(12300/(svg.clientWidth||420))));
    const meter=document.createElement('canvas').getContext('2d');
    meter.font='700 '+maat+'px Arial';
    for(const punt of lijst){
      const tekst=T.getal(punt.val),w=meter.measureText(tekst).width/2+5,h=maat*.6;
      let x,y;
      zoek:for(let r=0;r<1200;r+=6)for(let k=0;k<16;k++){
        x=punt.x+Math.sin(k*Math.PI/8)*r;y=punt.y-Math.cos(k*Math.PI/8)*r;
        if(x<w||y<h||x+w>800||y+h>1090||raaktLegenda(x-w,y-h))continue;
        if(vakken.some(q=>Math.abs(x-q.x)<w+q.w&&Math.abs(y-q.y)<h*2))continue;
        break zoek;
      }
      vakken.push({x,y,w});
      if(Math.hypot(x-punt.x,y-punt.y)>h)voeg(lijnen,'line',{x1:punt.x,y1:punt.y,x2:x,y2:y,stroke:'#000','stroke-width':1});
      const g=voeg(laag,'g',{'data-station':punt.naam});
      voeg(g,'title',{},punt.naam+' · '+tekst+' °C');
      voeg(g,'text',{x,y:y+maat*.35,'text-anchor':'middle','font-size':maat,'font-family':'Arial,Helvetica,sans-serif','font-weight':700,'stroke-linejoin':'round',stroke:'#fff','stroke-width':maat*.19,'paint-order':'stroke',fill:'#000'},tekst);
      if(koppel)koppel(g,punt);
    }
    return laag;
  }
  return {meetpunten,teken,model,stations,kleurvlak,contouren,legenda,raaktLegenda,transformatie};
})();
