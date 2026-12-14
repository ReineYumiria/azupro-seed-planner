import {DEFAULT_PREFERENCES,normalizePreferences,PREFERENCES_STORAGE_KEY} from './preferences.js';
import {LIMITS} from './limits.js';
import {LEGACY_MODEL,REPORT3_MODEL,wateringSpeedBasisPoints,readWateringRating} from './maturity-model.js';
export const MATURITY_STORAGE_KEY='azupro-seed-planner:settings:v2';
const commonKeys=['sowing','watering','knowledgeStage','hours','minutes','highQuality'];
function checkSize(raw){if(typeof raw!=='string'||raw.length>LIMITS.storageCharacters)throw new RangeError('農園設定の保存データが大きすぎるか形式が不正です');}
function commonOf(preferences){return Object.fromEntries(commonKeys.map(k=>[k,preferences[k]]));}
function parseV1(raw){checkSize(raw);const value=JSON.parse(raw);if(!value||value.version!==1)throw new TypeError('未対応の旧農園設定です');return normalizePreferences(value);}
export function legacySettings(preferences=DEFAULT_PREFERENCES,originalV1Raw=null){
 const p=normalizePreferences(preferences);
 return {version:2,calculationModel:LEGACY_MODEL,common:commonOf(p),legacy:{growthPercent:p.growthPercent},wateringRating:null,migration:{source:originalV1Raw===null?'existing-data':'settings:v1',originalV1Raw}};
}
export function newSettings(){return {version:2,calculationModel:REPORT3_MODEL,common:commonOf(DEFAULT_PREFERENCES),legacy:null,wateringRating:0,migration:null};}
export function normalizeMaturitySettings(value){
 if(!value||typeof value!=='object'||value.version!==2||![LEGACY_MODEL,REPORT3_MODEL].includes(value.calculationModel))throw new TypeError('未対応の成熟時間設定形式です');
 if(!value.common||!commonKeys.every(k=>Object.hasOwn(value.common,k)))throw new TypeError('農園の共通設定が不足しています');
 let legacy=null;
 if(value.legacy!==null){if(!value.legacy||!Object.hasOwn(value.legacy,'growthPercent'))throw new TypeError('旧職種補正率が不足しています');const p=normalizePreferences({...value.common,growthPercent:value.legacy.growthPercent});legacy={growthPercent:p.growthPercent};}
 const common=commonOf(normalizePreferences({...value.common,growthPercent:legacy?.growthPercent??0}));
 if(value.calculationModel===LEGACY_MODEL){if(!legacy||value.wateringRating!==null)throw new TypeError('旧方式の設定が不正です');}
 else wateringSpeedBasisPoints(value.wateringRating);
 let migration=null;
 if(value.migration!==null){const m=value.migration;if(!m||!['settings:v1','existing-data'].includes(m.source))throw new TypeError('設定の移行記録が不正です');
  if(m.source==='settings:v1'){parseV1(m.originalV1Raw);}else if(m.originalV1Raw!==null)throw new TypeError('旧設定原本が不正です');
  migration={source:m.source,originalV1Raw:m.originalV1Raw};
 }
 if(legacy===null&&migration!==null)throw new TypeError('旧設定の保全情報が不足しています');
 return {version:2,calculationModel:value.calculationModel,common,legacy,wateringRating:value.wateringRating,migration};
}
function snapshot(storage){return {v2:storage.getItem(MATURITY_STORAGE_KEY),v1:storage.getItem(PREFERENCES_STORAGE_KEY)};}
// The legacy model remains a readable persistence format until a real rating is supplied.
export function prepareUnifiedSettings(value,common,rawRating){
 const current=normalizeMaturitySettings(value);
 if(rawRating===''&&current.calculationModel===LEGACY_MODEL)return normalizeMaturitySettings({...current,common});
 return normalizeMaturitySettings({...current,common,calculationModel:REPORT3_MODEL,wateringRating:readWateringRating(rawRating)});
}
export function loadMaturitySettings(storage){
 const source=snapshot(storage);let value;
 if(source.v2!==null){checkSize(source.v2);value=normalizeMaturitySettings(JSON.parse(source.v2));}
 else if(source.v1!==null)value=legacySettings(parseV1(source.v1),source.v1);
 else {
  const exists=storage.getItem('azupro-seed-planner:v1')!==null||storage.getItem('azupro-seed-planner:farm:v1')!==null;
  value=exists?legacySettings():newSettings();
 }
 return {value,source};
}
export function saveMaturitySettings(storage,value,expected){
 const normalized=normalizeMaturitySettings(value),raw=JSON.stringify(normalized);checkSize(raw);
 const current=snapshot(storage);
 if(!expected||current.v2!==expected.v2||current.v1!==expected.v1)throw new Error('別のタブで農園設定が変更されました。再読み込みしてください');
 if(raw!==current.v2)storage.setItem(MATURITY_STORAGE_KEY,raw);
 return {value:normalized,source:{v2:raw,v1:current.v1}};
}
