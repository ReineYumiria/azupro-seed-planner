import {loadMaturitySettings,saveMaturitySettings,legacySettings,prepareUnifiedSettings,MATURITY_STORAGE_KEY} from './maturity-settings.js';
import {PREFERENCES_STORAGE_KEY,readPreferenceInputs} from './preferences.js';
import {LEGACY_MODEL,REPORT3_MODEL,readWateringRating,estimateWateringSpeedBonus,ratingEvidence} from './maturity-model.js';

export function initMaturitySettings(){
 const $=id=>document.getElementById(id);let loaded,blocked=false,external=false;
 const status=(text,error=false)=>{const el=$('preferences-save-status');el.textContent=text;el.hidden=false;el.classList.toggle('error',error);};
 try{loaded=loadMaturitySettings(window.localStorage);}
 catch{blocked=true;loaded={value:legacySettings(),source:null};status('農園設定を読み込めませんでした。元の保存値を保護し、この画面内だけで入力できます。再読み込みしてください。',true);}
 if(!blocked&&loaded.source.v2===null&&loaded.source.v1===null&&loaded.value.calculationModel===REPORT3_MODEL){
  try{loaded=saveMaturitySettings(window.localStorage,loaded.value,loaded.source);}
  catch{status('農園設定を保存できませんでした。現在の設定は未保存です。保存可能になってから入力し直してください。',true);}
 }
 function readCommon(){
  const {growthPercent,...common}=readPreferenceInputs({sowing:$('sowing').value,watering:$('watering').value,knowledgeStage:$('knowledge-stage').value,growthPercent:'0',hours:$('target-hours').value,minutes:$('target-minutes').value,highQuality:$('high-quality').checked});
  return common;
 }
 function notes(){
  const pending=loaded.value.calculationModel===LEGACY_MODEL;
  $('knowledge-stage').options[2].textContent='農具の改良Ⅰ・Ⅱ（推定10%）';
  $('calculation-model').textContent=blocked?(external?'第三報式（別タブ更新・再読み込み待ち）':'第三報式（保存データ保護中）'):pending?'第三報式（職種評価の入力待ち）':'第三報の推奨近似式';
  $('rating-entry-help').hidden=!pending;
  try{const x=readWateringRating($('watering-rating').value);$('watering-speed').textContent=`+${(estimateWateringSpeedBonus(x)*100).toFixed(2)}%`;$('rating-evidence').textContent=ratingEvidence(x);$('watering-rating').setAttribute('aria-invalid','false');}
  catch{$('watering-rating').setAttribute('aria-invalid','true');$('watering-speed').textContent='—';$('rating-evidence').textContent=pending?'実際の水やり職種評価を入力してください。入力するまで時間計算を保留します。':'0〜100の整数を入力してください。最後に確定した結果を保持しています。';}
 }
 function render(){
  const {value}=loaded,common=value.common;
  for(const [id,key]of [['sowing','sowing'],['watering','watering'],['knowledge-stage','knowledgeStage'],['target-hours','hours'],['target-minutes','minutes']])$(id).value=String(common[key]);
  $('high-quality').checked=common.highQuality;$('watering-rating').value=value.wateringRating===null?'':String(value.wateringRating);notes();
 }
 function persist(){
  if(blocked){if(external)render();return false;}
  let next;
  try{next=prepareUnifiedSettings(loaded.value,readCommon(),$('watering-rating').value);}
  catch{notes();return false;}
  try{loaded=saveMaturitySettings(window.localStorage,next,loaded.source);render();status(loaded.value.calculationModel===LEGACY_MODEL?'他の農園設定を保存しました。水やり職種評価を再入力してください。':'補正・目標時間・高品質優先設定を保存しました。');return true;}
  catch(error){render();status(`農園設定を保存できませんでした。最後に確定した設定へ戻しました。${error.message}`,true);return false;}
 }
 window.addEventListener('storage',event=>{let storage;try{storage=window.localStorage;}catch{return;}if(event.storageArea===storage&&[null,MATURITY_STORAGE_KEY,PREFERENCES_STORAGE_KEY].includes(event.key)){blocked=true;external=true;render();status('別のタブで農園設定が変更されました。設定の保存を止めています。再読み込みしてください。',true);}});
 render();
 return {persist,notes,get calculationModel(){return REPORT3_MODEL;}};
}
