import {prepareQuantity,feature,asGray} from './quantity-core.js';
import {resize,roundEven,ncc} from './pixels.js';
const referenceCache=new WeakMap();
function centroid(values){let mass=0,mx=0,my=0;for(let y=0;y<30;y++)for(let x=0;x<22;x++){const v=values[y*22+x];mass+=v;mx+=x*v;my+=y*v;}if(mass<=1e-9)return values;const dx=10.5-mx/mass,dy=14.5-my/mass,out=new Float64Array(660);
 for(let y=0;y<30;y++)for(let x=0;x<22;x++){const xx=x-dx,yy=y-dy,l=Math.floor(xx),t=Math.floor(yy),fx=xx-l,fy=yy-t;let value=0;for(let j=0;j<2;j++)for(let i=0;i<2;i++)if(l+i>=0&&l+i<22&&t+j>=0&&t+j<30)value+=values[(t+j)*22+l+i]*(i?fx:1-fx)*(j?fy:1-fy);out[y*22+x]=value;}return out;
}
export function recognizeQuantity(roi,assets){
 const prep=prepareQuantity(roi),digits=[],params={widths:[.92,1,1.08],shifts:[-1,0,1]},mode='A';let cached=referenceCache.get(assets);if(!cached){cached={};referenceCache.set(assets,cached);}if(!cached[mode])cached[mode]=assets.digits.map(ref=>{const gray={...ref.gray,data:Uint8Array.from(ref.gray.data)},v=feature(asGray(Float64Array.from(gray.data,v=>v/255),gray.w,gray.h));return {digit:ref.digit,values:mode==='A'?centroid(v):v};});const refs=cached[mode];
 for(const glyph of prep.glyphs){const samples=[];
  for(const scale of params.widths){const raw=resize(glyph.gray,Math.max(1,roundEven(glyph.gray.w*scale)),glyph.gray.h);let normalized=feature(asGray(Float64Array.from(raw.data,v=>v/255),raw.w,raw.h));if(mode==='A')normalized=centroid(normalized);
   for(const dx of params.shifts)for(const dy of params.shifts){const shifted=new Float64Array(660);for(let y=0;y<30;y++)for(let x=0;x<22;x++)if(x+dx>=0&&x+dx<22&&y+dy>=0&&y+dy<30)shifted[y*22+x]=normalized[(y+dy)*22+x+dx];samples.push({values:shifted,pose:{scale,dx,dy}});}
  }
  const candidates=refs.map(ref=>{let score=-2,pose;for(const s of samples){const v=ncc(s.values,ref.values);if(v>score){score=v;pose=s.pose;}}return {digit:ref.digit,score,pose};}).sort((a,b)=>b.score-a.score);const top=candidates[0],margin=top.score-candidates[1].score;
  digits.push({candidate:top.digit,score:top.score,margin,accepted:top.score>=.85&&margin>=.08,candidates,box:glyph.box,samples:samples.length});
 }
 const text=digits.map(d=>d.candidate).join(''),good=prep.valid&&text.length>0&&digits.every(d=>d.accepted);
 return {status:good?'recognized':'hold',candidate:text||null,quantity:good?text:null,digits,preprocessing:{...prep,glyphs:undefined},reason:good?'all_quantity_thresholds_pass':!prep.valid?'quantity_roi_or_foreground':'quantity_score_or_margin'};
}
