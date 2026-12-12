// 製品の固定容量と、処理・精度を守る安全上限を区別する。
export const WAREHOUSE_CAPACITY = 12;
export const TIME_SCALE = 1_000_000;
export const LIMITS = Object.freeze({
  quantity: 1_000_000_000, plots: 1000, priority: 1_000_000,
  idLength: 128, nameLength: 256, masterEntries: 10_000,
  baseSeconds: 31_536_000, growthBasisPoints: 9900,
  storageCharacters: 100_000, targetSeconds: Number.MAX_SAFE_INTEGER / TIME_SCALE,
});
export const TALENTS = Object.freeze({ none: 0, I: 0.03, II: 0.05, III: 0.10 });
// ⅡはⅠ取得込みの暫定累積係数。将来の研究確定時も保存する段階IDは維持する。
export const KNOWLEDGE_STAGES = Object.freeze([
  Object.freeze({label:'未取得（0%）',basisPoints:10000,provisional:false}),
  Object.freeze({label:'農具の改良Ⅰ（5%）',basisPoints:9500,provisional:false}),
  Object.freeze({label:'農具の改良Ⅱ（仮）',basisPoints:9025,provisional:true}),
]);
export function normalizeKnowledgeStage(value) {
  return integer(value,0,KNOWLEDGE_STAGES.length-1,'心得の取得段階')+0;
}
export function readKnowledgeStage(raw) {
  // 未指定の旧呼び出しだけを補完。nullや空文字を0に変換しない。
  if(raw===undefined)return 0;
  if(typeof raw!=='string'||!KNOWLEDGE_STAGES.some((_,i)=>String(i)===raw))throw new RangeError('心得の取得段階が不正です');
  return normalizeKnowledgeStage(Number(raw));
}
export function integer(value, min, max, label = '入力') {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError(`${label}は${min}〜${max}の整数です`);
  return value;
}
export function toTimeTicks(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > LIMITS.targetSeconds) throw new RangeError('時間が安全な精度範囲外です');
  return integer(Math.round(seconds * TIME_SCALE), 0, Number.MAX_SAFE_INTEGER, '内部時刻');
}
export function growthBasisPoints(rate) {
  if (!Number.isFinite(rate) || rate < 0 || rate > LIMITS.growthBasisPoints / 10_000) throw new RangeError('職種補正は0〜99%です');
  const scaled = rate * 10_000;
  // 0.01%刻み。二進浮動小数点表現だけに由来する誤差を許容する。
  if (Math.abs(scaled - Math.round(scaled)) > 1e-9) throw new RangeError('職種補正の入力精度は0.01%刻みです');
  return Math.round(scaled);
}
