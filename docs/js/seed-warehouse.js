export const LIMITS = Object.freeze({ quantity: 1_000_000_000, plots: 1000, capacity: 1000, slots: 52 });
export function integer(value, min, max, label = '入力') {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError(`${label}は${min}〜${max}の整数です`);
  return value;
}
export function validateWarehouse(warehouse, crops) {
  if (!warehouse || !Array.isArray(warehouse.slots)) throw new TypeError('倉庫形式が不正です');
  integer(warehouse.capacity, 1, LIMITS.capacity, '容量');
  integer(warehouse.slots.length, 0, LIMITS.slots, '枠数');
  const ids = new Set(), pairs = new Set();
  for (const slot of warehouse.slots) {
    if (typeof slot.id !== 'string' || !slot.id.trim() || slot.id.length > 128 || ids.has(slot.id)) throw new TypeError('枠IDが不正または重複しています');
    ids.add(slot.id);
    const crop = crops.find(c => c.id === slot.cropId);
    if (!crop || !(crop.hasQuality ? /^Q[1-5]$/ : /^Q0$/).test(slot.quality)) throw new TypeError('作物または品質が不正です');
    const pair = `${slot.cropId}:${slot.quality}`;
    if (pairs.has(pair)) throw new TypeError('同一作物・品質は合流してください');
    pairs.add(pair);
    integer(slot.quantity, 1, LIMITS.quantity, '数量');
    integer(slot.priority, 0, 1_000_000, '優先順位');
  }
  return { overCapacity: warehouse.slots.length > warehouse.capacity };
}
export function addSeeds(warehouse, input, crops, makeId = () => globalThis.crypto.randomUUID()) {
  validateWarehouse(warehouse, crops);
  integer(input.quantity, 1, LIMITS.quantity, '数量');
  const next = structuredClone(warehouse);
  const match = next.slots.find(s => s.cropId === input.cropId && s.quality === input.quality);
  if (match) match.quantity += input.quantity;
  else next.slots.push({ ...input, id: makeId(), priority: input.priority ?? next.slots.length });
  validateWarehouse(next, crops);
  return next;
}
export function orderSlots(slots, highQuality = false) {
  return slots.map((s, index) => ({ ...s, index })).sort((a, b) =>
    (highQuality ? Number(b.quality.slice(1)) - Number(a.quality.slice(1)) : 0) || a.priority - b.priority || a.index - b.index
  ).map(({ index, ...slot }) => slot);
}
export function resizeWarehouse(warehouse, capacity, crops) {
  const next = { ...structuredClone(warehouse), capacity };
  validateWarehouse(next, crops);
  return next;
}
