export const TALENTS = Object.freeze({ none: 0, I: 0.03, II: 0.05, III: 0.10 });
export function calculateMaturity(baseSeconds, { sowing = 0, watering = 0, growth = 0 } = {}) {
  if (!Number.isFinite(baseSeconds) || baseSeconds <= 0 || baseSeconds > 14400) throw new RangeError('基本成熟時間が範囲外です');
  for (const rate of [sowing, watering]) if (!Object.values(TALENTS).includes(rate)) throw new RangeError('才能短縮率が不正です');
  if (!Number.isFinite(growth) || growth < 0 || growth > 0.99) throw new RangeError('職種補正は0〜99%です');
  return baseSeconds * (1 - sowing) * (1 - watering) * (1 - growth);
}
// 表示だけで丸める。計算結果には適用しない。
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('時間が不正です');
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 3600)}時間${Math.floor(rounded % 3600 / 60)}分${rounded % 60}秒`;
}
