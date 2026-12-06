import { calculateMaturityTicks } from './calculator.js';
import { TIME_SCALE as SCALE, toTimeTicks } from './limits.js';
import { normalizeWarehouse, orderSlots, integer, LIMITS } from './seed-warehouse.js';
// 安全整数同士でも除算が整数境界へ丸まる場合を、積との比較で補正する。
function floorDivide(value, divisor) {
  let quotient = Math.floor(value / divisor);
  if (quotient * divisor > value) quotient--;
  else if ((quotient + 1) * divisor <= value) quotient++;
  return quotient;
}

export function simulate({ warehouse, crops, plots, modifiers = {}, highQuality = false, targetSeconds = 0 }) {
  const normalized = normalizeWarehouse(warehouse, crops);
  integer(plots, 1, LIMITS.plots, '区画数');
  if (typeof highQuality !== 'boolean') throw new TypeError('品質優先は真偽値です');
  const targetTicks = toTimeTicks(targetSeconds);
  const durationTicks = Object.fromEntries(crops.map(c => [c.id, calculateMaturityTicks(c.baseSeconds, modifiers)]));
  const durations = Object.fromEntries(Object.entries(durationTicks).map(([id,ticks]) => [id,ticks / SCALE]));
  const end = Array(plots).fill(0);
  let totalSeeds = 0, exhaustion = 0;
  for (const slot of orderSlots(normalized.slots, highQuality)) {
    const duration = durationTicks[slot.cropId];
    const quantity = slot.quantity;
    // 各区画の次回播種時刻は等差数列。quantity番目のイベント時刻を二分探索。
    let low = Math.min(...end), high = Math.min(Number.MAX_SAFE_INTEGER - duration, Math.max(...end) + Math.ceil(quantity / plots) * duration);

    const countThrough = time => end.reduce((sum, start) => sum + (time < start ? 0 : floorDivide(time - start, duration) + 1), 0);
    if (countThrough(high) < quantity) throw new RangeError('総計算時間が安全な精度範囲を超えます');
    while (low < high) {
      const middle = low + Math.floor((high - low) / 2);
      if (countThrough(middle) >= quantity) high = middle; else low = middle + 1;
    }
    const counts = end.map(start => low <= start ? 0 : floorDivide(low - 1 - start, duration) + 1);
    let remaining = quantity - counts.reduce((a, b) => a + b, 0);
    for (let plot = 0; plot < plots; plot++) {
      if (remaining && end[plot] + counts[plot] * duration === low) { counts[plot]++; remaining--; }
      end[plot] += counts[plot] * duration;
    }
    exhaustion = low;
    totalSeeds += quantity;
  }
  const finalMaturitySeconds = end.map(t => t / SCALE);
  const totalPlotTicks = end.reduce((sum, ticks) => sum + BigInt(ticks), 0n);
  const totalPlotSeconds = Number(totalPlotTicks) / SCALE;
  const fullTicks = Math.min(...end), completeTicks = Math.max(...end);
  const activePlots = end.filter(t => t > targetTicks).length;
  const timeline = [{ seconds: 0, activePlots: end.filter(t => t > 0).length }];
  for (const time of [...new Set(end.filter(t => t > 0))].sort((a,b) => a-b)) timeline.push({ seconds: time / SCALE, activePlots: end.filter(t => t > time).length });
  return { totalSeeds, durations, totalPlotSeconds, averageSeconds: totalPlotSeconds / plots,
    fullOperationSeconds: fullTicks / SCALE, exhaustionSeconds: exhaustion / SCALE,
    completionSeconds: completeTicks / SCALE, finalMaturitySeconds, timeline, overCapacity: false, excessSlots: 0,
    target: { seconds: targetTicks / SCALE, activePlots, meetsFullDuration: fullTicks >= targetTicks,
      status: fullTicks >= targetTicks ? 'full' : completeTicks < targetTicks ? 'all-stopped' : 'partial',
      marginSeconds: (fullTicks - targetTicks) / SCALE } };
}
