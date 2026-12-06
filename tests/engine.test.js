import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateMaturity } from '../docs/js/calculator.js';
import { addSeeds, orderSlots, validateWarehouse } from '../docs/js/seed-warehouse.js';
import { simulate } from '../docs/js/simulator.js';
import { saveWarehouse, loadWarehouse } from '../docs/js/storage.js';
const crops = JSON.parse(readFileSync(new URL('../docs/data/crops.json', import.meta.url)));
const slot = (quantity, cropId='moon-flax', quality='Q0', priority=0, id='a') => ({ id, cropId, quality, quantity, priority });
const run = (slots, extra={}) => simulate({ warehouse: { capacity:12, slots }, crops, plots:4, ...extra });
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-7, `${a} != ${b}`);
test('12作物の基本時間と永続ID', () => {
 assert.deepEqual(crops.map(c=>c.baseSeconds), [900,1800,1800,1800,2700,3600,3600,5400,5400,7200,14400,14400]);
 assert.equal(new Set(crops.map(c=>c.id)).size,12);
 assert.equal(crops.filter(c=>!c.hasQuality).length,2);
});
for (const [base,sowing,watering,growth,expected] of [[900,0,0,0,900],[1800,0,0,0,1800],[1800,0,0,.08,1656],[1800,.03,0,.08,1606.32],[1800,0,.05,.07,1590.30],[900,.1,.1,.08,670.68],[1800,.1,.1,.08,1341.36],[2700,.1,.1,.08,2012.04],[3600,.1,.1,.08,2682.72],[14400,.1,.1,.08,10730.88]]) test(`成熟時間 ${base}/${expected}`,()=>close(calculateMaturity(base,{sowing,watering,growth}),expected));
for (const [plots,n,full,empty,done] of [[4,0,0,0,0],[4,2,0,0,30],[4,4,30,0,30],[4,5,30,30,60],[4,8,60,30,60],[1,5,150,120,150]]) test(`区画 ${plots} 種 ${n}`,()=>{
 const r=run(n?[slot(n)]:[],{plots});
 assert.deepEqual([r.fullOperationSeconds,r.exhaustionSeconds,r.completionSeconds],[full*60,empty*60,done*60]);
 if(n===5&&plots===4){assert.equal(r.totalPlotSeconds,9000);assert.equal(r.averageSeconds,2250);assert.deepEqual(r.finalMaturitySeconds,[3600,1800,1800,1800]);}
});
test('品質優先は手動順を変更しない・同品質は手動順',()=>{
 const slots=[slot(1,'gold-wheat','Q1',1,'a'),slot(1,'gold-wheat','Q5',2,'b'),slot(1,'moon-flax','Q0',0,'c'),slot(1,'pepe','Q5',0,'d')];
 const before=structuredClone(slots);
 assert.deepEqual(orderSlots(slots).map(s=>s.id),['c','d','a','b']);
 assert.deepEqual(orderSlots(slots,true).map(s=>s.id),['d','b','a','c']); assert.deepEqual(slots,before);
});
test('合流・固定容量・元データ保全',()=>{
 const w={capacity:12,slots:[slot(2)]};
 const next=addSeeds(w,slot(3),crops);
 assert.equal(next.slots[0].quantity,5);assert.equal(next.slots[0].id,'a');assert.equal(w.slots[0].quantity,2);
 const w2=addSeeds(next,slot(1,'gold-wheat','Q1'),crops,()=> 'b');
 assert.equal(validateWarehouse(w2,crops).overCapacity,false);
});
test('不正入力・品質・重複ID・補正',()=>{
 for(const quantity of [-1,0,1.5,NaN,Infinity,'2',1e9+1])assert.throws(()=>run([slot(quantity)]));
 for(const plots of [0,-1,1.5,Infinity,1001])assert.throws(()=>run([],{plots}));
 for(const targetSeconds of [-1,NaN,Infinity])assert.throws(()=>run([],{targetSeconds}));
 assert.throws(()=>run([slot(1,'moon-flax','Q1')]));assert.throws(()=>run([slot(1,'gold-wheat','Q0')]));
 assert.throws(()=>run([slot(1),slot(2)])); assert.throws(()=>calculateMaturity(900,{growth:1}));assert.throws(()=>calculateMaturity(900,{sowing:.04}));
 assert.throws(()=>run([],{warehouse:{capacity:0,slots:[]}}));
});
test('目標境界・停止数と達成の区別',()=>{
 const r=run([slot(5)],{targetSeconds:1800});assert.equal(r.target.meetsFullDuration,true);assert.equal(r.target.activePlots,1);assert.equal(r.target.marginSeconds,0);
 assert.equal(run([slot(5)],{targetSeconds:1801}).target.status,'partial');
 assert.equal(run([slot(5)],{targetSeconds:3601}).target.status,'all-stopped');
 assert.equal(run([slot(4)],{targetSeconds:1800}).target.meetsFullDuration,true);
 assert.equal(run([slot(4)],{targetSeconds:1800}).target.activePlots,0);
 assert.equal(run([]).completionSeconds,0);
});
test('保存往復・破損は黙って上書きしない',()=>{
 const map=new Map();const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 assert.deepEqual(loadWarehouse(storage,crops),{slots:[]});
 const w={capacity:12,slots:[slot(5)]};saveWarehouse(storage,w,crops);assert.deepEqual(loadWarehouse(storage,crops),{slots:w.slots});
 storage.setItem('azupro-seed-planner:v1','{"version":2}');assert.throws(()=>loadWarehouse(storage,crops));
});
test('混在の単純実装照合・不変条件・再現性 200ケース',()=>{
 let seed=20261206;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 for(let k=0;k<200;k++){
 const plots=1+(k%12),highQuality=!!(Math.floor(k/12)%2);
 const slots=[slot(1+random(90),'gold-wheat','Q1',random(5),'a'),slot(1+random(90),'moon-flax','Q0',random(5),'b'),slot(1+random(90),'gold-wheat','Q5',random(5),'c'),slot(1+random(90),'spider-cotton','Q0',random(5),'d')];
 const modifiers={sowing:.03,watering:.05,growth:.073};
 const r=run(slots,{plots,highQuality,modifiers});const ends=Array(plots).fill(0);let empty=0;
 for(const s of orderSlots(slots,highQuality))for(let n=0;n<s.quantity;n++){
 let index=0;for(let i=1;i<plots;i++)if(ends[i]<ends[index])index=i;
 empty=ends[index];ends[index]+=Math.round(r.durations[s.cropId]*1e6);
 }
 assert.deepEqual(r.finalMaturitySeconds,ends.map(t=>t/1e6));assert.equal(r.exhaustionSeconds,empty/1e6);
 assert.ok(r.fullOperationSeconds<=r.averageSeconds+1e-7);assert.ok(r.averageSeconds<=r.completionSeconds+1e-7);assert.ok(r.exhaustionSeconds<=r.completionSeconds);
 close(r.totalPlotSeconds,r.finalMaturitySeconds.reduce((a,b)=>a+b,0));
 assert.deepEqual(r,run(slots,{plots,highQuality,modifiers}));
 }
});
test('大量入力と精度上限',()=>{
 const r=run([slot(1e9)],{plots:1000});assert.equal(r.totalSeeds,1e9);assert.equal(r.completionSeconds,1800*1e6);
 assert.throws(()=>run([slot(1e9,'suimitsuka','Q1')],{plots:1}),/精度/);
});

test('画像登録構造は全品質の互換枠を維持し表示画像は未登録',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../docs/data/icon-manifest.json',import.meta.url)));
 assert.equal(manifest.entries.length,104);
 assert.equal(manifest.seedBases.length,0);
 for(const e of manifest.entries){assert.ok(crops.some(c=>c.id===e.cropId));if(e.status==='registered'){assert.equal(e.itemType,'seed');assert.ok(['Q0','Q1'].includes(e.quality));assert.match(e.filename,/\.png$/);assert.equal(typeof e.dbId,'string');}else{assert.ok(e.dbId===null||typeof e.dbId==='string');assert.equal(e.filename,null);}}
 assert.equal(manifest.entries.filter(e=>e.status==='registered').length,0);
});
