/* Saved view state for read-only weather viewers. Never serialize text inputs,
   account settings, drafts, arbitrary DOM selectors or arbitrary child URLs. */
const WeerlabPageLinks=(()=>{
  'use strict';
  const configurations={
    feestdagen_weer:{explicit:true},
    records_debilt:{selects:['sel-hoofdtab-mobile','sel-param-mobile','sel-periode-mobile','sel-station','record-calculation','sel-dag-maand','sel-dag-dag','sel-dec-maand','sel-dec-dec','sel-jaar','sel-maand','sel-seizoen','mr-maand','mo-jaar','mo-maand','drj-jaar','wd-station-jaar','l5-sel-seizoen','l5-sel-maand','l5-sel-dec-maand','l5-sel-dec-dec']},
    dagrecords_6dagen:{selects:['record-type','record-view']},
    dagrecords_jaar:{selects:['sel-station','drj-jaar','sel-jaar','sel-maand','sel-seizoen','sel-dag-maand','sel-dag-dag']},
    extremen:{selects:['station','metric','year','season','month','decade','day']},
    stationsanalyse:{selects:['sel-station','sel-analyse','sel-richting','sel-seizoen','last-tx-station','last-tx-op']},
    normalen:{selects:['stationSelect','tableMetricSelect'],views:['cards','compare','table']},
    maandoverzicht:{selects:['ss','sj','sm']},
    wintersport:{hash:['start','overzicht','sneeuwhoogtes','verwacht','kaart','gebieden','regios','pluimen','dichtbij','lawines','favorieten'],selects:['ws-four-input','layer','win','hgt','lvl','f-regio','f-type','f-hoogte','q-win','q-regio','q-min','q-hgt','q-alt','pl-resort']},
    weerbewaking_raster:{selects:['selDays','selSrc','selTemp','selWind']}
  };
  const pageName=d=>new URL(d.URL).pathname.split('/').pop().replace(/\.html$/,'');
  const validValue=v=>typeof v==='string'&&v.length<=120&&!/[\x00-\x1f<>]/.test(v);
  function documents(frame){
    const out=[];
    const visit=f=>{
      try{
        const d=f.contentDocument;
        if(!d||d.URL==='about:blank'||new URL(d.URL).origin!==location.origin)return;
        out.push(d);
        for(const child of d.querySelectorAll('iframe'))if(child.getClientRects().length&&child.getBoundingClientRect().width>0&&child.getBoundingClientRect().height>0)visit(child);
      }catch{}
    };
    visit(frame);return out.reverse();
  }
  function capture(frame){
    for(const d of documents(frame)){
      const p=pageName(d),c=configurations[p];if(!c)continue;
      if(c.explicit){const api=d.defaultView.WeerlabPageState;if(!api)continue;const state=api.get();if(state)return {p,state};continue;}
      const selects={};
      for(const id of c.selects||[]){const e=d.getElementById(id);if(e?.tagName==='SELECT'&&validValue(e.value)&&Array.from(e.options).some(o=>o.value===e.value&&!o.disabled))selects[id]=e.value;}
      const hash=d.defaultView.location.hash.slice(1);
      const view=c.views&&Array.from(d.querySelectorAll('button[data-view]')).find(e=>c.views.includes(e.dataset.view)&&(e.getAttribute('aria-pressed')==='true'||e.classList.contains('actief')))?.dataset.view;
      const snapshot={p,selects};
      if(c.hash?.includes(hash))snapshot.hash=hash;
      if(view)snapshot.view=view;
      if(Object.keys(selects).length||snapshot.hash||view)return snapshot;
    }
    return null;
  }
  function decode(raw){
    if(typeof raw!=='string'||raw.length>5000)return null;
    try{const o=JSON.parse(raw);return o&&typeof o.p==='string'&&Object.hasOwn(configurations,o.p)?o:null;}catch{return null;}
  }
  function without(route){
    const [base,q='']=route.split('?'),params=new URLSearchParams(q);params.delete('wlstate');return base+(params.size?'?'+params:'');
  }
  function inject(hash,snapshot){
    if(!snapshot)return hash;
    const [base,q='']=hash.split('?'),params=new URLSearchParams(q);params.set('wlstate',JSON.stringify(snapshot));return base+'?'+params;
  }
  function restore(frame,snapshot){
    if(!snapshot)return true;
    const d=documents(frame).find(doc=>pageName(doc)===snapshot.p);if(!d)return false;
    const c=configurations[snapshot.p];if(!c)return true;
    if(c.explicit)return d.defaultView.WeerlabPageState?.restore(snapshot.state)===true;
    if(c.hash?.includes(snapshot.hash)&&d.defaultView.location.hash!=='#'+snapshot.hash){d.defaultView.location.hash=snapshot.hash;return false;}
    if(c.views?.includes(snapshot.view)){
      const v=Array.from(d.querySelectorAll('button[data-view]')).find(e=>e.dataset.view===snapshot.view);
      if(v&&v.getAttribute('aria-pressed')!=='true'&&!v.classList.contains('actief')){v.click();}
    }
    let complete=true;
    for(const id of c.selects||[]){
      const value=Object.hasOwn(snapshot.selects||{},id)?snapshot.selects[id]:undefined;if(!validValue(value))continue;
      const e=d.getElementById(id);
      if(e?.tagName!=='SELECT'||!Array.from(e.options).some(o=>o.value===value&&!o.disabled)){complete=false;continue;}
      if(e.value!==value){e.value=value;e.dispatchEvent(new d.defaultView.Event('change',{bubbles:true}));}
    }
    return complete;
  }
  const title=snapshot=>{
    if(snapshot?.p==='feestdagen_weer'){const s=snapshot.state;return (s.view==='paired'?'Beide feestdagen samen':s.holiday||'Feestdagen')+(s.stationName?' · '+s.stationName:'');}
    return '';
  };
  return {capture,decode,without,inject,restore,title};
})();
if(typeof window!=='undefined')window.WeerlabPageLinks=WeerlabPageLinks;
if(typeof module!=='undefined')module.exports=WeerlabPageLinks;