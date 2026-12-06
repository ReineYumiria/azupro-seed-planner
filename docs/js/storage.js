import { normalizeWarehouse } from './seed-warehouse.js';
import { LIMITS } from './limits.js';
export const STORAGE_KEY = 'azupro-seed-planner:v1';
function checkSize(raw) {
  if (typeof raw !== 'string' || raw.length > LIMITS.storageCharacters) throw new RangeError('保存データが大きすぎるか形式が不正です');
}
function normalizePayload(payload, crops) {
  if (!payload || payload.version !== 1) throw new TypeError('未対応の保存バージョンです');
  return { version: 1, warehouse: normalizeWarehouse(payload.warehouse, crops) };
}
function encode(payload) {
  const raw = JSON.stringify(payload);
  checkSize(raw);
  return raw;
}
export function saveWarehouse(storage, warehouse, crops) {
  const payload = normalizePayload({ version: 1, warehouse }, crops);
  const raw = encode(payload);
  // 検証・正規化・サイズ確認後に、一度だけ原子的なStorage.setItemを呼ぶ。
  storage.setItem(STORAGE_KEY, raw);
}
export function loadWarehouse(storage, crops) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return normalizeWarehouse({ slots: [] }, crops);
  checkSize(raw);
  const payload = normalizePayload(JSON.parse(raw), crops);
  encode(payload);
  return payload.warehouse;
}
