import { TALENTS, LIMITS, integer, growthBasisPoints, TIME_SCALE } from './limits.js';
export { TALENTS } from './limits.js';
export function calculateMaturityTicks(baseSeconds, { sowing = 0, watering = 0, growth = 0 } = {}) {
  integer(baseSeconds, 1, LIMITS.baseSeconds, '基本成熟時間');
  for (const rate of [sowing, watering]) if (!Object.values(TALENTS).includes(rate)) throw new RangeError('才能短縮率が不正です');
  const growthPoints = growthBasisPoints(growth);
  // 元の乗算式を整数比で表現し、二進誤差なしで最寄り1µsへ正規化する。
  const numerator = BigInt(baseSeconds) * BigInt(100 - Math.round(sowing * 100)) * BigInt(100 - Math.round(watering * 100)) * BigInt(10_000 - growthPoints);
  return Number((numerator + 50n) / 100n);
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
