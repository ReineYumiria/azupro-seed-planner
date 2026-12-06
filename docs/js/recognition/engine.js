import {image,crop,resize,grayscale,roundEven as rnd,components,ncc,percentile} from './pixels.js';
import {WAREHOUSE_CAPACITY} from '../limits.js';
export const policy=Object.freeze({cropScore:.78,cropMargin:.05,quantityScore:.85,quantityMargin:.08,headerScore:.88,interpolation:'explicit Pillow-compatible bilinear; half-even coordinates',quantityRealignment:false});
const rgbFloat=s=>Float32Array.from(s.data,v=>Math.fround(v/255));
function channelNcc(a,b,indices){
  const sa=[0,0,0],sb=[0,0,0],ab=[0,0,0],aa=[0,0,0],bb=[0,0,0],n=indices.length;
  for(const i of indices)for(let c=0;c<3;c++){const x=a[i+c],y=b[i+c];sa[c]+=x;sb[c]+=y;ab[c]+=x*y;aa[c]+=x*x;bb[c]+=y*y;}
  let dot=0,va=0,vb=0;for(let c=0;c<3;c++){dot+=ab[c]-sa[c]*sb[c]/n;va+=aa[c]-sa[c]*sa[c]/n;vb+=bb[c]-sb[c]*sb[c]/n;}
  return dot/(Math.sqrt(Math.max(0,va))*Math.sqrt(Math.max(0,vb))+1e-9);
}
export function prepareAssets(manifest,decoded){
  const crops=manifest.crops.map(c=>{
    const values=rgbFloat(resize(crop(decoded[c.path],[8,8,135,108]),48,38)),indices=[];
    for(let i=0;i<values.length;i+=3){const a=values[i],b=values[i+1],d=values[i+2];if(Math.max(a,b,d)-Math.min(a,b,d)>.12||(a+b+d)/3<.63)indices.push(i);}
    return {...c,values,indices};
  });
  const digits=manifest.digits.map(d=>({digit:d.digit,gray:grayscale(decoded[d.path])}));
  return {crops,digits,title:resize(grayscale(decoded[manifest.title]),82,26)};
}
export function detectPanel(src,assets){
  const step=Math.max(1,Math.floor(src.w/640)),small=resize(src,Math.floor(src.w/step),Math.floor(src.h/step));
  const mask=new Uint8Array(small.w*small.h);
  for(let i=0;i<mask.length;i++){const [r,g,b]=small.data.subarray(i*3,i*3+3);mask[i]=r>175&&g>160&&b>135&&Math.max(r,g,b)-Math.min(r,g,b)<100;}
  const regions=components(mask,small.w,small.h),gray=grayscale(src),candidates=[];
  for(const reg of regions){
    const [l,t,r,b]=reg.box,aspect=(r-l)/Math.max(1,b-t);
    if(reg.area<mask.length*.02||aspect<=1.8||aspect>=2.8)continue;
    const box=reg.box.map(v=>v*step),[x0,y0,x1,y1]=box,u=(x1-x0)/1520;let best=-1,pose;
    for(const ds of [.96,.98,1,1.02,1.04])for(let dx=-28;dx<=28;dx+=2)for(let dy=-14;dy<=14;dy+=2){
      const unit=u*ds,cx=(x0+x1)/2+dx*unit,cy=y0+(55+dy)*unit;
      const sample=resize(crop(gray,[cx-82*unit,cy-26*unit,cx+82*unit,cy+26*unit].map(rnd)),82,26);
      const score=ncc(sample.data,assets.title.data);if(score>best){best=score;pose={cx,cy,unit};}
    }
    const {cx,cy,unit}=pose,frame=[cx-750*unit,cy-55*unit,cx+750*unit,cy+581*unit].map(rnd);
    const complete=frame[0]>=4&&frame[1]>=4&&frame[2]<=src.w-4&&frame[3]+100*unit<=src.h-4;
    const band=crop(src,[frame[0]+rnd(80*unit),frame[1]+rnd(165*unit),frame[2]-rnd(80*unit),frame[1]+rnd(180*unit)]);
    let cream=0;for(let i=0;i<band.data.length;i+=3)cream+=band.data[i]>175&&band.data[i+1]>160&&band.data[i+2]>135;
    const fraction=cream/(band.w*band.h);
    candidates.push({status:best>=.88&&complete&&fraction>.8?'candidate':'hold',box:frame,coarseBox:box,headerScore:best,complete,panelBandCreamFraction:fraction,unit,firstCenter:[frame[0]+226.5*unit,frame[1]+272.5*unit],pitch:[208.3*unit,214*unit]});
  }
  if(!candidates.length)return {status:'hold',reason:'no_complete_warehouse_frame'};
  candidates.sort((a,b)=>b.headerScore-a.headerScore);const result=candidates[0];
  if(result.status==='hold')result.reason='header_or_panel_or_completeness_validation_failed';return result;
}
function classify(src,cx,cy,unit,assets){
  const samples=[];
  for(const scale of [.88,.94,1,1.06])for(const dx of [-6,-3,0,3,6])for(const dy of [-6,-3,0,3,6]){
    const x=cx+(-66+8*scale+dx)*unit,y=cy+(-67+8*scale+dy)*unit,box=[x,y,x+127*scale*unit,y+100*scale*unit].map(rnd);
    samples.push({values:rgbFloat(resize(crop(src,box),48,38)),alignment:{scale,dx,dy,box}});
  }
  const candidates=assets.crops.map(c=>{
    let score=-2,alignment;for(const sample of samples){const s=channelNcc(sample.values,c.values,c.indices);if(s>score){score=s;alignment=sample.alignment;}}
    return {cropId:c.id,name:c.name,score,alignment};
  }).sort((a,b)=>b.score-a.score);
  const top=candidates[0],margin=top.score-candidates[1].score,good=top.score>=.78&&margin>=.05;
  return {status:good?'recognized':'hold',cropId:good?top.cropId:null,name:good?top.name:null,candidate:top.cropId,score:top.score,margin,candidates,reason:good?'crop_thresholds_pass':'crop_score_or_margin'};
}
function quality(src,box,cropId,assets){
  const roi=resize(crop(src,box),104,30),blue=new Uint8Array(104*30),columns=[];let count=0;
  for(let x=0;x<104;x++){
    let n=0;for(let y=0;y<30;y++){const i=y*104+x,r=roi.data[i*3],g=roi.data[i*3+1],b=roi.data[i*3+2];blue[i]=b-r>14&&b-g>3&&b>85;n+=blue[i];count+=blue[i];}
    if(n>=2)columns.push(x);
  }
  const span=columns.length?columns.at(-1)-columns[0]+1:0,n=rnd(span/16.5),area=rnd(count/95),ref=assets.crops.find(c=>c.id===cropId);
  let value=null,reason='unknown_crop_or_missing_or_conflicting_star_evidence';
  if(ref?.hasQuality===false&&n===0){value=0;reason='nonquality_crop_and_no_star_evidence';}
  else if(ref?.hasQuality===true&&n>=1&&n<=5&&area===n){value=n;reason='star_span_and_area_agree';}
  return {status:value===null?'hold':'recognized',quality:value,reason,bluePixels:count,span,countBySpan:n,countByArea:area,box};
}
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
function feature(gray){
  const s=Math.min(18/gray.w,26/gray.h),resized=resize(gray,Math.max(1,rnd(gray.w*s)),Math.max(1,rnd(gray.h*s))),out=image(22,30,1);
  const x0=Math.floor((22-resized.w)/2),y0=Math.floor((30-resized.h)/2);
  for(let y=0;y<resized.h;y++)for(let x=0;x<resized.w;x++)out.data[(y+y0)*22+x+x0]=resized.data[y*resized.w+x];
  return Float64Array.from(out.data,v=>v/255);
}
function asGray(alpha,w,h){return image(w,h,1,Uint8Array.from(alpha,v=>Math.trunc(Math.max(0,Math.min(1,v))*255)));}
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
export function recognizeQuantity(roi,assets){
  const prep=prepareQuantity(roi),digits=[];
  const refs=assets.digits.map(ref=>({digit:ref.digit,values:feature(asGray(Float64Array.from(ref.gray.data,v=>v/255),ref.gray.w,ref.gray.h))}));
  for(const glyph of prep.glyphs){
    const samples=[];
    for(const scale of [.92,1,1.08]){
      const raw=resize(glyph.gray,Math.max(1,rnd(glyph.gray.w*scale)),glyph.gray.h);
      // Python quantizes the resized grayscale /255 once more before canonical resizing.
      const normalized=feature(asGray(Float64Array.from(raw.data,v=>v/255),raw.w,raw.h));
      for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
        const shifted=new Float64Array(660);for(let y=0;y<30;y++)for(let x=0;x<22;x++)if(x+dx>=0&&x+dx<22&&y+dy>=0&&y+dy<30)shifted[y*22+x]=normalized[(y+dy)*22+x+dx];
        samples.push(shifted);
      }
    }
    const candidates=refs.map(ref=>({digit:ref.digit,score:Math.max(...samples.map(a=>ncc(a,ref.values)))})).sort((a,b)=>b.score-a.score);
    const top=candidates[0],margin=top.score-candidates[1].score;digits.push({candidate:top.digit,score:top.score,margin,accepted:top.score>=.85&&margin>=.08,candidates,box:glyph.box});
  }
  const text=digits.map(d=>d.candidate).join(''),good=prep.valid&&text.length>0&&digits.every(d=>d.accepted);
  // String representation prevents unsafe-integer conversion and inventing a game quantity cap.
  return {status:good?'recognized':'hold',candidate:text||null,quantity:good?text:null,digits,preprocessing:{...prep,glyphs:undefined},reason:good?'all_quantity_thresholds_pass':(!prep.valid?'quantity_roi_or_foreground':'quantity_score_or_margin')};
}
export function recognize(src,assets,progress=()=>{}){
  const totalStart=performance.now(),timings={};let t=performance.now();progress('倉庫領域を検出中');
  const panel=detectPanel(src,assets);timings.panel=performance.now()-t;
  if(panel.status!=='candidate')return {panel,slots:[],toggle:{status:'hold',value:null,reason:'warehouse_not_detected; ON unvalidated'},timings,totalMilliseconds:performance.now()-totalStart,policy};
  const slots=[],unit=panel.unit;timings.occupancy=0;timings.crop=0;timings.quality=0;timings.quantity=0;
  for(let i=0;i<WAREHOUSE_CAPACITY;i++){
    progress(`${i+1}/12枠を認識中`);const row=Math.floor(i/6),col=i%6,cx=panel.firstCenter[0]+col*panel.pitch[0],cy=panel.firstCenter[1]+row*panel.pitch[1];
    const box=(a,b,c,d)=>[cx+a*unit,cy+b*unit,cx+c*unit,cy+d*unit].map(rnd);
    t=performance.now();const area=crop(src,box(-48,-53,64,37));let dark=0,saturated=0;
    for(let k=0;k<area.data.length;k+=3){const r=area.data[k],g=area.data[k+1],b=area.data[k+2];dark+=(r+g+b)/3<135;saturated+=Math.max(r,g,b)-Math.min(r,g,b)>75;}
    const n=area.w*area.h,used=dark/n>.012||saturated/n>.04;timings.occupancy+=performance.now()-t;
    const occupancy={status:used?'occupied':'empty_candidate',darkFraction:dark/n,saturatedFraction:saturated/n};
    t=performance.now();const after=used?classify(src,cx,cy,unit,assets):{status:'empty',cropId:null,name:null,candidates:[],score:null,margin:null};timings.crop+=performance.now()-t;
    t=performance.now();const q=used?quality(src,box(-52,36,52,66),after.cropId,assets):{status:'not_applicable',quality:null};timings.quality+=performance.now()-t;
    t=performance.now();let quantity={status:'not_applicable',quantity:null,candidate:null,digits:[]};
    if(used){const extracted=quantityROI(src,cx,cy,unit);quantity=recognizeQuantity(extracted.roi,assets);quantity.geometry=extracted.geometry;if(extracted.geometry.clipped){quantity.status='hold';quantity.quantity=null;quantity.reason='quantity_band_clipped_or_missing';}}
    timings.quantity+=performance.now()-t;
    const status=!used?'empty':after.status==='recognized'&&q.status==='recognized'&&quantity.status==='recognized'?'recognized':after.status==='recognized'?'review':'unknown';
    slots.push({slot:i+1,box:box(-92,-90,92,100),iconBox:box(-66,-67,73,59),center:[cx,cy],occupancy,after,quality:q,quantity,status});
  }
  return {panel,slots,toggle:{status:'hold',value:null,reason:'ON状態未検証。OFFとも確定しません。'},quantityTotal:slots.every(s=>s.quantity.status!=='hold')?slots.reduce((s,v)=>s+BigInt(v.quantity.quantity||'0'),0n).toString():null,timings,totalMilliseconds:performance.now()-totalStart,policy};
}
