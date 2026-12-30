// An animation of one map as MP4 (H.264) in 16:9, encoded in the browser itself.
export const FPS=24;
export const SIZES={
 hd:{width:1920,height:1080,bitrate:24e6,label:'1080p',codecs:['avc1.640028','avc1.64002A','avc1.4D0028','avc1.42002A']},
 uhd:{width:3840,height:2160,bitrate:60e6,label:'4K',codecs:['avc1.640033','avc1.640034','avc1.4D0033']},
};
// Hours from the chosen time onwards; 0 means everything the model still has.
export function videoTimes(times,start,hours){
 const end=hours?start+hours*36e5:Infinity;
 return times.filter(t=>t>=start&&t<=end);
}
export const videoSeconds=(count,perSecond)=>(count*FPS/perSecond+FPS*1.5)/FPS;

let library;
const muxerLibrary=()=>window.Mp4Muxer?Promise.resolve():library??=new Promise((resolve,reject)=>{
 const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.1/build/mp4-muxer.min.js';
 s.onload=resolve;s.onerror=()=>{library=null;s.remove();reject(Error('De videomodule kon niet worden geladen.'));};
 document.head.append(s);
});
export async function encoderConfig({width,height,bitrate,codecs}){
 if(!window.VideoEncoder)return null;
 for(const codec of codecs){
  const config={codec,width,height,bitrate,framerate:FPS,bitrateMode:'variable',latencyMode:'quality',avc:{format:'avc'}};
  try{if((await VideoEncoder.isConfigSupported(config)).supported)return config;}catch{}
 }
 return null;
}
// `draw(time)` paints one map on the canvas and says whether there was anything to show.
// With `glide` the pictures between two maps are drawn as well: `glide.prepare(i)` readies the
// step from map i to the next and `glide.frame(step,part)` paints a moment within it.
export async function makeVideo({canvas,size,times,perSecond,draw,glide,signal,onProgress}){
 const config=await encoderConfig(size);
 if(!config)throw Error(`Deze browser kan geen video in ${size.label} maken. Gebruik de nieuwste Chrome, Edge of Safari.`);
 await muxerLibrary();
 canvas.width=size.width;canvas.height=size.height;
 const muxer=new Mp4Muxer.Muxer({target:new Mp4Muxer.ArrayBufferTarget(),video:{codec:'avc',width:size.width,height:size.height,frameRate:FPS},fastStart:'in-memory'});
 let failure,count=0,maps=0;
 const encoder=new VideoEncoder({output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),error:e=>{failure=e;}});
 const hold=async(frames,sharp=true)=>{
  for(let i=0;i<frames;i++){
   if(failure)throw failure;
   signal.throwIfAborted();
   const frame=new VideoFrame(canvas,{timestamp:Math.round(count*1e6/FPS),duration:Math.round(1e6/FPS)});
   // Every new map starts sharp instead of being built up from the previous one.
   encoder.encode(frame,{keyFrame:sharp?i===0:count%FPS===0});frame.close();count++;
   while(encoder.encodeQueueSize>4)await new Promise(r=>setTimeout(r,4));
  }
 };
 try{
  encoder.configure(config);
  if(glide){
   const steps=FPS/perSecond;let last=null;
   for(let i=0;i<times.length-1;i++){
    signal.throwIfAborted();
    const step=await glide.prepare(i);
    if(step){last=step;maps++;for(let k=0;k<steps;k++){glide.frame(step,k/steps);await hold(1,false);}}
    onProgress(i+2,times.length);
   }
   if(last)glide.frame(last,1);
  }else for(const [i,time] of times.entries()){
   signal.throwIfAborted();
   if(await draw(time,i,times)){maps++;await hold(FPS/perSecond);}
   onProgress(i+1,times.length);
  }
  if(!maps)throw Error('Voor deze periode zijn er geen kaarten van dit model.');
  await hold(FPS*1.5);
  await encoder.flush();
  if(failure)throw failure;
  muxer.finalize();
  return {blob:new Blob([muxer.target.buffer],{type:'video/mp4'}),maps,seconds:count/FPS};
 }finally{if(encoder.state!=='closed')encoder.close();}
}
