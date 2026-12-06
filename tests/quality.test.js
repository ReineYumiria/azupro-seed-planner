import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulate} from '../docs/js/simulator.js';
import {calculateMaturity, calculateMaturityTicks} from '../docs/js/calculator.js';
import {normalizeWarehouse, validateWarehouse, addSeeds, removeSeeds, orderSlots} from '../docs/js/seed-warehouse.js';
import {saveWarehouse, loadWarehouse, STORAGE_KEY} from '../docs/js/storage.js';
import {LIMITS, WAREHOUSE_CAPACITY, TIME_SCALE, toTimeTicks} from '../docs/js/limits.js';
import {validateCrops, validateIconManifest} from '../docs/js/master.js';
const crops=JSON.parse(readFileSync(new URL('../docs/data/crops.json',import.meta.url)));
const manifest=JSON.parse(readFileSync(new URL('../docs/data/icon-manifest.json',import.meta.url)));
const make=(cropId,quality,quantity=1,priority=0,id=`${cropId}-${quality}`)=>({id,cropId,quality,quantity,priority});
const all=crops.flatMap(c=>(c.hasQuality?['Q1','Q2','Q3','Q4','Q5']:['Q0']).map(q=>make(c.id,q)));
const warehouse=slots=>({slots:structuredClone(slots)});
const run=(slots, options={})=>simulate({warehouse:warehouse(slots),crops,plots:4,...options});
function memoryStorage(initial=null){let value=initial;return {getItem:()=>value,setItem:(_key,v)=>{value=v;},value:()=>value};}
// 小規模用の独立した1個ずつの割り当て。品質順・手動順を明示的に構成。
function sequential(slots,plots,modifiers,highQuality){
 const ordered=slots.map((s,i)=>({...s,index:i})).sort((a,b)=>(highQuality?Number(b.quality[1])-Number(a.quality[1]):0)||a.priority-b.priority||a.index-b.index);
 const ends=Array(plots).fill(0);let exhaustion=0;
 for(const s of ordered){const crop=crops.find(c=>c.id===s.cropId);const duration=Math.round(crop.baseSeconds*(1-(modifiers.sowing??0))*(1-(modifiers.watering??0))*(1-(modifiers.growth??0))*TIME_SCALE);
  for(let n=0;n<s.quantity;n++){let i=0;for(let j=1;j<plots;j++)if(ends[j]<ends[i])i=j;exhaustion=ends[i];ends[i]+=duration;}
 }
 return {ends,exhaustion};
}
for(const highQuality of [false,true])for(const plots of [1,2,3,4,5,6])for(const count of new Set([0,1,plots,plots+1])){
 test(`明示組合せ quality=${highQuality} plots=${plots} count=${count}`,()=>{
  const slots=count?[make('moon-flax','Q0',count,2),make('gold-wheat','Q1',2,4),make('gold-wheat','Q5',3,3),make('pepe','Q2',1,1),make('pepe','Q3',2,0),make('gold-wheat','Q4',1,0),make('moon-flax','Q0',1,0,'duplicate')]:[];
  // Q0は1枠へ合流した入力を使う。
  if(count){slots[0].quantity++;slots.pop();}
  const before=structuredClone(slots), modifiers={sowing:.03,watering:.05,growth:.0731};
  const expected=sequential(slots,plots,modifiers,highQuality);
  const r=run(slots,{plots,modifiers,highQuality});
  assert.deepEqual(r.finalMaturitySeconds,expected.ends.map(t=>t/TIME_SCALE));assert.equal(r.exhaustionSeconds,expected.exhaustion/TIME_SCALE);
  assert.equal(r.fullOperationSeconds,Math.min(...expected.ends)/TIME_SCALE);assert.equal(r.completionSeconds,Math.max(...expected.ends)/TIME_SCALE);
  assert.ok(r.fullOperationSeconds<=r.averageSeconds+1e-6&&r.averageSeconds<=r.completionSeconds+1e-6);
  const expectedTimeline=[{seconds:0,activePlots:expected.ends.filter(t=>t>0).length},...[...new Set(expected.ends.filter(t=>t>0))].sort((a,b)=>a-b).map(t=>({seconds:t/TIME_SCALE,activePlots:expected.ends.filter(e=>e>t).length}))];
  assert.deepEqual(r.timeline,expectedTimeline);assert.equal(r.totalPlotSeconds,expected.ends.reduce((a,b)=>a+b,0)/TIME_SCALE);
  assert.deepEqual(slots,before);assert.deepEqual(r,run(slots,{plots,modifiers,highQuality}));
 });
}
test('同品質内は手動順、ON/OFFで元順位保持',()=>{
 const slots=[make('gold-wheat','Q3',2,9),make('pepe','Q3',2,1),make('moon-flax','Q0',1,0)];
 for(const flag of [true,false,true,false])assert.deepEqual(orderSlots(slots,flag).map(s=>s.cropId),flag?['pepe','gold-wheat','moon-flax']:['moon-flax','pepe','gold-wheat']);
 assert.deepEqual(slots.map(s=>s.priority),[9,1,0]);
});
for(const plots of [1,3,4])for(const count of new Set([0,plots-1,plots,plots+1]))test(`単一作物境界 plots=${plots} seeds=${count}`,()=>{
 const r=run(count?[make('moon-flax','Q0',count)]:[],{plots});assert.equal(r.totalSeeds,count);
 assert.equal(r.fullOperationSeconds,count<plots?0:Math.floor(count/plots)*1800);
 assert.equal(r.completionSeconds,Math.ceil(count/plots)*1800);
});
test('11→12成功、13拒否、12枠合流、削除後追加、失敗時不変',()=>{
 const eleven=warehouse(all.slice(0,WAREHOUSE_CAPACITY-1));const twelve=addSeeds(eleven,all[WAREHOUSE_CAPACITY-1],crops,()=> 'new');
 assert.equal(twelve.slots.length,WAREHOUSE_CAPACITY);const before=structuredClone(twelve);
 assert.throws(()=>addSeeds(twelve,all[WAREHOUSE_CAPACITY],crops),/枠数/);assert.deepEqual(twelve,before);
 const merged=addSeeds(twelve,{...twelve.slots[0],quantity:2},crops);assert.equal(merged.slots[0].quantity,3);assert.equal(merged.slots.length,WAREHOUSE_CAPACITY);
 const removed=removeSeeds(twelve,twelve.slots[0].id,crops);assert.equal(removed.slots.length,WAREHOUSE_CAPACITY-1);
 assert.equal(addSeeds(removed,all[WAREHOUSE_CAPACITY],crops).slots.length,WAREHOUSE_CAPACITY);assert.deepEqual(twelve,before);
});
test('容量超過は入力・合流・計算・保存・読み込みすべて拒否、切捨てなし',()=>{
 const excess=warehouse(all.slice(0,WAREHOUSE_CAPACITY+1)),before=structuredClone(excess),storage=memoryStorage('existing');
 for(const op of [()=>validateWarehouse(excess,crops),()=>addSeeds(excess,all[0],crops),()=>run([],{warehouse:excess}),()=>saveWarehouse(storage,excess,crops),()=>loadWarehouse(memoryStorage(JSON.stringify({version:1,warehouse:excess})),crops)])assert.throws(op,/枠数/);
 assert.deepEqual(excess,before);assert.equal(storage.value(),'existing');
});
for(const rate of [0,.0001,.0731,.9899,.99])test(`職種補正の有効精度 ${rate}`,()=>assert.ok(calculateMaturity(900,{growth:rate})>0));
for(const rate of [-.0001,1,.9901,.00001,.123456789,NaN,Infinity,'0.08'])test(`職種補正の不正精度 ${rate}`,()=>assert.throws(()=>calculateMaturity(900,{growth:rate})));
test('百分率計算の二進表現誤差は許容する',()=>assert.equal(calculateMaturity(900,{growth:7.31/100}),calculateMaturity(900,{growth:.0731})));
for(const [seconds,ticks] of [[0,0],[.00000049,0],[.0000005,1],[.00000051,1],[900.00000049,900000000],[900.00000051,900000001]])test(`時刻正規化 ${seconds}`,()=>assert.equal(toTimeTicks(seconds),ticks));
test('成熟時間は整数比で正規化し累積も一致',()=>{
 const modifiers={sowing:.03,watering:.05,growth:.0731};const ticks=calculateMaturityTicks(900,modifiers);
 const r=run([make('gold-wheat','Q1',1000)],{plots:1,modifiers});assert.equal(r.durations['gold-wheat'],ticks/TIME_SCALE);assert.equal(r.completionSeconds,ticks*1000/TIME_SCALE);
});
for(const [delta,active,meets] of [[-.000001,1,true],[0,0,true],[.000001,0,false]])test(`目標と成熟の前後 ${delta}`,()=>{
 const duration=calculateMaturity(900,{growth:.0731});const r=run([make('gold-wheat','Q1')],{plots:1,modifiers:{growth:.0731},targetSeconds:duration+delta});
 assert.equal(r.target.activePlots,active);assert.equal(r.target.meetsFullDuration,meets);assert.equal(r.target.seconds,toTimeTicks(duration+delta)/TIME_SCALE);
 assert.ok(Math.abs(r.target.marginSeconds+delta)<1e-10);
});
test('旧A: 目標の正規化値を返却し比較・余裕も統一',()=>{
 const r=run([make('gold-wheat','Q1')],{plots:1,targetSeconds:899.9999999});assert.deepEqual(r.target,{seconds:900,activePlots:0,meetsFullDuration:true,status:'full',marginSeconds:0});
});
test('全区画維持と到達時稼働数は独立、3段階判定',()=>{
 const slots=[make('moon-flax','Q0',5)];
 const equal=run(slots,{targetSeconds:1800});assert.equal(equal.target.meetsFullDuration,true);assert.equal(equal.target.activePlots,1);
 assert.equal(run(slots,{targetSeconds:1801}).target.status,'partial');assert.equal(run(slots,{targetSeconds:3601}).target.status,'all-stopped');
});
for(const size of [0,WAREHOUSE_CAPACITY])test(`保存往復 ${size}枠`,()=>{
 const w=warehouse(all.slice(0,size)),storage=memoryStorage();saveWarehouse(storage,w,crops);assert.deepEqual(loadWarehouse(storage,crops),w);
});
test('旧データcapacity12を移行、非12は拒否',()=>{
 const slots=all.slice(0,2);assert.deepEqual(loadWarehouse(memoryStorage(JSON.stringify({version:1,warehouse:{capacity:WAREHOUSE_CAPACITY,slots}})),crops),warehouse(slots));
 assert.throws(()=>loadWarehouse(memoryStorage(JSON.stringify({version:1,warehouse:{capacity:1,slots}})),crops));
});
test('未知プロパティは倉庫・枠・保存ラッパーから除外、認識メタデータ不保存',()=>{
 const w=warehouse(all.slice(0,2));w.recognition='x'.repeat(LIMITS.storageCharacters+1);w.slots[0].image={confidence:.9};const storage=memoryStorage();
 saveWarehouse(storage,w,crops);assert.deepEqual(loadWarehouse(storage,crops),warehouse(all.slice(0,2)));assert.ok(!storage.value().includes('confidence'));
 const payload=JSON.parse(storage.value());payload.unknown=true;payload.warehouse.extra=true;assert.deepEqual(loadWarehouse(memoryStorage(JSON.stringify(payload)),crops),warehouse(all.slice(0,2)));
});
test('同じUTF-16文字数上限: 境界は許可、超過拒否',()=>{
 const raw=JSON.stringify({version:1,warehouse:{slots:[]}});const padded=raw+' '.repeat(LIMITS.storageCharacters-raw.length);
 assert.deepEqual(loadWarehouse(memoryStorage(padded),crops),{slots:[]});assert.throws(()=>loadWarehouse(memoryStorage(padded+' '),crops));
 const storage=memoryStorage();saveWarehouse(storage,warehouse(all.slice(0,WAREHOUSE_CAPACITY)),crops);assert.ok(storage.value().length<=LIMITS.storageCharacters);
});
test('保存失敗: 検証失敗・サイズ入力・setItem例外でも既存正常データ保護',()=>{
 const good=warehouse(all.slice(0,2)),storage=memoryStorage();saveWarehouse(storage,good,crops);const before=storage.value();
 assert.throws(()=>saveWarehouse(storage,warehouse([{...all[0],quantity:NaN}]),crops));assert.equal(storage.value(),before);
 const failing={getItem:storage.getItem,setItem:()=>{throw new Error('QuotaExceededError');}};assert.throws(()=>saveWarehouse(failing,warehouse([]),crops),/Quota/);assert.equal(storage.value(),before);assert.deepEqual(loadWarehouse(storage,crops),good);
 const tooLong=warehouse([{...all[0],id:'x'.repeat(LIMITS.idLength+1)}]);assert.throws(()=>saveWarehouse(storage,tooLong,crops));assert.equal(storage.value(),before);
});
test('破損・未対応版・型不正を拒否し既存内容は変更しない',()=>{
 for(const raw of ['{','null','{"version":2}','{"version":1,"warehouse":{"slots":null}}']){const storage=memoryStorage(raw);assert.throws(()=>loadWarehouse(storage,crops));assert.equal(storage.value(),raw);}
});
test('マスター必須項目・型・ID重複・時間検証',()=>{
 assert.equal(validateCrops(crops),crops);
 for(const invalid of [[],null,[crops[0],crops[0]],[{...crops[0],id:''}],[{...crops[0],name:5}],[{...crops[0],hasQuality:'true'}],[{...crops[0],baseSeconds:NaN}],[{...crops[0],baseSeconds:1.5}],[{...crops[0],baseSeconds:0}],[{...crops[0],baseSeconds:LIMITS.baseSeconds+1}]])assert.throws(()=>validateCrops(invalid));
});
test('12作物固定・14400秒固定を廃止し新作物を計算可能',()=>{
 const extended=[...crops,{id:'future-crop',name:'将来作物',baseSeconds:20000,hasQuality:true}];assert.equal(run([make('future-crop','Q1')],{crops:extended,plots:1}).completionSeconds,20000);
});
test('画像マスター対応: 正常・不明作物・品質・欠落・重複・状態',()=>{
 assert.equal(validateIconManifest(manifest,crops),manifest);
 for(const mutate of [m=>m.entries.pop(),m=>m.entries.push(m.entries[0]),m=>m.entries[0].cropId='unknown',m=>m.entries[0].quality='Q0',m=>m.entries[0].status='registered',m=>m.entries[0].filename='../x.png']){const m=structuredClone(manifest);mutate(m);assert.throws(()=>validateIconManifest(m,crops));}
});
test('固定シードの補助試験もON/OFF・奇数偶数を明示し逐次比較',()=>{
 let seed=20261206;const next=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const flags=new Set(),parities=new Set();
 for(let k=0;k<200;k++){
  const highQuality=!!(k%2),plots=1+(Math.floor(k/2)%7),slots=all.slice(0,8).map(s=>({...s,quantity:1+next(20),priority:next(10)})),modifiers={sowing:.1,watering:.05,growth:.0731};
  const oracle=sequential(slots,plots,modifiers,highQuality);const r=run(slots,{plots,highQuality,modifiers});
  assert.deepEqual(r.finalMaturitySeconds,oracle.ends.map(t=>t/TIME_SCALE));flags.add(highQuality);parities.add(plots%2);
 }
 assert.equal(flags.size,2);assert.equal(parities.size,2);
});

