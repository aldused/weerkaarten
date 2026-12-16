/* ECMWF freezing-level grid: real grid points and marching-squares isolines. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.WSFreezingGrid=factory();
})(typeof window==='undefined'?null:window,()=>{
 'use strict';
 const base='https://data.weerlab.nl/ecmwf-overview/ecmwf/';
 const pending=new Map(), format=new Intl.NumberFormat('nl-NL',{useGrouping:'always'});
 const horizon=3600000;
 const CITIES=[
   ['Genève',46.204,6.143],['Bern',46.948,7.447],['Zürich',47.377,8.541],['Lugano',46.006,8.955],
   ['Grenoble',45.189,5.725],['Briançon',44.899,6.642],['Nice',43.710,7.262],['Turijn',45.070,7.687],
   ['Milaan',45.464,9.190],['Bolzano',46.498,11.355],['Trento',46.067,11.121],['Innsbruck',47.269,11.404],
   ['Salzburg',47.810,13.055],['Graz',47.070,15.440],['Klagenfurt',46.624,14.306],['Ljubljana',46.057,14.506],
   ['Venetië',45.440,12.316],['Luik',50.633,5.568],['Spa',50.491,5.864],['Malmedy',50.425,6.027],
   ['Aken',50.775,6.084],['Winterberg',51.195,8.529],['Brilon',51.395,8.571],['Schmallenberg',51.154,8.286]
 ];
 const palette=['#d5eff6','#a6dfea','#64bfcf','#167e9e','#305387','#412f67'];
 function held(id,fn){
   if(!pending.has(id)){
     const promise=fn().catch(e=>{pending.delete(id);throw e;});
     pending.set(id,promise);
     while(pending.size>9)pending.delete(pending.keys().next().value);
   }
   return pending.get(id);
 }
 const path=run=>new Date(Date.parse(run)).toISOString().slice(0,13).replace(/[-T]/g,'');
 function selectFrame(m,key,run,stamp){
   const g=m?.grid,e=m?.enc?.frz,h=(stamp-Date.parse(run))/horizon,s=m?.steps?.[h];
   if(m?.run!==key||Date.parse(m?.run_time)!==Date.parse(run)||!Number.isInteger(h)||h<0||h>96||Date.parse(s?.valid)!==stamp||
      !Number.isInteger(s?.layers?.frz)||s.layers.frz<100||s.layers.frz>2500000||
      g?.type!=='latlon'||!Number.isInteger(g.nx)||g.nx<2||g.nx>3000||!Number.isInteger(g.ny)||g.ny<2||g.ny>1600||
      ![g.lon0,g.lat0,g.dlon,g.dlat].every(Number.isFinite)||g.dlon<=0||g.dlat>=0||
      e?.kind!=='linear'||e.unit!=='m'||e.scale!==25||e.offset!==0)throw Error('Geen gelijk geldig rooster');
   return {g,h,subdir:String(h).padStart(3,'0')};
 }
 async function fetchField(run,stamp){
   const key=path(run);
   const m=await held('manifest-'+key,async()=>{
     const r=await fetch(base+key+'/manifest.json',{cache:'no-cache',credentials:'omit'});
     if(!r.ok)throw Error('Geen ECMWF-manifest');
     return r.json();
   });
   const {g,subdir}=selectFrame(m,key,run,stamp);
   return held(key+'/'+subdir,async()=>{
     const r=await fetch(base+key+'/'+subdir+'/frz.png',{credentials:'omit'});
     if(!r.ok||!/^image\/png/i.test(r.headers.get('content-type')||''))throw Error('Geen ECMWF-raster');
     const bitmap=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none'});
     try{
       if(bitmap.width!==g.nx||bitmap.height!==g.ny)throw Error('Verkeerde rastervorm');
       const canvas=document.createElement('canvas');canvas.width=g.nx;canvas.height=g.ny;
       const cx=canvas.getContext('2d',{willReadFrequently:true});cx.drawImage(bitmap,0,0);
       const raw=cx.getImageData(0,0,g.nx,g.ny).data, q=new Uint8Array(g.nx*g.ny);
       for(let i=0;i<q.length;i++)q[i]=raw[i*4];
       return {g,q};
     }finally{bitmap.close();}
   });
 }
 function cellLines(y,x,a,b,c,d,level){
   if(![a,b,c,d].every(v=>Number.isFinite(v)&&v>0))return [];
   const v=[a,b,c,d], p=[[y,x],[y,x+1],[y+1,x+1],[y+1,x]], hits=[];
   for(let i=0;i<4;i++){
     const j=(i+1)%4;
     if((v[i]>=level)===(v[j]>=level))continue;
     const f=(level-v[i])/(v[j]-v[i]);
     hits.push([p[i][0]+(p[j][0]-p[i][0])*f,p[i][1]+(p[j][1]-p[i][1])*f]);
   }
   if(hits.length===4)return ((a+b+c+d)/4>=level)===(a>=level)?[[hits[0],hits[1]],[hits[2],hits[3]]]:[[hits[0],hits[3]],[hits[1],hits[2]]];
   return hits.length===2?[hits]:[];
 }
 function stitch(edges){
   const links=new Map(), values=new Map(), key=p=>p.map(x=>Math.round(x*1e7)).join(':');
   edges=edges.flatMap(([p,q])=>{
     const a=key(p),b=key(q);if(a===b)return [];
     values.set(a,p);values.set(b,q);
     return [[a,b]];
   });
   edges.forEach(([a,b],i)=>{
     for(const k of [a,b]){if(!links.has(k))links.set(k,[]);links.get(k).push(i);}
   });
   const used=new Set(), pieces=[];
   const walk=(start,i)=>{
     let at=start, line=[values.get(at)];
     while(i!==undefined&&!used.has(i)){
       used.add(i);const [a,b]=edges[i];at=at===a?b:a;line.push(values.get(at));
       i=links.get(at).find(j=>!used.has(j));
     }
     if(line.length>1)pieces.push(line);
   };
   for(const [k,linksAt] of links)if(linksAt.length!==2)for(const i of linksAt)walk(k,i);
   edges.forEach(([a],i)=>walk(a,i));
   return pieces;
 }
 function roundCorners(path){
   if(path.length<4)return path;
   const blend=(a,b)=>a.map((v,i)=>.82*v+.18*b[i]), result=[path[0]];
   for(let i=1;i<path.length-1;i++){result.push(blend(path[i],path[i-1]),blend(path[i],path[i+1]));}
   return [...result,path.at(-1)];
 }
 function boundsOf(g,b){
   const west=Math.max(b.getWest(),1),east=Math.min(b.getEast(),22),north=Math.min(b.getNorth(),53.3),south=Math.max(b.getSouth(),41);
   const x0=Math.max(0,Math.floor((west-g.lon0)/g.dlon)),x1=Math.min(g.nx-1,Math.ceil((east-g.lon0)/g.dlon));
   const y0=Math.max(0,Math.floor((north-g.lat0)/g.dlat)),y1=Math.min(g.ny-1,Math.ceil((south-g.lat0)/g.dlat));
   return {x0,x1,y0,y1};
 }
 function draw(L,map,layer,field){
   layer.clearLayers();
   const {g,q}=field,{x0,x1,y0,y1}=boundsOf(g,map.getBounds().pad(.02));
   const loc=([y,x])=>[g.lat0+y*g.dlat,g.lon0+x*g.dlon];
   const num=(y,x)=>25*q[y*g.nx+x];
   let min=Infinity,max=0;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const q=num(y,x);if(q>0){min=Math.min(min,q);max=Math.max(max,q);}}
   if(!Number.isFinite(min))return null;
   const interval=max-min>900?250:100, occupied=[];
   const sz=map.getSize();
   function reserve(p,wx,hy){
     const x=p.x,y=p.y;
     if(x<wx+10||y<hy+10||x>sz.x-wx-9||y>sz.y-hy-9||
        occupied.some(z=>Math.abs(x-z.x)<wx+z.wx&&Math.abs(y-z.y)<hy+z.hy))return false;
     occupied.push({x,y,wx,hy});return true;
   }
   for(const [name,lat,lon] of CITIES){
     const ll=[lat,lon],p=map.latLngToContainerPoint(ll),size=name.length*6+14;
     if(!reserve({x:p.x+size/2,y:p.y-2},size/2+3,10))continue;
     L.marker(ll,{keyboard:false,interactive:false,icon:L.divIcon({className:'ws-height-city',html:name,iconSize:[size,16],iconAnchor:[-3,9]})}).addTo(layer);
   }
   let drawn=0;
   for(let level=Math.ceil(min/interval)*interval;level<=max;level+=interval){
     const segments=[];
     for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)
       segments.push(...cellLines(y,x,num(y,x),num(y,x+1),num(y+1,x+1),num(y+1,x),level));
     const lines=stitch(segments).filter(p=>p.length>2).map(p=>roundCorners(p).map(loc));
     if(!lines.length)continue;
     drawn++;
     L.polyline(lines,{color:'#fff',weight:3.3,opacity:.83,interactive:false,smoothFactor:.35,lineJoin:'round'}).addTo(layer);
     L.polyline(lines,{color:'#27496c',weight:1.55,opacity:.92,interactive:false,smoothFactor:.35,lineJoin:'round'}).addTo(layer);
     for(const line of lines.sort((a,b)=>b.length-a.length).slice(0,sz.x<500?2:4)){
       if(line.length<5)continue;
       for(const frac of [.5,.27,.68,.13,.86]){
         const xy=line[Math.floor(frac*(line.length-1))],p=map.latLngToContainerPoint(xy);
         if(!reserve(p,31,10))continue;
         L.marker(xy,{keyboard:false,interactive:false,icon:L.divIcon({className:'ws-height-iso',html:format.format(level)+' m',iconSize:[62,19],iconAnchor:[31,10]})}).addTo(layer);
         break;
       }
     }
   }
   let points=0,labels=0;
   const mid=loc([Math.floor((y0+y1)/2),Math.floor((x0+x1)/2)]), center=map.latLngToContainerPoint(mid);
   const p2=map.latLngToContainerPoint([mid[0],mid[1]+g.dlon]);
   const p3=map.latLngToContainerPoint([mid[0]+g.dlat,mid[1]]);
   const stride=Math.max(1,Math.ceil(13/Math.max(1,Math.min(Math.abs(p2.x-center.x),Math.abs(p3.y-center.y)))));
   const startX=Math.ceil(x0/stride)*stride,startY=Math.ceil(y0/stride)*stride;
   const lx=stride*Math.max(1,Math.ceil((sz.x<500?43:53)/(stride*Math.max(1,Math.abs(p2.x-center.x)))));
   const ly=stride*Math.max(1,Math.ceil((sz.x<500?23:33)/(stride*Math.max(1,Math.abs(p3.y-center.y)))));
   for(let y=startY;y<=y1;y+=stride)for(let x=startX;x<=x1;x+=stride){
     const n=num(y,x);if(!n)continue;
     const ll=loc([y,x]),p=map.latLngToContainerPoint(ll);
     if(p.x<5||p.y<5||p.x>sz.x-5||p.y>sz.y-5)continue;
     points++;
     const b=Math.min(5,Math.max(0,Math.floor((n-500)/500)));
     L.circleMarker(ll,{radius:2.35,color:'#f9fbfc',weight:1,fillColor:palette[b],fillOpacity:1,interactive:false}).addTo(layer);
     const label=[p.x+20,p.y-4];
     if(x%lx||y%ly||!reserve({x:label[0],y:label[1]},21,7))continue;
     labels++;
     L.marker(ll,{keyboard:false,interactive:false,icon:L.divIcon({className:'ws-height-grid-point',html:format.format(Math.round(n/50)*50),iconSize:[48,16],iconAnchor:[1,11]})}).addTo(layer);
   }
   return {interval,drawn,points};
 }
 function basemap(L,map){
   map.getContainer().style.background='#d7e8ef';
   map.createPane('winter-basemap').style.zIndex=210;
   const styles=[
     ['land',{stroke:false,fill:true,fillColor:'#f6f5eb',fillOpacity:1}],
     ['meren',{stroke:true,color:'#adc9d9',weight:.65,fill:true,fillColor:'#c6e0eb',fillOpacity:1}],
     ['grenzen',{stroke:true,color:'#5b7079',weight:1.15,opacity:.9,fill:false}]
   ];
   return Promise.all(styles.map(([type])=>held('basemap-'+type,async()=>{
     const r=await fetch('basemap/europa_'+type+'.json');if(!r.ok)throw Error('Geodata unavailable');return r.json();
   }))).then(data=>{
     for(let i=0;i<data.length;i++)L.geoJSON(data[i],{pane:'winter-basemap',interactive:false,style:styles[i][1]}).addTo(map);
     map.attributionControl.addAttribution('Natural Earth 1:10m');
   });
 }
 return {selectFrame,cellLines,stitch,fetchField,draw,basemap};
});
