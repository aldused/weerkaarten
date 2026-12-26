#!/usr/bin/env node
/* Weerkaart voor socials · exportcontrole in headless Chrome (CDP, geen playwright nodig).
 *
 *   python3 -m http.server 8787 --directory weerlab &
 *   node weerlab/tests/socialkaart_export.mjs <uitvoermap> [querystring]
 *
 * Schrijft per formaat de PNG's, de GIF en de MP4 zoals de downloadknoppen ze maken, plus rapport.json
 * met de kaartwaarden, blokposities en een pixelvergelijking tussen preview en PNG-export.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const uit = process.argv[2] || 'socialkaart-export';
const query = process.argv[3] || '';
const BASIS = process.env.SOCIALKAART_URL || 'http://localhost:8787/socialkaart.html';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9300 + Math.floor(Math.random() * 400);
mkdirSync(uit, { recursive: true });

const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'socialkaart-')), '--window-size=1500,1100', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const wacht = ms => new Promise(r => setTimeout(r, ms));
async function doel() {
  for (let i = 0; i < 50; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = l.find(x => x.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch (e) { /* nog niet klaar */ }
    await wacht(200);
  }
  throw Error('Chrome start niet');
}
const ws = new WebSocket(await doel());
await new Promise(r => ws.addEventListener('open', r));
let volg = 0; const open = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && open.has(m.id)) { const [ok, fout] = open.get(m.id); open.delete(m.id); m.error ? fout(Error(m.error.message)) : ok(m.result); } });
const cdp = (method, params = {}) => new Promise((ok, fout) => { const id = ++volg; open.set(id, [ok, fout]); ws.send(JSON.stringify({ id, method, params })); });
async function js(expr) {
  const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}

try {
  await cdp('Page.enable');
  // de pagina staat achter een wachtwoordslot; de test zet de tabbladsleutel zelf
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `try{sessionStorage.setItem('socialkaart_ok','1')}catch(e){}` });
  await cdp('Page.navigate', { url: BASIS + (query ? '?' + query : '') });
  for (let i = 0; i < 100; i++) { if (await js(`return !!(window.SocialApp && SocialApp.S.concept && SocialApp.S.geo && window.gifenc)`)) break; await wacht(200); }
  const rapport = await js(`
    const A = SocialApp, K = SocialKern, c = A.S.concept;
    const uit = { datum: c.basis.datum, uitgifte: c.basis.uitgifte, meldingen: c.basis.meldingen, nachtelijk: c.basis.nachtelijk, frames: {}, formaten: {} };
    for (const f of K.FRAMES) { const F = c.basis.frames[f]; uit.frames[f] = { titel: F.titel, ondertitel: F.ondertitel, datum: F.datum, dag: F.dag, waarden: F.waarden }; }
    return uit;`);
  const b64 = `const b64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };`;
  for (const fm of ['4x5', '1x1', '16x9']) {
    const info = await js(`
      const A = SocialApp, K = SocialKern; A.S.concept.inst.formaat = '${fm}'; A.tekenAlles();
      const F = K.FORMATEN['${fm}'], uit = { w: F.w, h: F.h, frames: {} };
      for (const f of A.frames()) {
        const c = document.createElement('canvas'), r = A.tekenFrame(c, f);
        const binnen = Object.values(r.blokken).every(b => b.x >= 0 && b.y >= 0 && b.x + b.w <= F.w && b.y + b.h <= F.h);
        // overlap tussen weerblokken onderling
        const bl = Object.entries(r.blokken), overlap = [];
        for (let i = 0; i < bl.length; i++) for (let j = i + 1; j < bl.length; j++) { const a = bl[i][1], b = bl[j][1]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlap.push(bl[i][0] + '/' + bl[j][0]); }
        uit.frames[f] = { blokken: Object.keys(r.blokken).length, binnen, verschoven: r.buitenBeeld, overlap, canvas: [c.width, c.height] };
      }
      // preview (zichtbare canvas) tegenover de PNG-export van hetzelfde beeld: pixel voor pixel
      const f0 = A.S.frame, pv = document.getElementById('preview'), a = pv.getContext('2d').getImageData(0, 0, pv.width, pv.height).data;
      const ex = document.createElement('canvas'); A.tekenFrame(ex, f0); const b = ex.getContext('2d').getImageData(0, 0, ex.width, ex.height).data;
      let anders = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) anders++;
      uit.previewGelijkAanExport = { beeld: f0, maat: [pv.width, pv.height], afwijkendeBytes: a.length === b.length ? anders : -1 };
      return uit;`);
    rapport.formaten[fm] = info;
    const reeks = await js(`return SocialApp.frames()`);
    for (const f of reeks) writeFileSync(join(uit, `${f}-${fm}.png`), Buffer.from(await js(`${b64} return b64(await SocialApp.maakPng('${f}'));`), 'base64'));
    writeFileSync(join(uit, `reeks-${fm}.gif`), Buffer.from(await js(`${b64} return b64(await SocialApp.maakGif());`), 'base64'));
    try { writeFileSync(join(uit, `reeks-${fm}.mp4`), Buffer.from(await js(`${b64} return b64(await SocialApp.maakMp4());`), 'base64')); }
    catch (e) { info.mp4Fout = e.message; }
  }
  const schot = await cdp('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(uit, 'editor.png'), Buffer.from(schot.data, 'base64'));
  writeFileSync(join(uit, 'rapport.json'), JSON.stringify(rapport, null, 1));
  console.log(JSON.stringify({ datum: rapport.datum, uitgifte: rapport.uitgifte.label, formaten: rapport.formaten }, null, 1));
} finally {
  ws.close(); chrome.kill();
}
