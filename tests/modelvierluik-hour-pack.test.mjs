import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {validateHourIndex,expandHourBlock,packSlot} from '../vierluik/hour-pack.js';
import {nativeHeader,resampleNative} from '../vierluik/native-format.js';

const file='harmonie_native_windstoten.bin',etag='"source-version"',packEtag='"pack-version"';
const grid={n_lat:2,n_lon:2,lat_min:50,lat_max:51,lon_min:4,lon_max:5};
const info={components:2,grid},meta={times:['a','b'],grid};
const h=new ArrayBuffer(16),v=new DataView(h);
[2,2,2,2].forEach((n,i)=>v.setUint16(i*2,n,true));
const raw1=new Float32Array([1,2,3,4,5,6,7,8]),raw2=new Float32Array([9,10,NaN,12,13,14,15,16]);
const z1=gzipSync(new Uint8Array(raw1.buffer)),z2=gzipSync(new Uint8Array(raw2.buffer));
const pack=Buffer.concat([z1,z2]);
const index={schema:1,file,sourceEtag:etag,packEtag,header:[...new Uint8Array(h)],offsets:[0,z1.length,pack.length]};
const parse=i=>validateHourIndex(i,file,etag,info,meta,nativeHeader);
test('hour index verifies full native header and source version',()=>{
 const r=parse(index);assert.equal(r.header.nSteps,2);assert.equal(r.packEtag,packEtag);
});
test('native offsets and ETag mismatches are rejected',()=>{
 for(const bad of [{...index,sourceEtag:'"stale"'},{...index,file:'other.bin'},
  {...index,packEtag:null},{...index,offsets:[0,0,10]},{...index,offsets:[0,4]},
  {...index,header:[...index.header.slice(0,8),99,...index.header.slice(9)]}])
  assert.throws(()=>parse(bad));
});
test('selected hour bytes are identical, including NaNs, and map values equal',async()=>{
 const {header,offsets}=parse(index);
 const raw=await expandHourBlock(pack.subarray(offsets[1],offsets[2]),header);
 assert.deepEqual(new Uint8Array(raw),new Uint8Array(raw2.buffer));
 const target={w:2,h:2,lon0:4,lat0:51,dx:1,dy:-1};
 assert.deepEqual(resampleNative(raw,header,info,target,true),resampleNative(raw2.buffer,header,info,target,true));
});
test('incomplete or corrupt gzip hour fails',async()=>{
 await assert.rejects(expandHourBlock(gzipSync(new Uint8Array(2)),parse(index).header));
 await assert.rejects(expandHourBlock(Uint8Array.from([1,2,3]),parse(index).header));
});
test('versioned mutable cloud base uses one bounded storage slot',()=>{
 assert.equal(packSlot('icond2_data_wolkenbasis_2026122700_8139fb1d6f3f.bin'),'icond2_data_wolkenbasis.bin');
 assert.equal(packSlot(file),file);
});
