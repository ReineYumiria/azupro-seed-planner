import {crop,resize,roundEven,components} from './pixels.js';
import {quantityROI} from './quantity-core.js';
import {recognizeQuantity} from './digits.js';
export const config=Object.freeze({version:'roi-v2',B:[-90,51,90,103],C:[-90,43,90,111],width:180,minWidth:50,maxWidth:140,minHeight:12,maxHeight:34,minAspect:1.8,maxAspect:6,minFill:.25,maxCenterOffset:24,ambiguityCost:.25,shiftsX:[-4,0,4],shiftsY:[-8,-4,0,4,8]});
const rect=(cx,cy,u,a)=>[cx+a[0]*u,cy+a[1]*u,cx+a[2]*u,cy+a[3]*u].map(roundEven);
function finish(extracted,assets){const result=recognizeQuantity(extracted.roi,assets);result.geometry=extracted.geometry;
 if(extracted.geometry.clipped||extracted.geometry.status!=='candidate'){result.status='hold';result.quantity=null;result.reason=extracted.geometry.reason??'quantity_band_clipped_or_missing';}
 return result;
}
function patch(src,cx,cy,u,relative,strict=false,refine=false){
 const box=rect(cx,cy,u,relative),w=180,h=relative[3]-relative[1],roi=resize(crop(src,box),w,h),mask=new Uint8Array(w*h);
 for(let i=0;i<mask.length;i++){const r=roi.data[i*3],g=roi.data[i*3+1],b=roi.data[i*3+2];mask[i]=r>110&&r<215&&g>95&&g<195&&b>65&&b<175&&r-g>5;}
 let componentsFound=components(mask,w,h);
 if(refine)componentsFound=componentsFound.map(c=>{const [l,t,r,b]=c.box,rows=[];for(let y=t;y<b;y++){let n=0;for(let x=l;x<r;x++)n+=mask[y*w+x];rows.push(n);}const limit=Math.max(...rows)*.4,runs=[];for(let y=0;y<rows.length;y++){if(rows[y]>=limit){if(!runs.length||y-runs.at(-1).at(-1)>1)runs.push([y]);else runs.at(-1).push(y);}}runs.sort((a,b)=>b.length-a.length);const run=runs[0];return run&&run.length>=7?{...c,box:[l,t+run[0],r,t+run.at(-1)+1],rowProfile:rows}:c;});
 let candidates=componentsFound.filter(c=>c.box[0]<90&&c.box[2]>90&&c.box[2]-c.box[0]>20&&c.box[3]-c.box[1]>6);
 candidates=candidates.map(c=>{const [l,t,r,b]=c.box,cw=r-l,ch=b-t,center=[(l+r)/2,(t+b)/2],aspect=cw/ch,fill=c.area/(cw*ch),cost=Math.abs(center[0]-90)/24+Math.abs(center[1]-(77-relative[1]))/16+Math.abs(Math.log(aspect/3))/2;
 return {...c,width:cw,height:ch,aspect,fill,center,cost};});
 if(strict)candidates=candidates.filter(c=>c.width>=50&&c.width<=140&&c.height>=12&&c.height<=34&&c.aspect>=1.8&&c.aspect<=6&&c.fill>=.25&&Math.abs(c.center[0]-90)<=24);
 candidates.sort(strict?(a,b)=>a.cost-b.cost:(a,b)=>b.area-a.area);
 const top=candidates[0],sourceClipped=box[0]<0||box[1]<0||box[2]>src.w||box[3]>src.h;
 if(!top)return {roi,patch:roi,mask,geometry:{status:'hold',clipped:true,reason:'no_plausible_quantity_pill',searchBox:box,normalizedSize:[w,h],candidates}};
 const [x,y,r,b]=top.box,interior=[x+5,y+1,r-5,b-1],edge=x<=0||r>=w||y<=0||b>=h,ambiguous=strict&&candidates.length>1&&candidates[1].cost-top.cost<.25;
 const transform=([l,t,r,b])=>[box[0]+l/w*(box[2]-box[0]),box[1]+t/h*(box[3]-box[1]),box[0]+r/w*(box[2]-box[0]),box[1]+b/h*(box[3]-box[1])];
 return {roi:crop(roi,interior),patch:roi,mask,geometry:{status:ambiguous?'hold':'candidate',clipped:edge||sourceClipped||ambiguous,reason:ambiguous?'ambiguous_pill_geometry':edge||sourceClipped?'quantity_band_clipped_or_missing':'complete_pill_geometry',searchBox:box,normalizedSize:[w,h],pillBoxNormalized:top.box,interiorNormalized:interior,pillSourceBox:transform(top.box),interiorSourceBox:transform(interior),distancesNormalized:{left:x,top:y,right:w-r,bottom:h-b},candidates}};
}

export function recognizeSlotQuantity(src,center,panel,assets){
 const [cx,cy]=center,u=panel.unit;
 const baseline=finish(quantityROI(src,cx,cy,u),assets);
 if(baseline.status==='recognized')return {...baseline,selection:'preserve_accepted_baseline'};
 const c=finish(patch(src,cx,cy,u,config.C,true),assets),poses=[];
 for(const dy of config.shiftsY)for(const dx of config.shiftsX){const e=quantityROI(src,cx+dx*u,cy+dy*u,u);if(!e.geometry.clipped&&e.geometry.status==='candidate')poses.push({dx,dy,cost:Math.abs(dx)+Math.abs(dy),e});}
 poses.sort((a,b)=>a.cost-b.cost);
 const d=poses.length?finish(poses[0].e,assets):{status:'hold',quantity:null,candidate:null,reason:'no_complete_shifted_pill',digits:[],geometry:{clipped:true}};
 const f=finish(patch(src,cx,cy,u,config.C,true,true),assets);
 if(f.status==='recognized'&&((c.status==='recognized'&&c.quantity===f.quantity)||(d.status==='recognized'&&d.quantity===f.quantity)||(baseline.candidate===f.quantity&&baseline.digits.length>0&&baseline.digits.every(g=>g.accepted))))return {...f,selection:'refined_geometry_with_digit_or_window_agreement'};
 return {status:'hold',quantity:null,candidate:f.candidate,reason:'ROI_methods_disagree_or_hold',digits:f.digits,geometry:f.geometry,selection:'hold'};
}
