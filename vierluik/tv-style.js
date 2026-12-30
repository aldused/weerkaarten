// The television look: soft clouds and precipitation that travel between two model hours.
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};

// Three running means come close to a Gaussian and hide the edges of the model cells.
export function soften(field,w,h,radius){
 const r=Math.round(radius);if(r<1)return field;
 let from=field,to=new Float32Array(field.length);const spare=new Float32Array(field.length),n=2*r+1;
 const pass=(a,b,lines,length,stride,step)=>{
  for(let l=0;l<lines;l++){
   const o=l*stride,end=o+(length-1)*step;let sum=a[o]*(r+1);
   for(let i=1;i<=r;i++)sum+=a[Math.min(o+i*step,end)];
   for(let i=0;i<length;i++){
    b[o+i*step]=sum/n;
    sum+=a[Math.min(o+(i+r+1)*step,end)]-a[Math.max(o+(i-r)*step,o)];
   }
  }
 };
 for(let k=0;k<3;k++){pass(from,spare,h,w,w,1);if(from===field)from=new Float32Array(field.length);pass(spare,from,w,h,1,w);}
 return from;
}
const shrink=(a,w,h,W,H)=>{
 const out=new Float32Array(W*H),fx=w/W,fy=h/H;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let sum=0,n=0;
  for(let j=Math.floor(y*fy);j<Math.floor((y+1)*fy);j+=2)for(let i=Math.floor(x*fx);i<Math.floor((x+1)*fx);i+=2){sum+=a[j*w+i];n++;}
  out[y*W+x]=n?sum/n:0;
 }
 return out;
};
// How far the pattern moved from a to b, in pixels of the picture, on a coarse set of points.
// Block matching: the shift with the smallest difference wins, with a preference for the
// shift of the whole picture, so that empty or evenly grey areas simply follow.
const W=128,H=72,NX=17,NY=10,REACH=20;
export function motion(a,b,w,h){
 const p=shrink(a,w,h,W,H),q=shrink(b,w,h,W,H);
 const cost=(cx,cy,dx,dy,r,step)=>{
  let sum=0,n=0;
  for(let y=cy-r;y<=cy+r;y+=step)for(let x=cx-r;x<=cx+r;x+=step){
   const X=x+dx,Y=y+dy;if(x<0||y<0||x>=W||y>=H||X<0||Y<0||X>=W||Y>=H)continue;
   const d=p[y*W+x]-q[Y*W+X];sum+=d*d;n++;
  }
  return n>12?sum/n:Infinity;
 };
 const best=(cx,cy,r,step,bias)=>{
  let low=Infinity,at=[0,0];
  for(let dy=-REACH;dy<=REACH;dy++)for(let dx=-REACH;dx<=REACH;dx++){
   if(dx*dx+dy*dy>REACH*REACH)continue;
   const c=cost(cx,cy,dx,dy,r,step)+bias(dx,dy);
   if(c<low){low=c;at=[dx,dy];}
  }
  return at;
 };
 const [gx,gy]=best(W>>1,H>>1,W>>1,4,(x,y)=>1e-6*(x*x+y*y));
 let u=new Float32Array(NX*NY),v=new Float32Array(NX*NY);
 for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){
  const [dx,dy]=best(Math.round(i*(W-1)/(NX-1)),Math.round(j*(H-1)/(NY-1)),12,2,(x,y)=>6e-5*((x-gx)**2+(y-gy)**2));
  u[j*NX+i]=dx*w/W;v[j*NX+i]=dy*h/H;
 }
 // One wrong match may not tear a shower apart: take the median of the neighbours, then smooth.
 const around=(f,pick)=>f.map((_,k)=>{const i=k%NX,j=(k-i)/NX,l=[];for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)if(i+x>=0&&i+x<NX&&j+y>=0&&j+y<NY)l.push(f[(j+y)*NX+i+x]);return pick(l);});
 const median=l=>l.sort((x,y)=>x-y)[l.length>>1],mean=l=>l.reduce((x,y)=>x+y,0)/l.length;
 for(const pick of [median,mean,mean]){u=around(u,pick);v=around(v,pick);}
 return {u,v,nx:NX,ny:NY};
}
function sample(a,w,h,x,y){
 x=x<0?0:x>w-1.001?w-1.001:x;y=y<0?0:y>h-1.001?h-1.001:y;
 const i=x|0,j=y|0,s=x-i,t=y-j,k=j*w+i;
 return (a[k]*(1-s)+a[k+1]*s)*(1-t)+(a[k+w]*(1-s)+a[k+w+1]*s)*t;
}
// Paints clouds and precipitation at a moment between two hours on transparent pixels.
// Each hour holds `cloud` (0-1), `rain` (square root of mm/h) and `kind` (type per pixel).
export function paintSky(out,w,h,a,b,flow,f,colour){
 const {u,v,nx,ny}=flow,g=1-f,cloud=new Float32Array(w),above=new Float32Array(w*3);
 for(let y=0;y<h;y++){
  const gy=y/(h-1)*(ny-1),j=Math.min(ny-2,gy|0),t=gy-j;
  for(let x=0;x<w;x++){
   const gx=x/(w-1)*(nx-1),i=Math.min(nx-2,gx|0),s=gx-i,k=j*nx+i,o=4*(y*w+x);
   const at=m=>(m[k]*(1-s)+m[k+1]*s)*(1-t)+(m[k+nx]*(1-s)+m[k+nx+1]*s)*t;
   const du=at(u),dv=at(v),ax=x-f*du,ay=y-f*dv,bx=x+g*du,by=y+g*dv;
   const c=a.cloud?g*sample(a.cloud,w,h,ax,ay)+f*sample(b.cloud,w,h,bx,by):0;
   const ra=sample(a.rain,w,h,ax,ay),rb=sample(b.rain,w,h,bx,by),root=g*ra+f*rb,rate=root*root;
   cloud[x]=c;
   // Light from the north-west: the far side of a cloud edge is a little darker.
   const lit=x>2&&y>2?clamp((c-above[(y%3)*w+x-3])*1.8,-.12,.07):0;
   let alpha=.9*smooth(.12,1,c),tone=(236+lit*150)-26*smooth(.05,1.2,rate);
   let R=tone,G=tone+2,B=tone+6;
   const wet=smooth(.05,.22,rate);
   if(wet>0){
    const from=g*ra>=f*rb,X=clamp(Math.round(from?ax:bx),0,w-1),Y=clamp(Math.round(from?ay:by),0,h-1);
    const [r,q,l]=colour((from?a:b).kind[Y*w+X],rate),mix=.93*wet,total=mix+alpha*(1-mix);
    R=(r*mix+R*alpha*(1-mix))/total;G=(q*mix+G*alpha*(1-mix))/total;B=(l*mix+B*alpha*(1-mix))/total;alpha=total;
   }
   out[o]=R;out[o+1]=G;out[o+2]=B;out[o+3]=255*alpha;
  }
  above.set(cloud,(y%3)*w);
 }
}
// Halfway values for a layer that has no travelling pattern, such as temperature or wind.
export function between(a,b,f){
 if(!a||!b||a.length!==b.length)return f<.5?a:b;
 const out=new Float32Array(a.length);
 for(let i=0;i<out.length;i++){const v=a[i]+(b[i]-a[i])*f;out[i]=Number.isFinite(v)?v:f<.5?a[i]:b[i];}
 return out;
}
// A fixed grain for the landscape, the same in every video.
export function grain(w,h,seed){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const x=c.getContext('2d'),im=x.createImageData(w,h);let s=seed;
 for(let i=0;i<w*h;i++){s=(s*1103515245+12345)&0x7fffffff;const v=s/0x7fffffff*255;im.data.set([v,v,v,255],4*i);}
 x.putImageData(im,0,0);return c;
}
