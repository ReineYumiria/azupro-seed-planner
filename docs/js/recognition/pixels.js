// Explicit Python/Pillow coordinate conventions. Canvas is used only for decoding/display.
export const roundEven = n => {
  const f=Math.floor(n),d=n-f; return d===.5 ? (f%2===0?f:f+1) : Math.round(n);
};
export const image = (w,h,c,data) => ({w,h,c,data:data||new Uint8Array(w*h*c)});
export function crop(src,box) {
  const [x0,y0,x1,y1]=box.map(roundEven),out=image(Math.max(0,x1-x0),Math.max(0,y1-y0),src.c);
  for(let y=0;y<out.h;y++) for(let x=0;x<out.w;x++) {
    if(x+x0<0||x+x0>=src.w||y+y0<0||y+y0>=src.h)continue;
    const si=((y+y0)*src.w+x+x0)*src.c,di=(y*out.w+x)*src.c;
    for(let c=0;c<src.c;c++)out.data[di+c]=src.data[si+c];
  }return out;
}
const coeffCache=new Map();
function coefficients(input,output) {
  const key=input+':'+output;if(coeffCache.has(key))return coeffCache.get(key);
  const scale=input/output,fs=Math.max(1,scale),result=[];
  for(let i=0;i<output;i++){
    const center=(i+.5)*scale;
    const first=Math.max(0,Math.trunc(center-fs+.5)),last=Math.min(input,Math.trunc(center+fs+.5));
    const weights=[];let sum=0;
    for(let x=first;x<last;x++){const w=Math.max(0,1-Math.abs((x-center+.5)/fs));weights.push(w);sum+=w;}
    result.push({first,weights:weights.map(w=>Math.trunc(w/sum*4194304+.5))});
  }coeffCache.set(key,result);return result;
}
export function resize(src,w,h) {
  if(w===src.w&&h===src.h)return src;
  let temp=src;
  if(w!==src.w){
    const out=image(w,src.h,src.c),cs=coefficients(src.w,w);
    for(let y=0;y<src.h;y++)for(let x=0;x<w;x++)for(let c=0;c<src.c;c++){
      const {first,weights}=cs[x];let v=2097152;
      for(let k=0;k<weights.length;k++)v+=src.data[(y*src.w+first+k)*src.c+c]*weights[k];
      out.data[(y*w+x)*src.c+c]=Math.max(0,Math.min(255,Math.floor(v/4194304)));
    }temp=out;
  }
  if(h!==temp.h){
    const out=image(w,h,src.c),cs=coefficients(temp.h,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<src.c;c++){
      const {first,weights}=cs[y];let v=2097152;
      for(let k=0;k<weights.length;k++)v+=temp.data[((first+k)*w+x)*src.c+c]*weights[k];
      out.data[(y*w+x)*src.c+c]=Math.max(0,Math.min(255,Math.floor(v/4194304)));
    }return out;
  }return temp;
}
export function grayscale(src){
  if(src.c===1)return src;const out=image(src.w,src.h,1);
  for(let i=0;i<out.data.length;i++)out.data[i]=(src.data[i*3]*19595+src.data[i*3+1]*38470+src.data[i*3+2]*7471+32768)>>16;
  return out;
}
export function components(mask,w,h) {
  const seen=new Uint8Array(mask.length),queue=new Int32Array(mask.length),out=[];
  for(let start=0;start<mask.length;start++){
    if(!mask[start]||seen[start])continue;
    let head=0,tail=1,x0=w,y0=h,x1=0,y1=0;queue[0]=start;seen[start]=1;
    while(head<tail){
      const p=queue[head++],x=p%w,y=Math.floor(p/w);x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);
      for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1])if(q>=0&&mask[q]&&!seen[q]){seen[q]=1;queue[tail++]=q;}
    }out.push({box:[x0,y0,x1,y1],area:tail});
  }return out;
}
export function ncc(a,b){
  let sa=0,sb=0;for(let i=0;i<a.length;i++){sa+=a[i];sb+=b[i];}
  const ma=sa/a.length,mb=sb/b.length;let dot=0,aa=0,bb=0;
  for(let i=0;i<a.length;i++){const x=a[i]-ma,y=b[i]-mb;dot+=x*y;aa+=x*x;bb+=y*y;}
  return dot/(Math.sqrt(aa)*Math.sqrt(bb)+1e-9);
}
export function percentile(values,p){const a=Array.from(values).sort((a,b)=>a-b),i=(a.length-1)*p,j=Math.floor(i);return a[j]+(a[Math.ceil(i)]-a[j])*(i-j);}
