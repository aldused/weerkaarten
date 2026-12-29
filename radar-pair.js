/* Radar pair reader proposal (no credentials or writes). */
(function (root) {
  "use strict";
  async function load(base,getMeta,getBin) {
    let pointer=null, pointerFound=false;
    try { pointer=await getMeta(base+"radar_pointer.json"); pointerFound=true; }
    catch(e) { if(e.status!==404 && e.message!=="HTTP 404") { if(e instanceof SyntaxError) e.radarMetaReceived=true; throw e; } }
    let meta, versioned=false;
    if(pointerFound) {
      if(!pointer||pointer.schema!==1||!["legacy","immutable"].includes(pointer.mode)) { const e=Error("radarverwijzing ongeldig");e.radarMetaReceived=true;throw e; }
      if(pointer.mode==="immutable") {
        if(!pointer.meta||!Object.prototype.hasOwnProperty.call(pointer.meta,"radar_object")) { const e=Error("radarverwijzing ontbreekt");e.radarMetaReceived=true;throw e; }
        meta=pointer.meta;versioned=true;
      }
    }
    if(!versioned) meta=await getMeta(base+"radar_meta.json");
    const n=meta?.frames;
    try {
      if (!Number.isInteger(n)||n<1||n>60||!meta.grid||meta.grid.n_lat!==500||meta.grid.n_lon!==900||
          !Array.isArray(meta.tijden)||meta.tijden.length!==n||
          !Array.isArray(meta.frame_types)||meta.frame_types.length!==n ||
          !Number.isInteger(meta.n_history)||!Number.isInteger(meta.n_forecast)||
          meta.n_history<1||meta.n_history+meta.n_forecast!==n||meta.t_now_index!==meta.n_history-1||
          meta.interval_min!==5) throw Error("radarmetadata ongeldig");
      const ts=meta.tijden.map(Date.parse);
      if (ts.some(t=>!Number.isFinite(t))||ts.some((t,i)=>i>0&&t-ts[i-1]!==300000)||
          meta.frame_types.some((f,i)=>f!==(i<meta.n_history?"history":"forecast"))) throw Error("radartijden ongeldig");
      let key="radar_data.bin", ref=null;
      if (versioned) {
        ref=meta.radar_object;
        const now=new Date(ts[meta.t_now_index]).toISOString(), cycle=now.slice(0,16).replace(/[-:]/g,"").replace("T","T")+"Z";
        if (!ref||ref.schema!==1||ref.key!=="radar-runs/"+cycle+"/radar_data.bin"||
            ref.cycle_utc!==now||ref.byte_length!==16+500*900*n||!/^[a-f0-9]{64}$/.test(ref.sha256)||
            n!==60||meta.n_history!==36||meta.n_forecast!==24) throw Error("radarverwijzing ongeldig");
        key=ref.key;
      }
      const buf=await getBin(base+key);
      if (!(buf instanceof ArrayBuffer)||buf.byteLength!==16+500*900*n) throw Error("radarbestand onvolledig");
      const view=new DataView(buf);
      if (view.getUint16(0,true)!==500||view.getUint16(2,true)!==900||view.getUint16(4,true)!==n||
          view.getUint16(6,true)!==1||new Uint8Array(buf,8,8).some(v=>v!==0)) throw Error("radarheader ongeldig");
      if (ref) {
        const digest=await globalThis.crypto.subtle.digest("SHA-256",buf);
        const sha=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
        if (sha!==ref.sha256) throw Error("radarchecksum wijkt af");
      }
      return [meta,buf];
    } catch (e) { e.radarMetaReceived=true; throw e; }
  }
  function stale(meta, now=Date.now()) {
    const obs=Date.parse(meta?.tijden?.[meta?.t_now_index]);
    return Number.isFinite(obs)&&now-obs>15*60000 ? " · laatste meting ouder dan 15 minuten" : "";
  }
  root.RadarPair={load,stale};
})(globalThis);
