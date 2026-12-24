import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudStyle,cloudLayerStyle,cloudIconType,CLOUD_STYLES} from '../cloud-style.mjs';
import {renderTile} from '../tile-renderer.mjs';
import {createRegularGrid} from '../regular-grid.mjs';

test('100% high cloud remains a white veil; height sets distinct opacity bands',()=>{
  for(const type of ['high','mid','low'])for(let i=0;i<1000;i++){
    const rgba=cloudLayerStyle(type,100,2+i*.023,49+i*.017,true,.2),s=CLOUD_STYLES[type];
    assert.deepEqual(rgba.slice(0,3),s.rgb);
    assert.ok(rgba[3]>=s.opacity[0]&&rgba[3]<=s.opacity[1]);
    assert.equal(cloudLayerStyle(type,0,2,50,true,.2)[3],0);
  }
  for(const detail of [false,true])for(const km of [.1,1,3,20]){
    assert.ok(cloudStyle(0,0,100,5,52,detail,km)[3]<=.50,'high cloud never becomes an opaque deck');
    assert.ok(cloudStyle(0,100,0,5,52,detail,km)[3]>=.80,'a full middle deck is dense');
    assert.ok(cloudStyle(100,0,0,5,52,detail,km)[3]>=.90,'a full low deck is practically opaque');
  }
});
test('model amount changes occupied area, not colour or opacity inside a cloud',()=>{
  for(const type of ['high','mid','low']){
    let area=0,identical=0;
    for(let i=0;i<10000;i++){
      const lon=-5+(i%100)*.14,lat=45+Math.floor(i/100)*.12;
      const part=cloudLayerStyle(type,30,lon,lat,true,.1),more=cloudLayerStyle(type,70,lon,lat,true,.1);
      const full=cloudLayerStyle(type,100,lon,lat,true,.1);
      // Integrate feathered edges by their fractional area instead of counting
      // every nearly transparent edge pixel as a completely covered pixel.
      area+=part[3]/full[3];
      if(Math.abs(part[3]-full[3])<1e-10)identical++;
      assert.ok(more[3]>=part[3]);assert.deepEqual(part.slice(0,3),more.slice(0,3));
    }
    assert.ok(area>2600&&area<3400,type+': '+area+'/10000 covered');
    assert.ok(identical>1000,type+': cloud fragments keep their density inside the feathered edge');
  }
});
test('overlapping layers retain contributions and each can be inspected separately',()=>{
  const p=[5,52,false,1],combined=cloudStyle(100,100,100,...p);
  for(const mask of [1,2,4]){
    const single=cloudStyle(100,100,100,...p,mask);
    assert.notDeepEqual(single,combined);assert.ok(single[3]<combined[3]);
  }
  assert.deepEqual(cloudStyle(100,100,100,...p,0),[0,0,0,0]);
  assert.deepEqual(cloudStyle(100,100,100,...p,4),cloudStyle(0,0,100,...p));
  assert.deepEqual(cloudStyle(0,0,0,...p),[0,0,0,0]);
  assert.deepEqual(cloudStyle(NaN,0,100,...p),[0,0,0,0]);
});
test('coarse pixels and texture-off use area averaging with fixed per-height density',()=>{
  for(const type of ['high','mid','low']){
    const full=cloudLayerStyle(type,100,5,52,false),half=cloudLayerStyle(type,50,5,52,false);
    assert.equal(half[3],full[3]/2);
    assert.deepEqual(cloudLayerStyle(type,50,0,0,false),half);
    assert.deepEqual(cloudLayerStyle(type,50,5,52,true,80),half);
  }
});
test('a closed low deck is an even, practically opaque grey without bright cores',()=>{
  for(let i=0;i<1000;i++){
    const rgba=cloudStyle(100,0,0,2+i*.023,49+i*.017,true,.2);
    assert.deepEqual(rgba.slice(0,3),CLOUD_STYLES.low.rgb,'overcast keeps the deck colour everywhere');
    assert.ok(rgba[3]>=.90&&rgba[3]<=1);
  }
});
test('broken cloud forms soft-edged cells with brighter cores and open gaps',()=>{
  const base=CLOUD_STYLES.low.rgb;
  let covered=0,open=0,edge=0,bright=0,n=0;
  for(let i=0;i<20000;i++){
    const lon=-5+(i%200)*.07,lat=45+Math.floor(i/200)*.06,rgba=cloudStyle(50,0,0,lon,lat,true,.5);
    n++;
    if(!rgba[3]){open++;continue;}
    covered++;
    if(rgba[3]<.5)edge++;
    for(let c=0;c<3;c++)assert.ok(rgba[c]>=base[c]&&rgba[c]<=252,'cores only lighten the deck colour');
    if(rgba[0]>base[0]+5)bright++;
  }
  assert.ok(open/n>.30,'half cover leaves clear gaps');
  assert.ok(covered/n>.45&&covered/n<.75,'covered area follows the model fraction, plus its feathered edge');
  assert.ok(edge/n>.08&&edge/n<.30,'edges are feathered, yet most of a cell is solid');
  assert.ok(bright/covered>.5,'most of a broken cloud is lighter than its edge');
});
test('fine structure fades out when zoomed far out; covered area is unchanged',()=>{
  const sample=(type,km,lon,lat)=>cloudLayerStyle(type,50,lon,lat,true,km)[3]/CLOUD_STYLES[type].sample;
  for(const type of ['high','mid','low']){
    // Mean jump between neighbouring screen pixels: none once nothing is resolved.
    const rough=km=>{let d=0;for(let i=0;i<3000;i++){const lon=-5+(i%60)*.9,lat=44+Math.floor(i/60)*.3;d+=Math.abs(sample(type,km,lon,lat)-sample(type,km,lon+km/70,lat));}return d/3000;};
    assert.ok(rough(60)<.005,type+': no speckle at continental scale');
    for(const km of [.5,4,12]){
      // Count pixels inside a cloud cell; the feathered edge is symmetric around the boundary.
      const inside=CLOUD_STYLES[type].opacity[0]/CLOUD_STYLES[type].sample/2;
      let area=0;for(let i=0;i<10000;i++)if(sample(type,km,-5+(i%100)*.31,42+Math.floor(i/100)*.17)>inside)area++;
      // The averaged share at partly resolved zooms lifts faint edges over the threshold.
      assert.ok(area>4300&&area<6500,`${type} at ${km} km/pixel: ${area}/10000 covered`);
    }
  }
});
test('city icons keep sun/moon visible through a full high veil, unlike a low deck',()=>{
  assert.equal(cloudIconType(0,0,0),'clear');
  assert.equal(cloudIconType(0,0,100),'filtered');
  assert.equal(cloudIconType(0,100,0),'overcast');
  assert.equal(cloudIconType(100,0,0),'overcast');
  assert.equal(cloudIconType(100,100,100),'overcast');
  assert.equal(cloudIconType(NaN,0,100),null);
});
test('actual tile renderer uses all three model fields and preserves source values',()=>{
  const grid=createRegularGrid({n_lat:2,n_lon:2,lon_min:0,lon_max:12,lat_min:48,lat_max:57}),coords={z:6,x:32,y:21};
  const values=new Float32Array(4).fill(100),zero=new Float32Array(4),field={variable:'cloud_cover',data:{values},grid,texture:false};
  const high=renderTile({...field,cloudLow:zero,cloudMid:zero,cloudHigh:values},coords);
  const low=renderTile({...field,cloudLow:values,cloudMid:zero,cloudHigh:zero},coords);
  let valid=0;for(let p=0;p<high.length;p+=4)if(high[p+3]){
    valid++;assert.ok(high[p+3]<=128);assert.deepEqual([...high.subarray(p,p+3)],CLOUD_STYLES.high.rgb);
    assert.ok(low[p+3]>=240);assert.deepEqual([...low.subarray(p,p+3)],CLOUD_STYLES.low.rgb);
  }
  assert.ok(valid>10000);assert.ok(values.every(v=>v===100));assert.ok(zero.every(v=>v===0));
  assert.throws(()=>renderTile(field,coords),/wolkenlagen ontbreken/);
});
