'use strict';
// Exercise the actual production render functions, not a surrogate graph. The
// JSX runtime adapter returns the same element tree, then serializes it to SVG
// (matching the editor's export input) for inspection or a headless raster test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const clock = require('../pluim-dag-nacht.js');
const {patchEditorPlumeClock}=require('../scripts/patch_editor_plume_clock.cjs');
const r={Fragment:Symbol('Fragment'),jsx:(type,props,key)=>({type,props,key})};r.jsxs=r.jsx;
const files=[['landelijke-editor-assets/weerbewaking_landelijke_kaart-pc6L27QC.js','eh','th',true],['regio-editor-assets/weerbewaking_regio_kaart-DCFOt_3t.js','th','nh',false]];
const H=3600000, start=Date.UTC(2026,11,24,18), end=start+15*24*H;
const points=Array.from({length:121},(_,i)=>{const a=Math.sin(i/6),p={t:start+i*3*H,rainChance:20+30*(1+a),cloudSunnyPct:10,cloudLightPct:20,cloudMostlyPct:30,cloudOvercastPct:40};for(const [field,base,spread] of [['temp',8+a*4,4],['rain',2+a,1],['wind',24+5*a,10],['gust',42+8*a,15],['humidity',70+7*a,15],['rainCum',i*.5,4],['cloud',70,20]])for(const [key,factor] of [['Min',-1],['P10',-.8],['P25',-.4],['P50',0],['P75',.4],['P90',.8],['Max',1]])p[field+key]=Math.max(field==='temp'?-30:0,base+spread*factor);return p;});
function flatten(v){if(v==null||v===false||v===true)return [];if(Array.isArray(v))return v.flatMap(flatten);if(typeof v==='object')return [v,...flatten(v.props?.children)];return [];}
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function svg(v){if(v==null||typeof v==='boolean')return '';if(Array.isArray(v))return v.map(svg).join('');if(typeof v!=='object')return esc(v);const {type,props={}}=v;if(type===r.Fragment)return svg(props.children);if(typeof type!=='string')throw Error('Non-SVG child '+String(type));const attrs=Object.entries(props).filter(([k,a])=>k!=='children'&&k!=='style'&&a!=null&&typeof a!=='function').map(([k,a])=>`${k==='className'?'class':['viewBox','gradientUnits','gradientTransform','preserveAspectRatio'].includes(k)?k:k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())}="${esc(a)}"`).join(' ');return `<${type}${attrs?' '+attrs:''}>${svg(props.children)}</${type}>`;}
const contexts={r,WeerlabDayNight:clock,console,Math,Date,Intl,Number,Array,Set,Object,JSON,jg:x=>x,kg:x=>x,Ao:()=>'',Zi:()=>'',Og:x=>Math.round(x/8),Hg:x=>Math.round(x/8),Pe:x=>x==null?null:Number(x),Le:x=>x==null?null:Number(x),vl:t=>clock.local(t).key,weerlabPlumePanelKeys:()=>['temperature','precipitation','wind','cloud'],Q:'Arial',R:'Arial',gA:1000,xA:1440,fA:1000,hA:1440};
for(const [file,fn,next,national] of files){
 const source=fs.readFileSync(path.join(root,file),'utf8');assert.equal(patchEditorPlumeClock(source,national),source,'rerun of patch should be byte-identical');const marker=`function ${fn}({el:e,isSel:A,onMouseDown:t,selectionStyle:n})`,a=source.indexOf(marker),b=source.indexOf(`function ${next}(`,a);assert.ok(a>=0&&b>a);
 const context=vm.createContext({...contexts});const render=vm.runInContext('('+source.slice(a,b)+')',context);const element=render({el:{x:500,y:720,id:'clockfixture',station:'De Bilt',run:new Date(start).toISOString(),points,memberCount:51,rainHours:6,coverageHours:360},isSel:false});
 const tree=flatten(element),axes=tree.filter(n=>n.props?.className==='axis-daynight');assert.equal(axes.length,4,`${file}: 4 panel axes`);
 const expected=clock.axisData(start,end,840);for(const axis of axes){const children=flatten(axis),hours=children.filter(n=>n.props?.['data-hour-tick']),bands=children.filter(n=>n.props?.['data-period']),dates=children.filter(n=>n.props?.['data-day-label']);assert.equal(hours.length,expected.ticks.length);assert.equal(bands.length,expected.rows.length);assert.ok(dates.length>=14);const scale=(hours.at(-1).props.x-hours[0].props.x)/(expected.ticks.at(-1).time-expected.ticks[0].time);hours.forEach((v,i)=>{assert.equal(v.props['data-hour-tick'],String(expected.ticks[i].local.hour).padStart(2,'0'));assert.ok(Math.abs(v.props.x-hours[0].props.x-(expected.ticks[i].time-expected.ticks[0].time)*scale)<.01);if(i)assert.ok(v.props.x-hours[i-1].props.x>=v.props.fontSize*1.1,'hour text spacing');});assert.ok(dates.every(n=>n.props.y>hours[0].props.y));assert.ok(bands.every(n=>n.props.y<hours[0].props.y));const width=bands.reduce((a,n)=>a+n.props.width,0);assert.ok(width>800&&width<900);}
 assert.ok(tree.filter(n=>n.type==='path').length>4,'weather paths must still render');const out='<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1440" viewBox="0 0 1000 1440">'+svg(element)+'</svg>';assert.ok(!/NaN|Infinity/.test(out),'non-finite rendering coordinate');if(process.env.PLUIM_CLOCK_RENDER_DIR)fs.writeFileSync(path.join(process.env.PLUIM_CLOCK_RENDER_DIR, national?'national.svg':'regional.svg'),out);console.log(`${national?'landelijke':'regionale'} editor: ${axes.length} grafieken × ${expected.ticks.length} exacte kloklabels, representatieve SVG-export`);
}
