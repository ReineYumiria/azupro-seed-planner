import {image,crop,resize,roundEven as rnd,components,percentile} from './pixels.js';
export function quantityROI(src,cx,cy,unit){
  const box=[cx-90*unit,cy+61*unit,cx+90*unit,cy+93*unit].map(rnd),roi=resize(crop(src,box),180,32),mask=new Uint8Array(180*32);
  for(let i=0;i<mask.length;i++){
    const r=roi.data[i*3],g=roi.data[i*3+1],b=roi.data[i*3+2];mask[i]=r>110&&r<215&&g>95&&g<195&&b>65&&b<175&&r-g>5;
  }
  const comps=components(mask,180,32).filter(c=>c.box[0]<90&&c.box[2]>90&&c.box[2]-c.box[0]>20&&c.box[3]-c.box[1]>6).sort((a,b)=>b.area-a.area);
  if(!comps.length)return {roi,geometry:{status:'hold',reason:'no_quantity_pill',searchBox:box,clipped:true}};
  const [x,y,r,b]=comps[0].box,interior=[x+5,y+1,r-5,b-1],clipped=x<=0||r>=180||y<=0||b>=32;
  return {roi:crop(roi,interior),geometry:{status:'candidate',searchBox:box,pillBoxNormalized:comps[0].box,interiorNormalized:interior,clipped}};
}
export function feature(gray){
  const s=Math.min(18/gray.w,26/gray.h),resized=resize(gray,Math.max(1,rnd(gray.w*s)),Math.max(1,rnd(gray.h*s))),out=image(22,30,1);
  const x0=Math.floor((22-resized.w)/2),y0=Math.floor((30-resized.h)/2);
  for(let y=0;y<resized.h;y++)for(let x=0;x<resized.w;x++)out.data[(y+y0)*22+x+x0]=resized.data[y*resized.w+x];
  return Float64Array.from(out.data,v=>v/255);
}
export function asGray(alpha,w,h){return image(w,h,1,Uint8Array.from(alpha,v=>Math.trunc(Math.max(0,Math.min(1,v))*255)));}
export function prepareQuantity(roi){
  const cap=Math.max(2,rnd(roi.h*.4)),core=crop(roi,[cap,0,roi.w-cap,roi.h]);
  if(core.w<2)return {valid:false,glyphs:[],reason:'insufficient_band'};
  const lum=new Float64Array(core.w*core.h);for(let i=0;i<lum.length;i++)lum[i]=core.data[i*3]*.2126+core.data[i*3+1]*.7152+core.data[i*3+2]*.0722;
  const bg=percentile(lum,.35),fg=percentile(lum,.99),contrast=fg-bg,alpha=Float64Array.from(lum,v=>Math.max(0,Math.min(1,(v-bg)/Math.max(contrast,1))));
  const groups=[];
  for(let x=0;x<core.w;x++){
    let n=0;for(let y=0;y<core.h;y++)n+=alpha[y*core.w+x]>.23;
    if(n>=2){if(!groups.length||x-groups.at(-1).at(-1)>1)groups.push([x]);else groups.at(-1).push(x);}
  }
  const glyphs=[];
  for(const group of groups){
    const x0=group[0],x1=group.at(-1)+1;let y0=core.h,y1=0,n=0;
    for(let y=0;y<core.h;y++)for(let x=x0;x<x1;x++)if(alpha[y*core.w+x]>.23){n++;y0=Math.min(y0,y);y1=Math.max(y1,y+1);}
    if(n<5||y1-y0<roi.h*.45)continue;
    const values=new Float64Array((x1-x0)*(y1-y0));for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)values[(y-y0)*(x1-x0)+x-x0]=alpha[y*core.w+x];
    glyphs.push({box:[x0,y0,x1,y1],gray:asGray(values,x1-x0,y1-y0)});
  }
  const clipped=glyphs.some(g=>g.box[0]===0||g.box[2]===core.w),centered=glyphs.length>0&&Math.abs((glyphs[0].box[0]+glyphs.at(-1).box[2])/2-core.w/2)<=roi.h*.3;
  return {valid:glyphs.length>0&&contrast>=25&&centered&&!clipped,glyphs,contrast,clipped,centered,cap,background:bg,foreground:fg};
}
