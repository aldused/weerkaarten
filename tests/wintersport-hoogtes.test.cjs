const test=require('node:test');
const assert=require('node:assert/strict');
const {classify,sameRun,short,band}=require('../wintersport-hoogtes');
const model={
  tijden:['2026-12-16T00:00Z','2026-12-16T03:00Z','2026-12-16T06:00Z','2026-12-16T12:00Z'],
  neerslag_cum:[0,.05,.15,.50],nulgraden:[null,2108,3001,2930],sneeuwgrens:[null,1223,1541,1600],z_orog:1540
};
test('Sneeuwvalgrens alleen bij neerslag in een volledig drie-uursvenster',()=>{
  assert.equal(classify(model,0,'snow').state,'missing');
  assert.equal(classify(model,1,'snow').state,'dry');
  assert.equal(classify(model,3,'snow').state,'missing');
});
test('Nulgradenniveau blijft beschikbaar bij droog weer en is een aparte variabele',()=>{
  assert.deepEqual(classify(model,1,'zero'),{state:'value',meters:2100});
  assert.equal(classify(model,0,'zero').state,'missing');
  assert.equal(band(classify(model,2,'zero')),5);
});
test('Modelterrein is een grens, geen exacte hoogte',()=>{
  const v=classify(model,2,'snow');
  assert.deepEqual(v,{state:'floor',meters:1550});
  assert.match(short(v),/^≤ /);
});
test('Punten uit verschillende modelruns worden niet gecombineerd',()=>{
  assert.equal(sameRun(model,'2026-12-16T00:00:00Z'),true);
  assert.equal(sameRun(model,'2026-12-16T06:00Z'),false);
});
