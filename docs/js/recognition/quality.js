export const config=Object.freeze({score:.94,margin:.06,minBlue:18,boundary:2,maxCenterOffset:18,maxUnexplainedSpanPitch:1.25});
export function weights(im,mode='rgb'){
 const out=new Float64Array(im.w*im.h);
 for(let i=0;i<out.length;i++){const r=im.data[i*3],g=im.data[i*3+1],b=im.data[i*3+2];
  if(mode==='rgb')out[i]=b-r>14&&b-g>3&&b>85?1:0;
  else if(mode==='relative')out[i]=Math.min(Math.max(0,Math.min(1,(b-r-4)/24)),Math.max(0,Math.min(1,(b-g)/12)))*(b>85?1:0);
  else{const hi=Math.max(r,g,b),lo=Math.min(r,g,b);out[i]=b===hi&&(hi-lo)/(hi+1)>.06&&b>100&&b-r>5&&b-g>0?1:0;}
 }return out;
}
function fit(im,mode='rgb'){
 const m=weights(im,mode),raw=new Float64Array(im.w),v=new Float64Array(im.w);
 for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++)raw[x]+=m[y*im.w+x];
 let max=0;for(let x=0;x<im.w;x++){v[x]=.25*(raw[x-1]||0)+.5*raw[x]+.25*(raw[x+1]||0);max=Math.max(max,v[x]);}
 if(max<1)return [];
 let sum=0,cx=0,norm=0;for(let x=0;x<im.w;x++){v[x]=Math.max(0,v[x]-.2*max);sum+=v[x];cx+=x*v[x];norm+=v[x]*v[x];}cx/=sum;norm=Math.sqrt(norm);
 const candidates=[];
 for(let q=1;q<=5;q++){let best={score:-1};
  for(let pitch=11;pitch<=20;pitch++)for(const ratio of [.16,.20,.24,.28])for(let offset=-5;offset<=5;offset++){
   const centers=Array.from({length:q},(_,i)=>cx+offset+(i-(q-1)/2)*pitch);let dot=0,nn=0;
   for(let x=0;x<im.w;x++){let value=0;for(const center of centers)value+=Math.exp(-.5*((x-center)/(pitch*ratio))**2);dot+=v[x]*value;nn+=value*value;}
   const score=dot/(norm*Math.sqrt(nn)+1e-12);if(score>best.score)best={q,score,pitch,ratio,centers,offset};
  }candidates.push(best);
 }return candidates.sort((a,b)=>b.score-a.score);
}
function geometry(im,hasQuality,mode='rgb'){
 const m=weights(im,mode);let count=0,x0=im.w,y0=im.h,x1=0,y1=0,points=0;
 for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++){const w=m[y*im.w+x];count+=w;if(w>.5){points++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x+1);y1=Math.max(y1,y+1);}}
 if(hasQuality==null)return {quality:null,reason:'crop_not_accepted',candidates:[]};
 if(hasQuality===false){const clean=weights(im).reduce((a,b)=>a+b,0)<3&&weights(im,'relative').reduce((a,b)=>a+b,0)<4;return {quality:clean?0:null,reason:clean?'nonquality_no_mark':'nonquality_mark_conflict',candidates:[],bluePixels:count};}
 if(count<config.minBlue||!points)return {quality:null,reason:'missing_blue_not_Q0',candidates:[],bluePixels:count};
 const candidates=fit(im,mode),top=candidates[0],margin=top.score-candidates[1].score,boundary=x0<2||x1>im.w-2||y0<2||y1>im.h-2,centered=Math.abs(top.centers.reduce((a,b)=>a+b,0)/top.centers.length-im.w/2)<=18;
 const good=top.score>=config.score&&margin>=config.margin&&!boundary&&centered;
 return {quality:good?top.q:null,reason:good?'geometry_score_margin_position_pass':'geometry_score_margin_position_hold',candidate:top.q,score:top.score,margin,candidates,bluePixels:count,bounds:[x0,y0,x1,y1],boundary,centered};
}
function consensus(im,hasQuality,withCoverage=true){
 const rgb=geometry(im,hasQuality),soft=geometry(im,hasQuality,'relative');
 const agree=rgb.quality!==null&&rgb.quality===soft.quality;
 let quality=agree?rgb.quality:null,reason=agree?'rgb_soft_geometry_agree':'rgb_soft_disagree_or_hold';
 const spanPitchRatios=[];let coverage=true;
 for(const f of [rgb,soft])if(f.quality){const t=f.candidates[0],r=(f.bounds[2]-f.bounds[0]-(t.q-1)*t.pitch)/t.pitch;spanPitchRatios.push(r);coverage&&=r<=config.maxUnexplainedSpanPitch;}
 if(withCoverage&&!coverage){quality=null;reason='observed_blue_span_not_explained_by_candidate';}
 return {quality,reason,rgb,soft,...(withCoverage?{spanPitchRatios}:{})};
}

export function recognizeQuality(roi,rawSize,capability,box){
 const proposed=consensus(roi,capability,true);
 let value=proposed.quality,reason;
 if(value===null)reason='fixed_quality_hold';
 else if(value===0){value=capability===false?0:null;reason=value===0?'crop_defined_Q0':'Q0_crop_conflict';}
 else {
  const mask=weights(roi);let sum=0,chroma=0,edge=0;
  for(let y=0;y<roi.h;y++)for(let x=0;x<roi.w;x++){const i=y*roi.w+x;if(mask[i]){sum++;chroma+=roi.data[i*3+2]-roi.data[i*3];if(x<2||x>=roi.w-2||y<2||y>=roi.h-2)edge++;}}
  const good=rawSize[1]>=20||(sum>0&&chroma/sum>=24&&edge===0);
  if(!good)value=null;reason=good?'quality_information_pass':'quality_information_insufficient';
 }
 return {status:value===null?'hold':'recognized',quality:value,reason,box};
}
