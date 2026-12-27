// Independently compressed, lossless hourly blocks. The index is bound to the
// source ETag, and the byte range to the pack ETag. Never trust a stale run.
export const cleanPackEtag=value=>typeof value==='string'?value.replace(/^W\//,''):null;
export const packSourcePattern=/^(?:harmonie(?:46)?_(?:data|native)_|wolken_native_|icond2(?:ruc)?_data_)[a-z0-9_]+\.bin$/;
export const packSlot=file=>file.replace(/^(icond2(?:ruc)?_data_wolkenbasis)_\d{10}_[a-f0-9]{12}\.bin$/, "$1.bin");
export function validateHourIndex(index,file,etag,info,meta,parseHeader){
 if(!index||index.schema!==1||!packSourcePattern.test(file)||index.file!==file||
    cleanPackEtag(index.sourceEtag)!==cleanPackEtag(etag)||!etag||
    !/^"[^"]+"$/.test(index.packEtag||'')||
    !Array.isArray(index.header)||index.header.length!==16||
    !index.header.every(x=>Number.isInteger(x)&&x>=0&&x<=255))throw Error('Uurindex hoort niet bij bron');
 const header=parseHeader(Uint8Array.from(index.header).buffer,info,meta);
 const offsets=index.offsets;
 const rawSize=header.nLat*header.nLon*header.nComp*header.bytes;
 const maxBlock=rawSize+Math.ceil(rawSize/100)+65536;
 if(!Array.isArray(offsets)||offsets.length!==header.nSteps+1||offsets[0]!==0||
    offsets.some((x,i)=>!Number.isSafeInteger(x)||x<0||(i&&(x<=offsets[i-1]||x-offsets[i-1]>maxBlock)))||
    offsets.at(-1)>2**31)throw Error('Ongeldige uurindex');
 return {header,offsets,packEtag:index.packEtag};
}
export async function expandHourBlock(buffer,header){
 const expected=header.nLat*header.nLon*header.nComp*header.bytes;
 const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
 const reader=stream.getReader(),raw=new Uint8Array(expected);
 let offset=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if(offset+value.byteLength>expected)throw Error('Native uurblok te groot');
   raw.set(value,offset);offset+=value.byteLength;
  }
 }finally{if(offset!==expected)await reader.cancel().catch(()=>{});}
 if(offset!==expected)throw Error('Native uurblok onvolledig');
 return raw.buffer;
}
