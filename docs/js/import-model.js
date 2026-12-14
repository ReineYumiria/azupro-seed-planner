import {normalizeWarehouse,addSeeds} from './seed-warehouse.js';
import {qualitiesFor} from './master.js';
import {WAREHOUSE_CAPACITY,LIMITS} from './limits.js';
import {createUUID} from './uuid.js';

// Recognition metadata never becomes part of the saved warehouse model.
export function draftFromRecognition(result){
 if(result?.panel?.status!=='candidate'||!Array.isArray(result.slots)||result.slots.length!==WAREHOUSE_CAPACITY)throw new TypeError('種倉庫全体を認識できませんでした。元の倉庫は変更していません。');
 const seen=new Set();
 return result.slots.map((s,index)=>{
  if(s.slot!==index+1||seen.has(s.slot)||!['occupied','empty_candidate'].includes(s.occupancy?.status))throw new TypeError('認識した枠の配置が不正です');
  seen.add(s.slot);
  return {slot:s.slot,used:s.occupancy.status==='occupied',cropId:s.after?.status==='recognized'?s.after.cropId:'',quality:s.quality?.status==='recognized'?`Q${s.quality.quality}`:'',quantity:s.quantity?.status==='recognized'?String(s.quantity.quantity):'',candidate:{cropId:s.after?.candidate??null,quantity:s.quantity?.candidate??null},originalStatus:s.status,corrected:false};
 });
}
export function inspectImportRows(rows,crops,makeId=i=>`import-preview-${i}`){
 if(!Array.isArray(rows)||rows.length!==WAREHOUSE_CAPACITY)throw new TypeError('取り込みは12枠の確認データが必要です');
 let warehouse={slots:[]},total=0;const errors=[],pairs=new Map(),duplicates=[];let used=0;
 rows.forEach((row,index)=>{
  if(row?.slot!==index+1||typeof row.used!=='boolean'){errors.push(`${index+1}枠目の形式が不正です`);return;}
  if(!row.used)return;
  used++;
  const crop=crops.find(c=>c.id===row.cropId);
  if(!crop||!qualitiesFor(crop).includes(row.quality)){errors.push(`${index+1}枠目の作物・品質を確認してください`);return;}
  if(typeof row.quantity!=='string'||!/^[1-9]\d*$/.test(row.quantity)||!Number.isSafeInteger(Number(row.quantity))||Number(row.quantity)>LIMITS.quantity){errors.push(`${index+1}枠目の数量は1〜${LIMITS.quantity}の整数で入力してください`);return;}
  const quantity=Number(row.quantity),key=`${crop.id}:${row.quality}`;
  if(pairs.has(key))duplicates.push({first:pairs.get(key),next:index+1,cropId:crop.id,quality:row.quality});else pairs.set(key,index+1);
  try{warehouse=addSeeds(warehouse,{cropId:crop.id,quality:row.quality,quantity,priority:index},crops,()=>makeId(index));total+=quantity;}
  catch(error){errors.push(`${index+1}枠目：${error.message}`);}
 });
 return {warehouse:errors.length?null:normalizeWarehouse(warehouse,crops),used,totalSeeds:total,partial:errors.length>0,errors,duplicates};
}
export function validatedImport(rows,crops,{ackDuplicates=false,makeId=()=>createUUID()}={}){
 const result=inspectImportRows(rows,crops,makeId);
 if(result.errors.length)throw new RangeError(result.errors.join('。'));
 if(result.duplicates.length&&!ackDuplicates)throw new RangeError('重複した種の合流を確認してください');
 return result;
}
