import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {cloudReflectance} from '../cloud-style.mjs';
import {directIFSRequest} from '../native-ifs.mjs';
import {createRegularGrid,decodeRegularPacket,encodeRegularPacket} from '../regular-grid.mjs';
import {renderTile} from '../tile-renderer.mjs';

const array=(size,value)=>new Float32Array(size).fill(value);
const bounds=[-26,29,46,73];
const source='/ifs-interactive/0p1/2026113000-direct-2/072.bin';
const grid={n_lon:721,n_lat:441,lon_min:-26,lat_min:29,lon_max:46,lat_max:73};
const metadata={schema:1,kind:'regular',variable:'cloud_optical',source,bounds,grid,
  resolution_degrees:.1,cloudLayers:true,hasCloudCondensate:true};
const layers=(size,liquid,ice)=>({
  cloudLow:array(size,80),cloudMid:array(size,0),cloudHigh:array(size,0),
  cloudLiquidWater:array(size,liquid),cloudIceWater:array(size,ice),
});

test('each cloud condensate contributes and reflectance saturates with increasing mass',()=>{
  const dry=cloudReflectance(85,0,0);
  const liquid=cloudReflectance(85,.1,0),ice=cloudReflectance(85,0,.1);
  const mixed=cloudReflectance(85,.1,.1);
  assert.equal(dry,0);
  assert(dry<ice&&ice<liquid&&liquid<mixed&&mixed<1);
  assert(cloudReflectance(30,.1,.1)>mixed);
  assert(Number.isNaN(cloudReflectance(0,.1,.1)));
  assert(Number.isNaN(cloudReflectance(85,NaN,.1)));
  assert(Number.isNaN(cloudReflectance(85,.1,-.1)));
});

test('condensate stays paired with the matching IFS time and crop',async()=>{
  const fullSize=grid.n_lon*grid.n_lat,data=layers(fullSize,.125,.25);
  const packet=encodeRegularPacket(metadata,array(fullSize,80),undefined,data);
  const request=directIFSRequest('https://data.weerlab.nl'+source,'cloud_optical',[4,50,8,54]);
  assert.match(request.url,/072_cloud_optical\.bin\.gz$/);
  const decoded=await request.decode(gzipSync(new Uint8Array(packet)));
  assert(decoded.values.length<fullSize/50);
  assert(decoded.cloudLiquidWater.every(value=>value===.125));
  assert(decoded.cloudIceWater.every(value=>value===.25));
  assert(decoded.cloudLow.every(value=>value===80));
  assert.throws(()=>decodeRegularPacket(packet.slice(0,-4),metadata),/Afgekort/);
  assert.throws(()=>decodeRegularPacket(packet,{...metadata,source:source.replace('072','075')}),/selectie wijkt af/);
});

test('tiles use both fields with all layers, and retain the coverage map otherwise',()=>{
  const mapGrid=createRegularGrid({n_lon:2,n_lat:2,lat_min:45,lat_max:60,lon_min:0,lon_max:15});
  const field={variable:'cloud_cover',data:{values:array(4,80)},grid:mapGrid,texture:false};
  const coords={z:6,x:33,y:21},size=12,thin=layers(4,.002,.005),thick=layers(4,.2,.1);
  const base=renderTile({...field,...thick,cloudOptics:false},coords,size);
  const thinTile=renderTile({...field,...thin},coords,size);
  const thickTile=renderTile({...field,...thick},coords,size);
  assert(thinTile[3]<base[3]&&base[3]<thickTile[3]);
  assert(thinTile[0]<thickTile[0]);
  assert.deepEqual(renderTile({...field,...thick,cloudVisible:1},coords,size),base);
  assert.deepEqual(renderTile({...field,...layers(4,NaN,.1)},coords,size),base);
});
