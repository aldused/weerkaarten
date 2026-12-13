/* Weerlab App: real model and MOS sources, shared by its three views. */
(() => {
  'use strict';
  const base='https://data.weerlab.nl/', H=3600000, KN=1.852;
  const cached=new Map();
  function task(key,ttl,load){
    const old=cached.get(key); if(old && Date.now()-old.at<ttl)return old.p;
    const p=Promise.resolve().then(load).catch(e=>{if(cached.get(key)?.p===p)cached.delete(key);throw e;});
    cached.set(key,{at:Date.now(),p});if(cached.size>170)cached.delete(cached.keys().next().value);return p;
  }
  async function response(url,force=false){const r=await fetch(url,{signal:AbortSignal.timeout(20000),cache:force?'reload':'default'});if(!r.ok)throw Error('Bron tijdelijk niet beschikbaar ('+r.status+').');return r;}
  function json(path,force=false){if(force)cached.delete(path);return task(path,240000,async()=> (await response(base+path,force)).json());}
  const keys=['temp','dew','kn','gust','dir','cloud','p','rain','sun','prob','ww'];
  const date=t=>new Date(t);
  const hour=(t,iv,fields)=>({date:date(t),start:date(t-iv),interval:iv,...Object.fromEntries(keys.map(k=>[k,null])),symbol:null,...fields});
  function windDir(u,v){return u==null||v==null||(u===0&&v===0)?null:(Math.atan2(-u,-v)*180/Math.PI+360)%360;}
  function daysFrom(hours,c,mos=null){
    const map=new Map(), samples=new Map();
    for(const h of hours){
      const k=WP.ymd(h.start,c.tz), t=WP.ymd(mos?h.start:h.date,c.tz);
      if(!map.has(k))map.set(k,[]);map.get(k).push(h);
      if(!samples.has(t))samples.set(t,[]);if(h.temp!=null)samples.get(t).push(h.temp);
    }
    const all=new Set([...map.keys(),...(mos?.max.keys()||[]),...(mos?.min.keys()||[])]);
    return [...all].sort().map(k=>{
      const hs=map.get(k)||[],ts=samples.get(k)||[],d=new Date(k+'T00:00:00Z');
      const day0=WP.todayStart(c.tz,new Date(k+'T12:00:00Z')), day1=WP.addDays(day0,1,c.tz),
        full=hs.length>0&&+hs[0].start===+day0&&+hs.at(-1).date===+day1&&hs.every((h,i)=>!i||+hs[i-1].date===+h.start);
      const wx=hs.find(h=>h.rain>=.1)||hs.find(h=>WP.hh(h.date,c.tz)==='12'), ws=hs.filter(h=>h.kn!=null), gusts=hs.map(h=>h.gust).filter(Number.isFinite);
      const uv=ws.filter(h=>h.dir!=null).reduce(([x,y],h)=>[x+h.kn*Math.sin(h.dir*Math.PI/180),y+h.kn*Math.cos(h.dir*Math.PI/180)],[0,0]);
      const hoursSun=full&&hs.every(h=>h.sun!=null)?hs.reduce((a,h)=>a+h.sun,0)/60:null;
      const wind=mos?.periods.filter(w=>+w.start<+day1&&+w.end>+day0)||[];
      const shared={date:d,tx:mos?mos.max.get(k)??null:full&&ts.length?Math.max(...ts):null,tn:mos?mos.min.get(k)??null:full&&ts.length?Math.min(...ts):null,ww:wx?.ww??null,cloud:wx?.cloud??null,symbol:wx?.symbol??null,kn:ws.length?ws.reduce((a,h)=>a+h.kn,0)/ws.length:null,dir:(uv[0]||uv[1])?(Math.atan2(...uv)*180/Math.PI+360)%360:null,gust:gusts.length?Math.max(...gusts):null,sun:hoursSun,rain:full&&hs.every(h=>h.rain!=null)?hs.reduce((a,h)=>a+h.rain,0):null};
      return wind.length?{...shared,mosWind:wind}:shared;
    });
  }
  const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
  const dv=s=>new DataView(bytes(s).buffer);
  function t2(v,i){if(i<0||i*2+2>v.byteLength)return null;const n=v.getInt16(i*2,true);return n===-32768?null:n/10;}
  function mosCell(g,c){
    if(!['Nederland','Netherlands'].includes(c.country)||!(g.dlat>0&&g.dlon>0))return -1;
    const x=Math.floor((c.lon-g.lon0)/g.dlon),y=Math.floor((c.lat-g.lat0)/g.dlat);
    let at=-1,score=Infinity;
    g.iy.forEach((v,i)=>{const a=v-y,b=g.ix[i]-x;if(Math.abs(a)>1||Math.abs(b)>1)return;const s=25*(a*a+b*b)+5*(a+1)+b+1;if(s<score){score=s;at=i;}});
    return at;
  }
  const sameGrid=(a,b)=>a&&b&&['lat0','lon0','dlat','dlon','nx','ny'].every(k=>a[k]===b[k])&&a.iy.length===b.iy.length&&a.iy.every((v,i)=>v===b.iy[i]&&a.ix[i]===b.ix[i]);
  async function mos(c,force){
    const j=await json('wgt_tx_latest.json',force), i=mosCell(j.rooster,c), n=j.rooster.iy.length;
    if(i<0)throw Error('Speciale MOS/MIX heeft geen Nederlandse roostercel voor deze plaats.');
    const data=dv(j.velden.t2);if(data.byteLength!==j.tijden.length*n*2)throw Error('MOS-uurgegevens onvolledig.');
    const [tn,w]=await Promise.all(['wgt_nachten.json','wgt_wind.json'].map(path=>json(path,force).catch(()=>null)));
    const from=+WP.todayStart(c.tz);
    const hours=j.tijden.flatMap((t,k)=>{const ms=Date.parse(t),temp=t2(data,k*n+i);return ms<from||temp==null?[]:[hour(ms+H,H,{temp})];});
    if(!hours.length)throw Error('Geen actuele MOS-uurtemperaturen.');
    const max=new Map((j.dagen||[]).map(d=>[d.label,t2(dv(d.txmax),i)]));
    const min=new Map(sameGrid(j.rooster,tn?.rooster)?tn.nachten.filter(d=>d.tn).map(d=>[WP.ymd(date(d.eind),c.tz),t2(dv(d.tn),i)]):[]);
    const distance=s=>111.2*Math.hypot(s.lat-c.lat,(s.lon-c.lon)*Math.cos(c.lat*Math.PI/180));
    const near=Object.entries(w?.stations||{}).filter(([,s])=>distance(s)<=30).sort((a,b)=>distance(a[1])-distance(b[1]))[0];
    const periods=near?(w.perioden||[]).flatMap(p=>p.waarden[near[0]]?[{start:date(p.start),end:date(p.einde),label:p.dagdeel,...p.waarden[near[0]]}]:[]):[];
    return {days:daysFrom(hours,c,{min,max,periods}),hours,obs:null,sourceIssued:j.gemaakt_utc,periods,station:near?.[1].naam,fetched:Date.now()};
  }
  async function packed(key,c,force){
    const root='modelkaarten-benelux/'+key+'/', d=await json(root+'runs.json',force);
    const g=d.grid,n=g.w*g.h,col=Math.round((c.lon-g.lon0)/g.dx),row=Math.round((c.lat-g.lat0)/g.dy);
    if(col<0||col>=g.w||row<0||row>=g.h)throw Error('Deze plaats ligt buiten het modelgebied.');
    const i=row*g.w+col,r=d.runs[0],now=Date.now();
    const steps=r.steps.filter(s=>+date(s.valid)>=+WP.todayStart(c.tz)&&+date(s.valid)<=now+65*H&&s.bin);
    const hours=[];let failed=0;
    for(let o=0;o<steps.length;o+=6){
      const b=await Promise.allSettled(steps.slice(o,o+6).map(async s=>{
        if(!/^[a-z0-9-]+\.bin$/.test(s.bin))throw Error('Ongeldige run.');
        const bytes=await task(s.bin,45*60e3,async()=>{
          const res=await response(base+root+'assets/'+s.bin);
          return new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        });
        if(bytes.length!==n*s.keys.length)throw Error('Onvolledig modelbestand.');
        const v=k=>{
          const j=s.keys.indexOf(k);if(j<0)return null;
          const x=bytes[j*n+i],e=r.enc[['u','v'].includes(k)?'wuv':k];
          if(k==='sun')return x===255?null:x*2;
          if(!e)return x===255?null:x;
          if((e.lo&&x===0)||(r.regional&&e.kind==='log2'&&x===255))return null;
          return e.kind==='linear'?e.offset+x*e.scale:e.base*(2**(x/e.k)-1);
        };
        const t=v('t2m');if(t==null)return null;
        const rain=v('rain'), cloud=v('tcc'), oct=cloud==null?null:Math.round(cloud/12.5), w=v('ws');
        const iv=H;
        return hour(+date(s.valid),iv,{temp:t,dew:v('td2m'),kn:w==null?null:w*3.6/KN,dir:windDir(v('u'),v('v')),
          gust:(v('gustNative')??null)==null?null:v('gustNative')/KN,p:v('msl'),rain,cloud:oct,
          ww:rain>=.1?(v('ptype')===3?71:61):null,sun:v('sun')});
      }));
      for(const p of b)if(p.status==='fulfilled'){if(p.value)hours.push(p.value);}else failed++;
    }
    if(!hours.some(h=>+h.date>=now-H))throw Error('Geen actuele uurwaarden op dit punt.');
    return {days:daysFrom(hours,c),hours,obs:null,modelRun:r.time,partial:failed>0,fetched:Date.now()};
  }
  WP.loadMOSDetail=async(c,force=false)=>{
    if(!['Nederland','Netherlands'].includes(c.country))return {values:new Map(),stamps:[]};
    const [ground,vis]=await Promise.all(['wgt_latest.json','wgt_zicht.json'].map(path=>json(path,force).catch(()=>null)));
    const values=new Map(), stamps=[];
    const row=(t)=>{const k=Date.parse(t);if(!values.has(k))values.set(k,{});return values.get(k);};
    const pct=v=>Number.isFinite(v)&&v>=0&&v<=100?v:null;
    if(ground){
      const g=ground.rooster,i=mosCell(g,c),n=g.iy.length,l=ground.tijden.length;
      const t=dv(ground.velden.t10),p=bytes(ground.velden.p0);
      if(i>=0&&t.byteLength===l*n*2&&p.length===l*n){
        for(let k=0;k<l;k++){const a=row(ground.tijden[k]);a.t10=t2(t,k*n+i);a.frost=pct(p[k*n+i]);}
        stamps.push(['Grondtemperatuur en vorst',ground.gemaakt_utc]);
      }
    }
    if(vis){
      const g=vis.rooster,i=mosCell(g,c),n=g.iy.length,l=vis.tijden.length;
      const v=bytes(vis.klasse),p=bytes(vis.kans['1000']);
      if(i>=0&&v.length===l*n&&p.length===l*n){
        for(let k=0;k<l;k++){const a=row(vis.tijden[k]);a.visibility=vis.klassen[v[k*n+i]]??null;a.fog=pct(p[k*n+i]);}
        stamps.push(['Zicht en mist',vis.gemaakt_utc]);
      }
    }
    return {values,stamps};
  };
  const old=WP.loadModel;
  WP.SOURCES=[['weatherpro','WeatherPro'],['harmonie','HARMONIE 43 (KNMI)'],['harmonie46','HARMONIE 46 (KNMI, testdata)'],['ecmwf','ECMWF IFS'],['specialeMOS','Speciale MOS/MIX (Weerlab)'],['iconRUC','ICON-RUC (DWD)']];
  Object.assign(WP.SHORT,{specialeMOS:'Speciale MOS/MIX',harmonie46:'HARMONIE 46',iconRUC:'ICON-RUC'});delete WP.SHORT.icond2;
  WP.loadModel=async(c,s,wp,force=false)=>{
    if(s==='specialeMOS')return mos(c,force);
    if(s==='harmonie46'||s==='iconRUC')return packed(s==='iconRUC'?'icond2ruc':s,c,force);
    return old(c,s,wp);
  };
  if(WP.prefs.source==='icond2'){WP.prefs.source='specialeMOS';WP.savePrefs();}
})();
