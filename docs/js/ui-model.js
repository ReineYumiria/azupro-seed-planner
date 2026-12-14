import {normalizePlotCounts,totalPlots} from './farm-plots.js';
import {normalizeWarehouse} from './seed-warehouse.js';
import {LIMITS, TALENTS, TIME_SCALE, integer, growthBasisPoints, toTimeTicks, readKnowledgeStage} from './limits.js';
import {calculateMaturityRatio} from './calculator.js';
import {LEGACY_MODEL,REPORT3_MODEL,readWateringRating} from './maturity-model.js';
export function readPlotInputs({normalPlots,fertilePlots}) {
  const parse=(raw,label)=>{if(typeof raw!=='string'||!raw.trim())throw new RangeError(`${label}を入力してください`);return Number(raw);};
  return normalizePlotCounts({normalPlots:parse(normalPlots,'通常区画数'),fertilePlots:parse(fertilePlots,'沃土区画数')});
}
export function readFarmSettings(input) {
  const {plots,sowing,watering,growthPercent,hours,minutes}=input;
  const number = (value,label) => {
    if (typeof value !== 'string' || !value.trim()) throw new RangeError(`${label}を入力してください`);
    const result=Number(value); if(!Number.isFinite(result))throw new RangeError(`${label}が不正です`);return result;
  };
  // 旧単一区画APIも受け入れる。画面と保存は新しい内訳を使う。
  const counts=Object.hasOwn(input,'normalPlots')||Object.hasOwn(input,'fertilePlots')
    ?readPlotInputs(input):{normalPlots:integer(number(plots,'区画数'),1,LIMITS.plots,'区画数'),fertilePlots:0};
  const plotCount=totalPlots(counts);
  if(plotCount===0)throw new RangeError('通常区画または沃土区画を1区画以上入力してください（合計0区画では計算できません）');
  if(!Object.hasOwn(TALENTS,sowing)||!Object.hasOwn(TALENTS,watering))throw new RangeError('才能ランクが不正です');
  const calculationModel=input.calculationModel===undefined?LEGACY_MODEL:input.calculationModel;
  if(![LEGACY_MODEL,REPORT3_MODEL].includes(calculationModel))throw new RangeError('成熟時間の計算方式が不正です');
  const growth=calculationModel===LEGACY_MODEL?parseGrowthPercent(growthPercent):undefined;
  const h=integer(number(hours,'目標の時間'),0,Math.floor(LIMITS.targetSeconds/3600),'目標の時間');
  const m=integer(number(minutes,'目標の分'),0,59,'目標の分');
  const targetSeconds=toTimeTicks(h*3600+m*60)/TIME_SCALE;
  const modifiers={sowing:TALENTS[sowing],watering:TALENTS[watering],...(calculationModel===LEGACY_MODEL?{growth}:{calculationModel,wateringRating:readWateringRating(input.wateringRating)}),knowledgeStage:readKnowledgeStage(input.knowledgeStage)};
  const {numerator,denominator}=calculateMaturityRatio(modifiers);
  // 未取得では旧版の浮動小数点由来の表示丸めも含めて維持する。
  const reductionPercent=calculationModel===LEGACY_MODEL&&modifiers.knowledgeStage===0
    ?(1-(1-modifiers.sowing)*(1-modifiers.watering)*(1-growth))*100
    :Number((denominator-numerator)*100n)/Number(denominator);
  return {...counts,plots:plotCount,modifiers,targetSeconds,reductionPercent};
}
export function editSlot(warehouse,id,patch,crops){
  const next=normalizeWarehouse(warehouse,crops),index=next.slots.findIndex(s=>s.id===id);
  if(index<0)throw new RangeError('枠が見つかりません');
  const original=next.slots[index],updated={...original,...patch,id:original.id,priority:original.priority};
  const target=next.slots.find(s=>s.id!==id&&s.cropId===updated.cropId&&s.quality===updated.quality);
  if(target){target.quantity+=updated.quantity;next.slots.splice(index,1);}else next.slots[index]=updated;
  return normalizeWarehouse(next,crops);
}
export function moveSlot(warehouse,id,toIndex,crops){
  const next=normalizeWarehouse(warehouse,crops);
  integer(toIndex,0,next.slots.length-1,'移動位置');
  next.slots.sort((a,b)=>a.priority-b.priority);
  const from=next.slots.findIndex(s=>s.id===id);if(from<0)throw new RangeError('枠が見つかりません');
  const [slot]=next.slots.splice(from,1);next.slots.splice(toIndex,0,slot);
  next.slots.forEach((s,i)=>{s.priority=i;});return normalizeWarehouse(next,crops);
}
export function iconPath(manifest,cropId,quality,itemType='seed'){
  const exact=manifest.entries.find(e=>e.cropId===cropId&&e.quality===quality&&e.itemType===itemType);
  const base=itemType==='seed'?manifest.seedBases?.find(e=>e.cropId===cropId&&(e.quality==='Q0'?quality==='Q0':/^Q[1-5]$/.test(quality))):null;
  const entry=exact?.status==='registered'?exact:base;
  if(!entry||entry.status!=='registered'||!entry.filename||!/^[^/\\]+\.png$/i.test(entry.filename))return null;
  return `assets/icons/${encodeURIComponent(entry.filename)}`;
}

// 表示順は作物の安定IDに付随する情報。保存された手動順位とは独立。
export function cropsInBagOrder(crops){
  const seen=new Set();
  for(const crop of crops)if(crop.bagOrder!==undefined){
    integer(crop.bagOrder,1,LIMITS.masterEntries,'バッグ表示順');
    if(seen.has(crop.bagOrder))throw new RangeError('バッグ表示順が重複しています');seen.add(crop.bagOrder);
  }
  return [...crops].sort((a,b)=>(a.bagOrder??Infinity)-(b.bagOrder??Infinity));
}
export function parseGrowthPercent(raw){
  if(typeof raw!=='string'||!raw.trim())throw new RangeError('職種補正率を入力してください');
  const rate=Number(raw)/100;growthBasisPoints(rate);return rate;
}
export function stepGrowthPercent(raw,direction){
  if(direction!==1&&direction!==-1)throw new RangeError('補正率の増減方向が不正です');
  const points=growthBasisPoints(parseGrowthPercent(raw));
  return String(Math.min(LIMITS.growthBasisPoints,Math.max(0,points+direction*100))/100);
}
export function startupSummary(result,plots){
  integer(plots,1,LIMITS.plots,'合計区画数');
  const activePlots=result.timeline[0].activePlots;
  return {activePlots,totalPlots:plots,utilizationPercent:activePlots/plots*100,emptyPlots:plots-activePlots,missingSeeds:Math.max(0,plots-result.totalSeeds)};
}
