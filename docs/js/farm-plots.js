import {LIMITS,integer} from './limits.js';
export const FARM_PLOTS_STORAGE_KEY = 'azupro-seed-planner:farm:v1';
export const DEFAULT_PLOT_COUNTS = Object.freeze({normalPlots:4,fertilePlots:0});
// 0/0も編集可能な設定として保持するが、シミュレーターには渡さない。
export function normalizePlotCounts(value){
  if(!value || typeof value!=='object')throw new TypeError('区画設定の形式が不正です');
  const normalPlots=integer(value.normalPlots,0,LIMITS.plots,'通常区画数');
  const fertilePlots=integer(value.fertilePlots,0,LIMITS.plots,'沃土区画数');
  if(normalPlots+fertilePlots>LIMITS.plots)throw new RangeError(`合計区画数は${LIMITS.plots}以下で入力してください`);
  return {normalPlots,fertilePlots};
}
export function totalPlots(value){const counts=normalizePlotCounts(value);return counts.normalPlots+counts.fertilePlots;}
function checkSize(raw){if(typeof raw!=='string'||raw.length>LIMITS.storageCharacters)throw new RangeError('区画保存データが大きすぎるか形式が不正です');}
export function loadPlotCounts(storage){
  const raw=storage.getItem(FARM_PLOTS_STORAGE_KEY);if(raw===null)return {...DEFAULT_PLOT_COUNTS};
  checkSize(raw);const value=JSON.parse(raw);
  if(!value||value.version!==1)throw new TypeError('未対応の区画保存形式です');
  // 単一区画形式は通常へ。新形式が一部だけある場合は推測で補完しない。
  if(!Object.hasOwn(value,'normalPlots')&&!Object.hasOwn(value,'fertilePlots')&&Object.hasOwn(value,'plots')){
    integer(value.plots,1,LIMITS.plots,'旧区画数');
    return {normalPlots:value.plots,fertilePlots:0};
  }
  return normalizePlotCounts(value);
}
export function savePlotCounts(storage,counts){
  const normalized=normalizePlotCounts(counts);
  const raw=JSON.stringify({version:1,...normalized});checkSize(raw);
  storage.setItem(FARM_PLOTS_STORAGE_KEY,raw);
}
