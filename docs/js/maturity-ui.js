import {loadMaturitySettings,saveMaturitySettings,legacySettings,MATURITY_STORAGE_KEY} from './maturity-settings.js';
import {PREFERENCES_STORAGE_KEY,readPreferenceInputs} from './preferences.js';
import {LEGACY_MODEL,REPORT3_MODEL,readWateringRating,estimateWateringSpeedBonus,ratingEvidence} from './maturity-model.js';
import {calculateMaturity,formatDuration} from './calculator.js';
import {readFarmSettings} from './ui-model.js';
import {KNOWLEDGE_STAGES} from './limits.js';

export function initMaturitySettings({onApplied}){
 const $=id=>document.getElementById(id);let loaded,blocked=false,external=false;
 const status=(text,error=false)=>{const el=$('preferences-save-status');el.textContent=text;el.hidden=false;el.classList.toggle('error',error);};
 try{loaded=loadMaturitySettings(window.localStorage);}
 catch{blocked=true;loaded={value:legacySettings(),source:null};status('農園設定の保存データを読み込めませんでした。元の保存値を保護し、この画面内だけで旧方式を利用します。',true);}
 // A genuinely new document receives a durable model identity before warehouse edits.
 if(!blocked&&loaded.source.v2===null&&loaded.source.v1===null&&loaded.value.calculationModel===REPORT3_MODEL){
  try{loaded=saveMaturitySettings(window.localStorage,loaded.value,loaded.source);}
  catch{loaded={value:legacySettings(),source:loaded.source};status('新規の農園設定を保存できませんでした。旧方式で表示しています。保存可能になったら職種評価を適用してください。',true);}
 }
 function readCommon(){
  const value=readPreferenceInputs({sowing:$('sowing').value,watering:$('watering').value,knowledgeStage:$('knowledge-stage').value,growthPercent:String(loaded.value.legacy?.growthPercent??0),hours:$('target-hours').value,minutes:$('target-minutes').value,highQuality:$('high-quality').checked});
  const {growthPercent,...common}=value;return common;
 }
 function notes(){
  const isNew=loaded.value.calculationModel===REPORT3_MODEL;
  $('calculation-model').textContent=blocked?(external?`${isNew?'第三報式':'旧方式'}（別タブ更新・再読み込み待ち）`:'保存データ保護中・画面内の旧方式'):isNew?'第三報の推奨近似式':'旧方式（旧設定を保持）';
  $('maturity-formula').textContent=isNew?'第三報式：基本時間 ×（1−種まき才能−心得）×（1−水やり才能）÷（1＋推定内部成長速度）。非公式の推奨近似式です。':'旧方式：基本時間 ×（1−種まき才能）×（1−水やり才能）×（1−旧職種補正率）×心得係数。従来の計算結果を保持しています。';
  $('knowledge-note').textContent=isNew?'重複効果は未検証。農具の改良Ⅰ・Ⅱを合計10%として推定計算します。':'農具の改良Ⅱは未検証です。Ⅰ・Ⅱの効果がそれぞれ乗算されると仮定して計算しています。';
  $('knowledge-stage').options[2].textContent=isNew?'農具の改良Ⅰ・Ⅱ（推定10%）':KNOWLEDGE_STAGES[2].label;
  $('legacy-return-preview').hidden=!isNew||loaded.value.legacy===null;
  if(isNew&&loaded.value.legacy){const c=loaded.value.common,rates={none:0,I:.03,II:.05,III:.1};$('legacy-return-preview').textContent=`旧方式へ戻す場合の金麦1個：${formatDuration(calculateMaturity(900,{sowing:rates[c.sowing],watering:rates[c.watering],knowledgeStage:c.knowledgeStage,growth:loaded.value.legacy.growthPercent/100}))}（現在の確定設定）。`;}
  if(isNew){try{const x=readWateringRating($('watering-rating').value);$('watering-speed').textContent=`+${(estimateWateringSpeedBonus(x)*100).toFixed(2)}%`;$('rating-evidence').textContent=ratingEvidence(x);$('watering-rating').setAttribute('aria-invalid','false');}
   catch{$('watering-rating').setAttribute('aria-invalid','true');$('watering-speed').textContent='—';$('rating-evidence').textContent='0〜100の整数を入力してください。最後に確定した結果を保持しています。';}}
 }
 function render(){
  const {value}=loaded,common=value.common,isNew=value.calculationModel===REPORT3_MODEL;
  for(const [id,key]of [['sowing','sowing'],['watering','watering'],['knowledge-stage','knowledgeStage'],['target-hours','hours'],['target-minutes','minutes']])$(id).value=String(common[key]);
  $('high-quality').checked=common.highQuality;$('growth').value=String(value.legacy?.growthPercent??0);$('watering-rating').value=String(value.wateringRating??0);
  $('legacy-growth-field').hidden=isNew;$('growth-help').hidden=isNew;$('rating-field').hidden=!isNew;
  $('growth').disabled=isNew;$('watering-rating').disabled=!isNew;
  $('maturity-migration').hidden=isNew;$('maturity-apply').disabled=blocked;$('maturity-return').hidden=!isNew||value.legacy===null;$('maturity-return').disabled=blocked;
  $('maturity-return').textContent=`旧方式へ戻す（旧補正率${value.legacy?.growthPercent??0}%）`;
  notes();
 }
 function commit(value){
  if(blocked)throw new Error('保存データを保護しているため、計算方式は変更できません。再読み込みしてください');
  loaded=saveMaturitySettings(window.localStorage,value,loaded.source);render();status('補正・目標時間・高品質優先設定を保存しました。');
 }
 function persist(){
  if(blocked){if(external)render();return false;}
  let next;
  try{const common=readCommon();next={...loaded.value,common};
   if(next.calculationModel===REPORT3_MODEL)next.wateringRating=readWateringRating($('watering-rating').value);
   else {const p=readPreferenceInputs({...common,knowledgeStage:$('knowledge-stage').value,growthPercent:$('growth').value,hours:$('target-hours').value,minutes:$('target-minutes').value});next.legacy={growthPercent:p.growthPercent};}
  }catch{notes();return false;}
  try{commit(next);return true;}
  catch(error){render();status(`農園設定を保存できませんでした。最後に確定した設定と計算方式へ戻しました。${error.message}`,true);return false;}
 }
 function farmInput(value){return {normalPlots:$('normal-plots').value,fertilePlots:$('fertile-plots').value,...value.common,knowledgeStage:String(value.common.knowledgeStage),hours:String(value.common.hours),minutes:String(value.common.minutes),growthPercent:String(value.legacy?.growthPercent??0),calculationModel:value.calculationModel,wateringRating:String(value.wateringRating)};}
 function preview(){
  try{const common=readCommon(),rating=readWateringRating($('migration-rating').value),old={sowing:{none:0,I:.03,II:.05,III:.1}[common.sowing],watering:{none:0,I:.03,II:.05,III:.1}[common.watering],knowledgeStage:common.knowledgeStage};
   const before=calculateMaturity(900,{...old,growth:loaded.value.legacy.growthPercent/100}),after=calculateMaturity(900,{...old,calculationModel:REPORT3_MODEL,wateringRating:rating});
   $('migration-preview').textContent=`金麦1個の例：旧 ${formatDuration(before)} → 新 ${formatDuration(after)}。推定内部成長速度 +${(estimateWateringSpeedBonus(rating)*100).toFixed(2)}%。心得Ⅱは旧方式と計算仮説が異なります。`;
  }catch{$('migration-preview').textContent='実際の職種評価を入力してから適用してください。旧補正率からは逆算しません。';}
 }
 for(const event of ['input','change'])$('migration-rating').addEventListener(event,e=>{e.stopPropagation();preview();});
 $('maturity-apply').addEventListener('click',()=>{
  try{const next={...loaded.value,calculationModel:REPORT3_MODEL,common:readCommon(),wateringRating:readWateringRating($('migration-rating').value)};readFarmSettings(farmInput(next));commit(next);$('maturity-migration').open=false;onApplied();}
  catch(error){render();status(`新方式は適用していません。${error.message}`,true);}
 });
 $('maturity-return').addEventListener('click',()=>{
  try{const next={...loaded.value,calculationModel:LEGACY_MODEL,wateringRating:null,common:readCommon()};readFarmSettings(farmInput(next));commit(next);$('migration-rating').value='';preview();onApplied();}
  catch(error){render();status(`旧方式は適用していません。${error.message}`,true);}
 });
 window.addEventListener('storage',event=>{let storage;try{storage=window.localStorage;}catch{return;}if(event.storageArea===storage&&[null,MATURITY_STORAGE_KEY,PREFERENCES_STORAGE_KEY].includes(event.key)){blocked=true;external=true;render();status('別のタブで農園設定が変更されました。設定の保存を止めています。再読み込みしてください。',true);}});
 render();preview();
 return {persist,notes,get calculationModel(){return loaded.value.calculationModel;}};
}
