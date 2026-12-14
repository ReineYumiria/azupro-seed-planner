import { LIMITS, WAREHOUSE_CAPACITY, integer } from './limits.js';
import { validateCrops, qualitiesFor } from './master.js';
import { createUUID } from './uuid.js';
export { LIMITS, WAREHOUSE_CAPACITY, integer } from './limits.js';
export function normalizeWarehouse(warehouse, crops) {
  validateCrops(crops);
  if (!warehouse || !Array.isArray(warehouse.slots)) throw new TypeError('倉庫形式が不正です');
  // Phase 1の正常な12枠設定は受け入れるが、現行モデルには残さない。
  if (Object.hasOwn(warehouse, 'capacity') && warehouse.capacity !== WAREHOUSE_CAPACITY) throw new RangeError('旧保存データの容量が固定容量と一致しません');
  integer(warehouse.slots.length, 0, WAREHOUSE_CAPACITY, '枠数');
  const ids = new Set(), pairs = new Set();
  const slots = Array.from(warehouse.slots, slot => {
    if (!slot || typeof slot.id !== 'string' || !slot.id.trim() || slot.id.length > LIMITS.idLength || ids.has(slot.id)) throw new TypeError('枠IDが不正または重複しています');
    ids.add(slot.id);
    const crop = crops.find(c => c.id === slot.cropId);
    if (!crop || typeof slot.quality !== 'string' || !qualitiesFor(crop).includes(slot.quality)) throw new TypeError('作物または品質が不正です');
    const pair = `${slot.cropId}:${slot.quality}`;
    if (pairs.has(pair)) throw new TypeError('同一作物・品質は合流してください');
    pairs.add(pair);
    integer(slot.quantity, 1, LIMITS.quantity, '数量');
    integer(slot.priority, 0, LIMITS.priority, '優先順位');
    return { id: slot.id, cropId: slot.cropId, quality: slot.quality, quantity: slot.quantity, priority: slot.priority + 0 };
  });
  return { slots };
}
export function validateWarehouse(warehouse, crops) {
  normalizeWarehouse(warehouse, crops);
  return { overCapacity: false, excessSlots: 0 };
}
export function addSeeds(warehouse, input, crops, makeId = createUUID) {
  const next = normalizeWarehouse(warehouse, crops);
  if (!input) throw new TypeError('追加する種が不正です');
  integer(input.quantity, 1, LIMITS.quantity, '数量');
  const match = next.slots.find(s => s.cropId === input.cropId && s.quality === input.quality);
  if (match) match.quantity += input.quantity;
  else next.slots.push({ id: makeId(), cropId: input.cropId, quality: input.quality, quantity: input.quantity, priority: input.priority ?? next.slots.length });
  return normalizeWarehouse(next, crops);
}
export function removeSeeds(warehouse, id, crops) {
  const next = normalizeWarehouse(warehouse, crops);
  if (!next.slots.some(s => s.id === id)) throw new RangeError('枠IDが存在しません');
  next.slots = next.slots.filter(s => s.id !== id);
  return next;
}
export function orderSlots(slots, highQuality = false) {
  return slots.map((s, index) => ({ ...s, index })).sort((a, b) =>
    (highQuality ? Number(b.quality.slice(1)) - Number(a.quality.slice(1)) : 0) || a.priority - b.priority || a.index - b.index
  ).map(({ index, ...slot }) => slot);
}
