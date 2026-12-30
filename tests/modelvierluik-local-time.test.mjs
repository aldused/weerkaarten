import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app=fs.readFileSync(new URL('../vierluik/app.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../vierluik/style.css',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(app.match(/^const timeFormatter=.*;$/m)[0]+app.match(/^const shortDateFormatter=.*;$/m)[0],context);
const format=stamp=>vm.runInContext('shortDateFormatter.format(Date.parse('+JSON.stringify(stamp)+'))+" · "+timeFormatter.format(Date.parse('+JSON.stringify(stamp)+'))+" NL"',context);
test('Nederlandse lokale kaarttijd: jaarwisseling, zomertijd en kwartier',()=>{
 assert.match(format('2026-12-31T23:00:00Z'),/vr 1 jan · 00:00 NL/);
 assert.match(format('2026-07-01T22:15:00Z'),/do 2 jul · 00:15 NL/);
 assert.match(app,/shortDateFormatter.format\(selection.time\).*timeFormatter.format\(selection.time\).* NL/);
 assert.match(app,/runFormatter=new Intl.DateTimeFormat\([^\n]*timeZone:'UTC'/);
});
test('Geldige kaarttijd blijft zichtbaar in vierluik en momentlagen',()=>{
 assert.doesNotMatch(css,/card-time:not\(\.loading,\.missing,\.error\)\{display:none\}/);
 assert.doesNotMatch(css,/card-bottom:not\(:has\(\.error,\.missing\)\)\{display:none\}/);
 assert.match(css,/card-time:not\(\.loading,\.missing,\.error\)\{color:#fff\}/);
 assert.match(app,/result.failed\?'Kaart tijdelijk niet beschikbaar':result.incomplete\?'Onvolledig tijdvak':result.missing\?selection.missingNote/);
});
