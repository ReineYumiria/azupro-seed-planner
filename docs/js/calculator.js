import { TALENTS, LIMITS, integer, growthBasisPoints, TIME_SCALE, KNOWLEDGE_STAGES, normalizeKnowledgeStage } from './limits.js';
import {LEGACY_MODEL,REPORT3_MODEL,report3Ratio} from './maturity-model.js';
export { TALENTS } from './limits.js';
export function calculateMaturityRatio(modifiers = {}) {
  const {calculationModel=LEGACY_MODEL}=modifiers;
  if(calculationModel===REPORT3_MODEL)return report3Ratio(modifiers);
  if(calculationModel!==LEGACY_MODEL||Object.hasOwn(modifiers,'wateringRating'))throw new RangeError('成熟時間の計算方式が不正です');
  const {sowing=0,watering=0,growth=0,knowledgeStage=0}=modifiers;
  for (const rate of [sowing, watering]) if (!Object.values(TALENTS).includes(rate)) throw new RangeError('才能短縮率が不正です');
  const growthPoints = growthBasisPoints(growth);
  const knowledge=KNOWLEDGE_STAGES[normalizeKnowledgeStage(knowledgeStage)];
  const numerator=BigInt(100-Math.round(sowing*100))*BigInt(100-Math.round(watering*100))*BigInt(10_000-growthPoints)*BigInt(knowledge.basisPoints);
  return {numerator,denominator:1_000_000_000_000n};
}
export function calculateMaturityTicks(baseSeconds, modifiers = {}) {
  integer(baseSeconds, 1, LIMITS.baseSeconds, '基本成熟時間');
  const {numerator,denominator}=calculateMaturityRatio(modifiers);
  // 全因子を掛けた後に一度だけ最寄り1µsへ正規化（半分切上げ）。
  return Number((BigInt(baseSeconds)*BigInt(TIME_SCALE)*numerator+denominator/2n)/denominator);
}
export function calculateMaturity(baseSeconds, modifiers = {}) {
  return calculateMaturityTicks(baseSeconds, modifiers) / TIME_SCALE;
}
// 表示の秒丸めは内部計算へ適用しない。
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('時間が不正です');
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 3600)}時間${Math.floor(rounded % 3600 / 60)}分${rounded % 60}秒`;
}
