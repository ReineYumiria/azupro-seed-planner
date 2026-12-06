import { validateWarehouse } from './seed-warehouse.js';
export const STORAGE_KEY = 'azupro-seed-planner:v1';
export function saveWarehouse(storage, warehouse, crops) {
  validateWarehouse(warehouse, crops);
  storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, warehouse }));
}
export function loadWarehouse(storage, crops) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return { capacity: 12, slots: [] };
  if (raw.length > 100_000) throw new RangeError('保存データが大きすぎます');
  const parsed = JSON.parse(raw);
  if (parsed.version !== 1) throw new TypeError('未対応の保存バージョンです');
  validateWarehouse(parsed.warehouse, crops);
  return parsed.warehouse;
}
