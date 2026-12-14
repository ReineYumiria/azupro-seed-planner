import {crop,resize,grayscale,roundEven as rnd,components,ncc} from './pixels.js';
import {recognizeQuality} from './quality.js';
import {recognizeSlotQuantity} from './quantity.js';
export {quantityROI,prepareQuantity} from './quantity-core.js';
export {recognizeQuantity} from './digits.js';
import {WAREHOUSE_CAPACITY} from '../limits.js';
export const policy=Object.freeze({cropScore:.78,cropMargin:.05,quantityScore:.85,quantityMargin:.08,headerScore:.88,interpolation:'explicit Pillow-compatible bilinear; half-even coordinates',quantityRealignment:true});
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
    t=performance.now();const qualityBox=box(-52,36,52,66),rawQuality=used?crop(src,qualityBox):null;const q=used?recognizeQuality(resize(rawQuality,104,30),[rawQuality.w,rawQuality.h],assets.crops.find(c=>c.id===after.cropId)?.hasQuality??null,qualityBox):{status:'not_applicable',quality:null};timings.quality+=performance.now()-t;
    t=performance.now();let quantity={status:'not_applicable',quantity:null,candidate:null,digits:[]};
    if(used)quantity=recognizeSlotQuantity(src,[cx,cy],panel,assets);
    timings.quantity+=performance.now()-t;
    const status=!used?'empty':after.status==='recognized'&&q.status==='recognized'&&quantity.status==='recognized'?'recognized':after.status==='recognized'?'review':'unknown';
    slots.push({slot:i+1,box:box(-92,-90,92,100),iconBox:box(-66,-67,73,59),center:[cx,cy],occupancy,after,quality:q,quantity,status});
  }
  return {panel,slots,toggle:{status:'hold',value:null,reason:'ON状態未検証。OFFとも確定しません。'},quantityTotal:slots.every(s=>s.quantity.status!=='hold')?slots.reduce((s,v)=>s+BigInt(v.quantity.quantity||'0'),0n).toString():null,timings,totalMilliseconds:performance.now()-totalStart,policy};
}
