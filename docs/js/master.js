import { LIMITS, integer } from './limits.js';
export function validateCrops(crops) {
  if (!Array.isArray(crops)) throw new TypeError('作物マスターは配列です');
  integer(crops.length, 1, LIMITS.masterEntries, '作物数');
  const ids = new Set();
  for (const crop of crops) {
    if (!crop || typeof crop.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(crop.id) || crop.id.length > LIMITS.idLength || ids.has(crop.id)) throw new TypeError('作物IDが不正または重複しています');
    ids.add(crop.id);
    if (typeof crop.name !== 'string' || !crop.name.trim() || crop.name.length > LIMITS.nameLength || typeof crop.hasQuality !== 'boolean') throw new TypeError('作物名または品質設定が不正です');
    integer(crop.baseSeconds, 1, LIMITS.baseSeconds, '基本成熟時間');
  }
  return crops;
}
export function qualitiesFor(crop) { return crop.hasQuality ? ['Q1','Q2','Q3','Q4','Q5'] : ['Q0']; }
export function validateIconManifest(manifest, crops) {
  validateCrops(crops);
  if (!manifest || manifest.version !== 1 || manifest.dimensions?.width !== 111 || manifest.dimensions?.height !== 102 || !Array.isArray(manifest.entries)) throw new TypeError('マニフェスト形式が不正です');
  const expected = new Set(crops.flatMap(c => ['crop','seed'].flatMap(type => qualitiesFor(c).map(q => `${c.id}:${type}:${q}`))));
  const seen = new Set();
  for (const e of manifest.entries) {
    if (!e) throw new TypeError('画像登録情報が不正です');
    const key = `${e.cropId}:${e.itemType}:${e.quality}`;
    if (!expected.has(key) || seen.has(key)) throw new TypeError('画像と作物・品質の対応が不正または重複しています');
    seen.add(key);
    if (!['unregistered','registered'].includes(e.status)) throw new TypeError('画像登録状態が不正です');
    for (const field of ['dbId','officialName','filename']) if (e[field] !== null && (typeof e[field] !== 'string' || !e[field].trim())) throw new TypeError('画像登録情報の型が不正です');
    if (e.status === 'registered' && ['dbId','officialName','filename'].some(f => e[f] === null)) throw new TypeError('登録済み画像の情報が不足しています');
    if (e.filename !== null && !/^[^/\\]+\.png$/i.test(e.filename)) throw new TypeError('画像名はPNGのファイル名のみです');
  }
  if (seen.size !== expected.size) throw new TypeError('画像登録枠が不足しています');
  if (manifest.seedBases !== undefined) {
    if (!Array.isArray(manifest.seedBases)) throw new TypeError('共通種画像の形式が不正です');
    const bases=new Set();
    for (const e of manifest.seedBases) {
      const crop=crops.find(c=>c.id===e?.cropId);
      if (!crop || bases.has(e.cropId) || e.itemType!=='seed' || e.quality!==(crop.hasQuality?'Q1':'Q0') || e.status!=='registered' || !/^[^/\\]+\.png$/i.test(e.filename??'') || (e.dbId!==null && (typeof e.dbId!=='string'||!e.dbId.trim())) || typeof e.officialName!=='string'||!e.officialName.trim() || e.displayContainsQuality!==false || e.displayContainsQuantity!==false) throw new TypeError('共通種画像の対応が不正です');
      bases.add(e.cropId);
    }
  }
  return manifest;
}