test('安全整数境界付近でも整数演算の播種回数が一致',()=>{
 const extended=[{id:'long-crop',name:'長時間検証',hasQuality:false,baseSeconds:LIMITS.baseSeconds}];
 for(const plots of [1,3,4]){
 const duration=BigInt(calculateMaturityTicks(LIMITS.baseSeconds));
 const quantity=Number(BigInt(Number.MAX_SAFE_INTEGER)/duration)*plots;
 const result=simulate({warehouse:{slots:[make('long-crop','Q0',quantity)]},crops:extended,plots});
 assert.equal(result.completionSeconds,Number(BigInt(quantity/plots)*duration)/TIME_SCALE);
 }
 assert.throws(()=>toTimeTicks(LIMITS.targetSeconds+1));
});

test('成熟時間のちょうど半µsは切り上げ',()=>{
 assert.equal(calculateMaturityTicks(1,{sowing:.03,watering:.05,growth:.001}),920579);
});

test('疎配列は保存前に拒否し既存保存を保護する',()=>{
 const storage=memoryStorage();saveWarehouse(storage,warehouse(all.slice(0,1)),crops);const before=storage.value();
 assert.throws(()=>saveWarehouse(storage,{slots:Array(1)},crops));assert.equal(storage.value(),before);
 assert.throws(()=>run([],{warehouse:{slots:Array(1)}}));
});
test('順位の負ゼロも正規化して保存往復一致',()=>{
 const storage=memoryStorage(),w={slots:[{...all[0],priority:-0}]};saveWarehouse(storage,w,crops);
 assert.deepEqual(loadWarehouse(storage,crops),normalizeWarehouse(w,crops));assert.equal(Object.is(loadWarehouse(storage,crops).slots[0].priority,-0),false);
});
