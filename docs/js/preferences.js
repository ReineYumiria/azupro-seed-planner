import {LIMITS,TALENTS,integer,growthBasisPoints,toTimeTicks,normalizeKnowledgeStage,readKnowledgeStage} from './limits.js';
export const PREFERENCES_STORAGE_KEY='azupro-seed-planner:settings:v1';
export const DEFAULT_PREFERENCES=Object.freeze({sowing:'none',watering:'none',growthPercent:0,hours:2,minutes:0,highQuality:false,knowledgeStage:0});
// 区画と倉庫の既存形式は変えず、これまで未保存だった入力を別キーへ保存。
export function normalizePreferences(value){
 if(!value||typeof value!=='object')throw new TypeError('農園設定の形式が不正です');
 const {sowing,watering,growthPercent,hours,minutes,highQuality}=value;
 if(typeof sowing!=='string'||typeof watering!=='string'||!Object.hasOwn(TALENTS,sowing)||!Object.hasOwn(TALENTS,watering))throw new RangeError('才能ランクが不正です');
 if(typeof growthPercent!=='number')throw new TypeError('職種補正率が不正です');
 const points=growthBasisPoints(growthPercent/100);
 integer(hours,0,Math.floor(LIMITS.targetSeconds/3600),'目標の時間');integer(minutes,0,59,'目標の分');toTimeTicks(hours*3600+minutes*60);
 if(typeof highQuality!=='boolean')throw new TypeError('高品質優先が不正です');
 const knowledgeStage=Object.hasOwn(value,'knowledgeStage')?normalizeKnowledgeStage(value.knowledgeStage):0;
 return {sowing,watering,growthPercent:points/100+0,hours:hours+0,minutes:minutes+0,highQuality,knowledgeStage};
}
export function readPreferenceInputs(input){
 const number=(raw,label)=>{if(typeof raw!=='string'||!raw.trim())throw new RangeError(`${label}を入力してください`);return Number(raw);};
 return normalizePreferences({...input,knowledgeStage:readKnowledgeStage(input.knowledgeStage),growthPercent:number(input.growthPercent,'職種補正率'),hours:number(input.hours,'目標の時間'),minutes:number(input.minutes,'目標の分')});
}
function checkSize(raw){if(typeof raw!=='string'||raw.length>LIMITS.storageCharacters)throw new RangeError('農園設定の保存データが大きすぎるか形式が不正です');}
export function loadPreferences(storage){
 const raw=storage.getItem(PREFERENCES_STORAGE_KEY);if(raw===null)return {...DEFAULT_PREFERENCES};
 checkSize(raw);const value=JSON.parse(raw);if(!value||value.version!==1)throw new TypeError('未対応の農園設定保存形式です');
 return normalizePreferences(value);
}
export function savePreferences(storage,value){
 const normalized=normalizePreferences(value),raw=JSON.stringify({version:1,...normalized});checkSize(raw);storage.setItem(PREFERENCES_STORAGE_KEY,raw);
}
