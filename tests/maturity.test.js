import test from 'node:test';import assert from 'node:assert/strict';
import {wateringSpeedBasisPoints,estimateWateringSpeedBonus,readWateringRating,ratingEvidence,REPORT3_MODEL,LEGACY_MODEL} from '../docs/js/maturity-model.js';
import {calculateMaturityTicks,calculateMaturity,formatDuration} from '../docs/js/calculator.js';
import {readFarmSettings} from '../docs/js/ui-model.js';
import {newSettings,legacySettings,normalizeMaturitySettings,loadMaturitySettings,saveMaturitySettings,MATURITY_STORAGE_KEY} from '../docs/js/maturity-settings.js';
const oldKey='azupro-seed-planner:settings:v1';
const old={version:1,sowing:'III',watering:'II',knowledgeStage:2,growthPercent:8.25,hours:4,minutes:30,highQuality:true};
function store(entries={}){const data=new Map(Object.entries(entries)),writes=[];return {data,writes,getItem:k=>data.get(k)??null,setItem(k,v){writes.push(k);data.set(k,v);}};}
test('職種評価の基準値と全整数点の単調性',()=>{
 for(const [x,b]of [[0,0],[19,380],[20,400],[21,415],[27,505],[38,670],[46,790],[48,820],[49,835],[50,850],[55,925],[59,985],[60,1000],[61,1030],[62,1060],[63,1090],[64,1120],[67,1210],[69,1270],[70,1300],[71,1340],[80,1700],[90,2100],[100,2500]])assert.equal(wateringSpeedBasisPoints(x),b);
 for(let x=1;x<=100;x++)assert.ok(estimateWateringSpeedBonus(x)>estimateWateringSpeedBonus(x-1));
});
test('評価入力を丸めたり推測したりせず拒否する',()=>{
 for(const bad of ['', ' ', '01','-0','-1','101','1.5','6e1','+63',' 63','６３','Infinity',null,63])assert.throws(()=>readWateringRating(bad));
 for(const bad of [null,undefined,'63',false,-1,101,.5,NaN,Infinity])assert.throws(()=>wateringSpeedBasisPoints(bad));
 assert.equal(readWateringRating('63'),63);
});
test('第三報の基準時間・最終1µs丸め・表示を分離する',()=>{
 assert.equal(calculateMaturityTicks(900,{calculationModel:REPORT3_MODEL,wateringRating:63,sowing:.1,watering:.1,knowledgeStage:1}),620829576);
 assert.equal(calculateMaturityTicks(3600,{calculationModel:REPORT3_MODEL,wateringRating:60,sowing:.1,knowledgeStage:1}),2781818182);
 assert.equal(formatDuration(620.829576),'0時間10分21秒');
});
test('旧心得IIと新しい推定加算を区別し、既定APIは旧結果を保つ',()=>{
 assert.equal(calculateMaturity(900,{knowledgeStage:2}),812.25);
 assert.equal(calculateMaturity(900,{calculationModel:LEGACY_MODEL,knowledgeStage:2}),812.25);
 assert.equal(calculateMaturity(900,{calculationModel:REPORT3_MODEL,wateringRating:0,knowledgeStage:2}),810);
 for(const modifiers of [{calculationModel:'unknown'},{calculationModel:null},{wateringRating:63},{calculationModel:REPORT3_MODEL,wateringRating:63,growth:.08}])assert.throws(()=>calculateMaturity(900,modifiers));
});
test('UI読取と共通計算関数が新方式の同じ整数比を使用する',()=>{
 const s=readFarmSettings({normalPlots:'4',fertilePlots:'0',sowing:'III',watering:'III',knowledgeStage:'1',calculationModel:REPORT3_MODEL,wateringRating:'63',hours:'2',minutes:'0'});
 assert.equal(calculateMaturityTicks(900,s.modifiers),620829576);assert.equal('growth'in s.modifiers,false);assert.ok(s.reductionPercent>31);
});
test('推定範囲と基準0を区別する',()=>{assert.match(ratingEvidence(0),/補正なし/);assert.match(ratingEvidence(21),/範囲内/);assert.match(ratingEvidence(20),/範囲外/);assert.match(ratingEvidence(68),/範囲外/);assert.match(ratingEvidence(70),/未検証/);});
test('新規と残存旧データを判別し、読込だけで移行しない',()=>{
 const a=store();assert.equal(loadMaturitySettings(a).value.calculationModel,REPORT3_MODEL);assert.deepEqual(a.writes,[]);
 for(const k of ['azupro-seed-planner:v1','azupro-seed-planner:farm:v1']){const s=store({[k]:'{broken'});assert.equal(loadMaturitySettings(s).value.calculationModel,LEGACY_MODEL);assert.deepEqual(s.writes,[]);}
});
test('旧8.25%と全設定を保持し、明示移行はv2の単一書込だけ',()=>{
 const raw=JSON.stringify(old,null,2),s=store({[oldKey]:raw,'azupro-seed-planner:v1':'warehouse','azupro-seed-planner:farm:v1':'farm'}),loaded=loadMaturitySettings(s);
 assert.equal(loaded.value.calculationModel,LEGACY_MODEL);assert.equal(loaded.value.legacy.growthPercent,8.25);assert.equal(loaded.value.wateringRating,null);
 const next={...loaded.value,calculationModel:REPORT3_MODEL,wateringRating:63},saved=saveMaturitySettings(s,next,loaded.source);
 assert.deepEqual(s.writes,[MATURITY_STORAGE_KEY]);assert.equal(s.getItem(oldKey),raw);assert.equal(s.getItem('azupro-seed-planner:v1'),'warehouse');assert.equal(s.getItem('azupro-seed-planner:farm:v1'),'farm');assert.equal(saved.value.migration.originalV1Raw,raw);assert.deepEqual(saved.value.common,loaded.value.common);
 assert.deepEqual(loadMaturitySettings(s),saved);saveMaturitySettings(s,saved.value,saved.source);assert.equal(s.writes.length,1);
});
test('旧設定を欠損値や不正v2で無断上書きしない',()=>{
 for(const raw of ['{broken',JSON.stringify({...newSettings(),version:3}),JSON.stringify({...newSettings(),wateringRating:100.5}),JSON.stringify({...newSettings(),common:{}})]){
  const s=store({[MATURITY_STORAGE_KEY]:raw,[oldKey]:JSON.stringify(old)});assert.throws(()=>loadMaturitySettings(s));assert.equal(s.getItem(MATURITY_STORAGE_KEY),raw);assert.deepEqual(s.writes,[]);
 }
 const bad=store({[oldKey]:'{broken'});assert.throws(()=>loadMaturitySettings(bad));assert.deepEqual(bad.writes,[]);
});
test('移行失敗・容量不足は旧原本と未適用モードを保全する',()=>{
 const raw=JSON.stringify(old),s=store({[oldKey]:raw}),loaded=loadMaturitySettings(s);s.setItem=()=>{throw new Error('quota');};
 assert.throws(()=>saveMaturitySettings(s,{...loaded.value,calculationModel:REPORT3_MODEL,wateringRating:63},loaded.source));assert.equal(loaded.value.calculationModel,LEGACY_MODEL);assert.equal(s.getItem(MATURITY_STORAGE_KEY),null);assert.equal(s.getItem(oldKey),raw);
});
test('保存スキーマ・評価値の不正と別タブ競合を拒否する',()=>{
 const s=store({[oldKey]:JSON.stringify(old)}),loaded=loadMaturitySettings(s);s.data.set(MATURITY_STORAGE_KEY,JSON.stringify(newSettings()));assert.throws(()=>saveMaturitySettings(s,loaded.value,loaded.source));assert.deepEqual(s.writes,[]);
 for(const v of [{...newSettings(),wateringRating:'63'},{...legacySettings(old),wateringRating:63},{...newSettings(),legacy:null,migration:{source:'settings:v1',originalV1Raw:'{}'}}])assert.throws(()=>normalizeMaturitySettings(v));
});
test('旧方式へ戻しても現在の共通設定と元v1原文を保持する',()=>{
 const raw=JSON.stringify(old),s=store({[oldKey]:raw}),loaded=loadMaturitySettings(s),newer=saveMaturitySettings(s,{...loaded.value,calculationModel:REPORT3_MODEL,wateringRating:63},loaded.source);
 const back=saveMaturitySettings(s,{...newer.value,calculationModel:LEGACY_MODEL,wateringRating:null,common:{...newer.value.common,knowledgeStage:1}},newer.source);
 assert.equal(back.value.common.knowledgeStage,1);assert.equal(back.value.legacy.growthPercent,8.25);assert.equal(back.value.migration.originalV1Raw,raw);assert.equal(s.getItem(oldKey),raw);
});
