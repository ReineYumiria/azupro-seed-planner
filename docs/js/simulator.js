import { calculateMaturity } from './calculator.js';
import { validateWarehouse, orderSlots, integer, LIMITS } from './seed-warehouse.js';
// マイクロ秒単位の整数時刻。同時刻と境界の比較を安定させる。
const SCALE = 1_000_000;
export function simulate({ warehouse, crops, plots, modifiers = {}, highQuality = false, targetSeconds = 0 }) {
  const { overCapacity } = validateWarehouse(warehouse, crops);
  integer(plots, 1, LIMITS.plots, '区画数');
  if (typeof highQuality !== 'boolean') throw new TypeError('品質優先は真偽値です');
  if (!Number.isFinite(targetSeconds) || targetSeconds < 0 || targetSeconds > 1e12) throw new RangeError('目標時間が範囲外です');
  const durations = Object.fromEntries(crops.map(c => [c.id, calculateMaturity(c.baseSeconds, modifiers)]));
  const end = Array(plots).fill(0);
  let totalSeeds = 0, exhaustion = 0;
  for (const slot of orderSlots(warehouse.slots, highQuality)) {
    const duration = Math.round(durations[slot.cropId] * SCALE);
    const quantity = slot.quantity;
    // 各区画の次回播種時刻は等差数列。quantity番目のイベント時刻を二分探索。
    let low = Math.min(...end), high = Math.min(Number.MAX_SAFE_INTEGER - duration, Math.max(...end) + Math.ceil(quantity / plots) * duration);

    const countThrough = time => end.reduce((sum, start) => sum + (time < start ? 0 : Math.floor((time - start) / duration) + 1), 0);
    if (countThrough(high) < quantity) throw new RangeError('総計算時間が安全な精度範囲を超えます');
    while (low < high) {
      const middle = low + Math.floor((high - low) / 2);
      if (countThrough(middle) >= quantity) high = middle; else low = middle + 1;
    }
    const counts = end.map(start => low <= start ? 0 : Math.floor((low - 1 - start) / duration) + 1);
    let remaining = quantity - counts.reduce((a, b) => a + b, 0);
    for (let plot = 0; plot < plots; plot++) {
      if (remaining && end[plot] + counts[plot] * duration === low) { counts[plot]++; remaining--; }
      end[plot] += counts[plot] * duration;
    }
    exhaustion = low;
    totalSeeds += quantity;
  }
  const finalMaturitySeconds = end.map(t => t / SCALE);
  const totalPlotSeconds = finalMaturitySeconds.reduce((a, b) => a + b, 0);
  const fullTicks = Math.min(...end), completeTicks = Math.max(...end);
  const targetTicks = Math.round(targetSeconds * SCALE);
  const activePlots = end.filter(t => t > targetTicks).length;
  const timeline = [{ seconds: 0, activePlots: end.filter(t => t > 0).length }];
  for (const time of [...new Set(end.filter(t => t > 0))].sort((a,b) => a-b)) timeline.push({ seconds: time / SCALE, activePlots: end.filter(t => t > time).length });
  return { totalSeeds, durations, totalPlotSeconds, averageSeconds: totalPlotSeconds / plots,
    fullOperationSeconds: fullTicks / SCALE, exhaustionSeconds: exhaustion / SCALE,
    completionSeconds: completeTicks / SCALE, finalMaturitySeconds, timeline, overCapacity,
    target: { seconds: targetSeconds, activePlots, meetsFullDuration: fullTicks >= targetTicks,
      status: fullTicks >= targetTicks ? 'full' : completeTicks < targetTicks ? 'all-stopped' : 'partial',
      marginSeconds: (fullTicks - targetTicks) / SCALE } };
}
