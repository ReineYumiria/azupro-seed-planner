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
