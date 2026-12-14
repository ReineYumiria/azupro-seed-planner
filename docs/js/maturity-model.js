import {integer,TALENTS,normalizeKnowledgeStage} from './limits.js';
export const LEGACY_MODEL='legacy-v1';
export const REPORT3_MODEL='maturity-report3-v1';
export function wateringSpeedBasisPoints(rating){
 integer(rating,0,100,'水やり職種評価');
 return rating<=20?20*rating:rating<=60?400+15*(rating-20):rating<=70?1000+30*(rating-60):1300+40*(rating-70);
}
export function estimateWateringSpeedBonus(rating){return wateringSpeedBasisPoints(rating)/10_000;}
export function readWateringRating(raw){
 if(typeof raw!=='string'||!/^(?:0|[1-9]\d?|100)$/.test(raw))throw new RangeError('水やり職種評価は0〜100の整数で入力してください');
 return integer(Number(raw),0,100,'水やり職種評価');
}
export function ratingEvidence(rating){
 wateringSpeedBasisPoints(rating);
 return rating===0?'職種補正なし':rating>=21&&rating<=67?'実測範囲内の近似モデル（全整数評価点を実測したものではありません）':rating>=70?'実測範囲外の推定値（外部参考モデル・未検証）':'実測範囲外の推定値';
}
export function report3Ratio({sowing=0,watering=0,knowledgeStage=0,wateringRating,growth}={}){
 if(growth!==undefined)throw new RangeError('新方式に旧職種補正率を混在させることはできません');
 for(const rate of [sowing,watering])if(!Object.values(TALENTS).includes(rate))throw new RangeError('才能短縮率が不正です');
 const h=normalizeKnowledgeStage(knowledgeStage)*5,v=wateringSpeedBasisPoints(wateringRating);
 return {numerator:BigInt(100-Math.round(sowing*100)-h)*BigInt(100-Math.round(watering*100)),denominator:BigInt(10_000+v)};
}
