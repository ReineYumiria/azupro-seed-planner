import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createDevServer} from '../../scripts/serve.mjs';
import {simulate} from '../../docs/js/simulator.js';
import {formatDuration} from '../../docs/js/calculator.js';
import {WAREHOUSE_CAPACITY} from '../../docs/js/limits.js';
const args=Object.fromEntries(process.argv.slice(2).map(arg=>{const i=arg.indexOf('=');return [arg.slice(0,i),arg.slice(i+1)];}));
let playwright;
try{playwright=await import(args['--playwright-path']?pathToFileURL(resolve(args['--playwright-path'],'index.mjs')).href:'playwright-core');}catch{throw new Error('既存Playwrightを指定してください: --playwright-path=<playwright-coreフォルダ> --executable=<ブラウザ実行ファイル>。依存の自動追加は行いません。');}
const basePath=args['--base-path']??'/';
const server=createDevServer({basePath});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=args['--url']??`http://127.0.0.1:${server.address().port}${basePath}`;
const crops=JSON.parse(await readFile(new URL('../../docs/data/crops.json',import.meta.url)));
const output=resolve(args['--output']??'test-results/release-qa');await mkdir(output,{recursive:true});
const browserName=args['--name']??'chromium';
const engine=args['--engine']??'chromium';
const browser=await playwright[engine].launch({headless:true,...(args['--executable']?{executablePath:args['--executable']}:{})});
const checks=[],start=performance.now();
// Keep the established regression cases on the legacy-user cohort. Fresh users
// exercise report3 below through the original, unseeded context factory.
const freshContext=browser.newContext.bind(browser);
browser.newContext=async options=>{const context=await freshContext(options);await context.addInitScript(()=>{try{if(localStorage.getItem('azupro-seed-planner:settings:v1')===null&&localStorage.getItem('azupro-seed-planner:settings:v2')===null)localStorage.setItem('azupro-seed-planner:settings:v1',JSON.stringify({version:1,sowing:'none',watering:'none',growthPercent:0,hours:2,minutes:0,highQuality:false,knowledgeStage:0}));}catch{}});return context;};

async function check(name,fn){try{await fn();checks.push({name,pass:true});console.log('PASS',name);}catch(error){checks.push({name,pass:false,error:error.message});throw error;}}
async function ready(page){await page.goto(origin);await page.waitForSelector('body[data-ready="true"]');}
async function add(page,cropId,quality,quantity){await page.locator('#add-crop').selectOption(cropId);if(!(await page.locator('#add-quality').isDisabled()))await page.locator('#add-quality').selectOption(quality);await page.locator('#add-quantity').fill(String(quantity));await page.locator('#add-button').click();}
const slot=(cropId,quality,quantity,priority,id=cropId+quality)=>({id,cropId,quality,quantity,priority});
try{
 for(const [layout,viewport]of [['desktop',{width:1440,height:1080}],['mobile',{width:390,height:844}]]){
  const context=await browser.newContext({viewport,...(engine==='firefox'?{}:{isMobile:layout==='mobile'}),hasTouch:layout==='mobile',locale:'ja-JP'});const page=await context.newPage();const pageErrors=[],external=[];
  page.on('pageerror',e=>pageErrors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(origin))external.push(r.url());});
  const key=name=>`${layout}: ${name}`;
  await ready(page);
  await check(key('空の12枠と0秒結果・計算ボタンなし'),async()=>{assert.equal(await page.locator('.empty-slot').count(),WAREHOUSE_CAPACITY);assert.equal(await page.locator('#full-time').textContent(),formatDuration(0));assert.equal(await page.getByRole('button',{name:'計算',exact:true}).count(),0);await page.screenshot({path:join(output,`${browserName}-${layout}-empty.png`),fullPage:true});});
  await check(key('バッグ順の作物選択とズームなしの可読サイズ'),async()=>{
   const expected=['金麦','まんぷくコーン','紅あまダイコン','シンゲツイモ','レッチルフ','潤いトマト','スイミツカ','あまキャベツ','キンサカボチャ','月光麻','クモノワタ','ペペ'];assert.deepEqual(await page.locator('#add-crop option').allTextContents(),expected);
   assert.ok(await page.evaluate(()=>parseFloat(getComputedStyle(document.body).fontSize)>=17.5));assert.equal(await page.evaluate(()=>getComputedStyle(document.body).zoom),'1');
  });
  await check(key('補正率の整数・小数・1ポイントボタン・矢印キー'),async()=>{
   const growth=page.locator('#growth');await growth.fill('8');await page.locator('#growth-up').click();assert.equal(await growth.inputValue(),'9');await page.locator('#growth-down').click();assert.equal(await growth.inputValue(),'8');
   await growth.fill('8.25');assert.equal(await growth.evaluate(el=>el.validity.valid),true);assert.equal(await growth.getAttribute('aria-invalid'),'false');await page.locator('#growth-up').click();assert.equal(await growth.inputValue(),'9.25');await page.locator('#growth-down').click();assert.equal(await growth.inputValue(),'8.25');
   await growth.press('ArrowUp');assert.equal(await growth.inputValue(),'9.25');await growth.press('ArrowDown');assert.equal(await growth.inputValue(),'8.25');await growth.fill('0');
  });
  await check(key('農園入力の垂直位置、空倉庫では全削除無効'),async()=>{
   const ids=layout==='desktop'?['normal-plots','fertile-plots','sowing','watering','growth']:['normal-plots','fertile-plots'];
   const tops=await page.evaluate(ids=>ids.map(id=>document.getElementById(id).getBoundingClientRect().top),ids);assert.ok(Math.max(...tops)-Math.min(...tops)<=1.5,JSON.stringify(tops));assert.equal(await page.locator('#clear-warehouse').isDisabled(),true);
  });
  await page.locator('#target-hours').fill('0');await page.locator('#target-minutes').fill('30');
  await add(page,'moon-flax','Q0',5);
  await check(key('Q0固定とエンジン一致・目標一致時の稼働数'),async()=>{assert.equal(await page.locator('.seed-card [data-field="quality"]').isDisabled(),true);assert.equal(await page.locator('#full-time').textContent(),formatDuration(1800));assert.equal(await page.locator('#exhaustion').textContent(),formatDuration(1800));assert.equal(await page.locator('#completion').textContent(),formatDuration(3600));assert.equal(await page.locator('#target-active').textContent(),'1 / 4 区画');assert.equal(await page.locator('#target-verdict').getAttribute('data-status'),'full');});
  let achievedBackground;
  await check(key('目標一致は達成色、未達は部分稼働/全停止とも赤系'),async()=>{
   assert.equal(await page.locator('#results').getAttribute('data-plan-state'),'achieved');achievedBackground=await page.locator('#results').evaluate(el=>getComputedStyle(el).backgroundImage);
   await page.locator('#results').screenshot({path:join(output,`${browserName}-${layout}-achieved.png`)});
   await page.locator('#target-minutes').fill('45');assert.equal(await page.locator('#results').getAttribute('data-plan-state'),'unmet');assert.equal(await page.locator('#target-verdict').getAttribute('data-status'),'partial');
   const unmetBackground=await page.locator('#results').evaluate(el=>getComputedStyle(el).backgroundImage);assert.notEqual(unmetBackground,achievedBackground);assert.equal(await page.locator('#full-time').textContent(),formatDuration(1800));assert.equal(await page.locator('#completion').textContent(),formatDuration(3600));
   await page.locator('#results').screenshot({path:join(output,`${browserName}-${layout}-unmet-partial.png`)});
   await page.locator('#target-hours').fill('1');await page.locator('#target-minutes').fill('1');assert.equal(await page.locator('#results').getAttribute('data-plan-state'),'unmet');assert.equal(await page.locator('#target-verdict').getAttribute('data-status'),'all-stopped');assert.equal(await page.locator('#results').evaluate(el=>getComputedStyle(el).backgroundImage),unmetBackground);
   await page.locator('#results').screenshot({path:join(output,`${browserName}-${layout}-unmet-all.png`)});
   await page.locator('#target-hours').fill('0');await page.locator('#target-minutes').fill('30');assert.equal(await page.locator('#results').getAttribute('data-plan-state'),'achieved');assert.equal(await page.locator('#results').evaluate(el=>getComputedStyle(el).backgroundImage),achievedBackground);
  });
  await check(key('未達配色でも主指標/補足/不足時間のコントラストを維持'),async()=>{
   await page.locator('#target-minutes').fill('45');
   const minimum=await page.evaluate(()=>{
    const root=document.getElementById('results'),rgb=value=>(value.match(/[\d.]+/g)??[]).map(Number),linear=v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4;
    const luminance=c=>.2126*linear(c[0])+.7152*linear(c[1])+.0722*linear(c[2]);
    const backgrounds=[...getComputedStyle(root).backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map(m=>rgb(m[0]));let minimum=Infinity;
    for(const el of root.querySelectorAll('.hero-time,.hero-label,.hero-caption,.target-verdict,.target-facts,#margin,#seed-shortage,.startup-metrics dt,.startup-metrics dd,.live-badge')){
     let colors=backgrounds;for(let parent=el;parent&&parent!==root;parent=parent.parentElement){const bg=rgb(getComputedStyle(parent).backgroundColor);if(bg.length===3||bg[3]>0){colors=[bg];break;}}
     const foreground=luminance(rgb(getComputedStyle(el).color));for(const bg of colors){const background=luminance(bg);minimum=Math.min(minimum,(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05));}
    }return minimum;
   });assert.ok(Number.isFinite(minimum)&&minimum>=4.5,`minimum contrast: ${minimum}`);
   await page.locator('#target-minutes').fill('30');
  });
  await check(key('編集欄もバッグ順・播種順の独立数字・配置番号を区別'),async()=>{assert.deepEqual(await page.locator('.seed-card [data-field="cropId"] option').allTextContents(),await page.locator('#add-crop option').allTextContents());assert.equal(await page.locator('.sowing-rank').textContent(),'1');assert.match(await page.locator('.slot-number').textContent(),/配置 01/);});
  await check(key('2メイン指標は同じ文字サイズ、完了時間の詳細重複なし'),async()=>{const sizes=await page.locator('.main-metrics .hero-time').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).fontSize));assert.equal(sizes.length,2);assert.equal(sizes[0],sizes[1]);assert.equal(await page.locator('#completion').count(),1);assert.equal(await page.locator('.metrics #completion').count(),0);});
  await page.locator('#sowing').selectOption('III');await page.locator('#watering').selectOption('III');await page.locator('#growth').fill('8.00');
  await check(key('補正変更で即時再計算・短縮率25.48%'),async()=>{const r=simulate({warehouse:{slots:[slot('moon-flax','Q0',5,0)]},crops,plots:4,modifiers:{sowing:.1,watering:.1,growth:.08},targetSeconds:1800});assert.equal(await page.locator('#full-time').textContent(),formatDuration(r.fullOperationSeconds));assert.equal(await page.locator('#reduction').textContent(),'25.48%');assert.equal(await page.locator('#target-verdict').getAttribute('data-status'),'partial');});
  await check(key('パイオニアと8%は更新後も復元、起動中は保存値を書き換えない'),async()=>{
   const before=await page.evaluate(()=>({...localStorage})),full=await page.locator('#full-time').textContent();await page.reload();await page.waitForSelector('body[data-ready="true"]');
   assert.equal(await page.locator('#sowing').inputValue(),'III');assert.equal(await page.locator('#watering').inputValue(),'III');assert.equal(await page.locator('#growth').inputValue(),'8');assert.equal(await page.locator('#target-hours').inputValue(),'0');assert.equal(await page.locator('#target-minutes').inputValue(),'30');assert.equal(await page.locator('#full-time').textContent(),full);assert.deepEqual(await page.evaluate(()=>({...localStorage})),before);
  });
  await check(key('8.25%を更新後も維持して再計算'),async()=>{await page.locator('#growth').fill('8.25');const full=await page.locator('#full-time').textContent();await page.reload();await page.waitForSelector('body[data-ready="true"]');assert.equal(await page.locator('#growth').inputValue(),'8.25');assert.equal(await page.locator('#full-time').textContent(),full);await page.locator('#growth').fill('8');});
  await page.locator('#normal-plots').fill('8');
  await check(key('区画変更即時計算・種数不足'),async()=>assert.equal(await page.locator('#full-time').textContent(),formatDuration(0)));
  await check(key('通常のみ・沃土のみ・混在は同じ合計なら一致、両入力で即時更新'),async()=>{
   await page.locator('#normal-plots').fill('4');await page.locator('#fertile-plots').fill('0');const expected=await page.locator('#full-time').textContent();
   await page.locator('#normal-plots').fill('0');await page.locator('#fertile-plots').fill('4');assert.equal(await page.locator('#full-time').textContent(),expected);assert.equal(await page.locator('#total-plots').textContent(),'4');
   await page.locator('#normal-plots').fill('2');await page.locator('#fertile-plots').fill('2');assert.equal(await page.locator('#full-time').textContent(),expected);assert.equal(await page.locator('#target-active').textContent(),'1 / 4 区画');
  });
  await check(key('0+0は計算不可、正常倉庫と前回結果を保持'),async()=>{
   await page.locator('#normal-plots').fill('0');const before=await page.locator('#full-time').textContent();await page.locator('#fertile-plots').fill('0');assert.equal(await page.locator('#total-plots').textContent(),'0');assert.match(await page.locator('#app-message').textContent(),/合計0区画/);assert.equal(await page.locator('#full-time').textContent(),before);assert.equal(await page.locator('.seed-card').count(),1);
  });
  await check(key('負数・小数・空欄・合計上限超過を拒否'),async()=>{
   for(const value of ['-1','1.5','']){await page.locator('#normal-plots').fill(value);assert.equal(await page.locator('#app-message').isVisible(),true);}
   await page.locator('#normal-plots').fill('1000');await page.locator('#fertile-plots').fill('1');assert.match(await page.locator('#app-message').textContent(),/合計区画数/);const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('azupro-seed-planner:farm:v1')));assert.equal(saved.fertilePlots,0);assert.equal(saved.normalPlots,1000);
   await page.locator('#normal-plots').fill('8');await page.locator('#fertile-plots').fill('0');assert.equal(await page.locator('#app-message').isVisible(),false);
  });
  await page.locator('.seed-card [data-field="quantity"]').fill('0');
  await check(key('不正数量で正常保存を保護'),async()=>{assert.equal(await page.locator('.seed-card [data-field="quantity"]').getAttribute('aria-invalid'),'true');const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('azupro-seed-planner:v1')));assert.equal(saved.warehouse.slots[0].quantity,5);assert.equal(await page.locator('#app-message').isVisible(),true);assert.equal(await page.locator('#results').evaluate(el=>getComputedStyle(el).backgroundImage),'none');});
  await page.locator('.seed-card [data-field="quantity"]').fill('8');await add(page,'moon-flax','Q0',2);
  await check(key('数量変更と同一ペア合流'),async()=>{assert.equal(await page.locator('.seed-card').count(),1);assert.equal(await page.locator('.seed-card [data-field="quantity"]').inputValue(),'10');});
  await add(page,'gold-wheat','Q1',3);await page.locator('.seed-card').nth(1).locator('[data-field="quality"]').selectOption('Q5');await page.locator('#high-quality').check();
  await check(key('高品質ON/OFF・元の手動順保持'),async()=>{assert.match(await page.locator('.seed-card').nth(1).locator('.sowing-rank').textContent(),/^1$/);await page.locator('#high-quality').uncheck();assert.match(await page.locator('.seed-card').first().locator('.sowing-rank').textContent(),/^1$/);assert.match(await page.locator('.seed-card').first().getAttribute('aria-label'),/月光麻/);});
  const firstId=await page.locator('.seed-card').first().getAttribute('data-slot-id');await page.locator('.seed-card').first().getByRole('button',{name:'1枠目を下へ',exact:true}).click();
  await check(key('上下ボタンで手動並べ替え'),async()=>{assert.equal(await page.locator('.seed-card').nth(1).getAttribute('data-slot-id'),firstId);assert.equal(await page.evaluate(()=>document.activeElement?.closest('[data-slot-id]')?.dataset.slotId),firstId);assert.equal(await page.locator('.seed-card').nth(1).locator('.sowing-rank').textContent(),'2');});
  if(layout==='desktop')await check(key('実ドラッグで手動並べ替え'),async()=>{await page.locator('.seed-card').nth(1).locator('[data-action="drag"]').dragTo(page.locator('.seed-card').first());assert.equal(await page.locator('.seed-card').first().getAttribute('data-slot-id'),firstId);});
  await page.locator('.seed-card').filter({has:page.locator('[data-field="cropId"] option:checked[value="gold-wheat"]')}).locator('[data-field="cropId"]').selectOption('moon-flax');
  await check(key('作物変更はQ0へ調整し既存ペアへ合流'),async()=>{assert.equal(await page.locator('.seed-card').count(),1);assert.equal(await page.locator('.seed-card [data-field="quantity"]').inputValue(),'13');});
  await page.locator('.seed-card [data-action="delete"]').click();
  await check(key('削除後ゼロ種のグラフと結果'),async()=>{assert.equal(await page.locator('.empty-slot').count(),WAREHOUSE_CAPACITY);assert.equal(await page.locator('#chart svg').count(),1);assert.match(await page.locator('#chart').textContent(),/種を追加/);});
  await check(key('種72/90の不足案内、同数・超過時の回復'),async()=>{
   await page.locator('#normal-plots').fill('90');await add(page,'moon-flax','Q0',72);assert.equal(await page.locator('#startup-active').textContent(),'72 / 90 区画');assert.equal(await page.locator('#startup-rate').textContent(),'80%');assert.equal(await page.locator('#startup-empty').textContent(),'18 区画');assert.equal(await page.locator('#startup-missing').textContent(),'18 個');assert.match(await page.locator('#seed-shortage').textContent(),/種が18個不足/);assert.equal(await page.locator('#results').getAttribute('data-plan-state'),'unmet');await page.locator('#results').screenshot({path:join(output,`${browserName}-${layout}-unmet-shortage.png`)});assert.equal(await page.locator('#full-time').textContent(),formatDuration(0));assert.notEqual(await page.locator('#completion').textContent(),formatDuration(0));
   await page.screenshot({path:join(output,`${browserName}-${layout}-shortage.png`),fullPage:true});
   await page.locator('.seed-card [data-field="quantity"]').fill('90');assert.equal(await page.locator('#startup-rate').textContent(),'100%');assert.equal(await page.locator('#startup-missing').textContent(),'0 個');
   await page.locator('.seed-card [data-field="quantity"]').fill('91');assert.equal(await page.locator('#startup-active').textContent(),'90 / 90 区画');assert.equal(await page.locator('#startup-empty').textContent(),'0 区画');
   await page.locator('.seed-card [data-action="delete"]').click();await page.locator('#normal-plots').fill('8');
  });
  const pairs=crops.flatMap(c=>(c.hasQuality?['Q1','Q2','Q3','Q4','Q5']:['Q0']).map(q=>[c.id,q]));for(const [crop,q]of pairs.slice(0,WAREHOUSE_CAPACITY))await add(page,crop,q,1);
  await page.locator('#add-crop').selectOption(pairs[WAREHOUSE_CAPACITY][0]);await page.locator('#add-quality').selectOption(pairs[WAREHOUSE_CAPACITY][1]);
  await check(key('12枠表示・13枠目拒否'),async()=>{assert.equal(await page.locator('.seed-card').count(),WAREHOUSE_CAPACITY);assert.equal(await page.locator('#add-button').isDisabled(),true);assert.equal(await page.locator('#free-slots').textContent(),'空き 0 枠');});
  await add(page,pairs[0][0],pairs[0][1],2);
  await check(key('満杯でも既存枠合流可能'),async()=>assert.equal(await page.locator('.seed-card').first().locator('[data-field="quantity"]').inputValue(),'3'));
  await page.locator('.seed-card').first().locator('[data-action="delete"]').click();await add(page,pairs[WAREHOUSE_CAPACITY][0],pairs[WAREHOUSE_CAPACITY][1],1);
  await check(key('枠削除後の新規追加'),async()=>assert.equal(await page.locator('.seed-card').count(),WAREHOUSE_CAPACITY));
  await page.reload();await page.waitForSelector('body[data-ready="true"]');
  await check(key('12枠保存・区画と補正の復元'),async()=>{assert.equal(await page.locator('.seed-card').count(),WAREHOUSE_CAPACITY);assert.equal(await page.locator('#normal-plots').inputValue(),'8');assert.equal(await page.locator('#fertile-plots').inputValue(),'0');assert.equal(await page.locator('#growth').inputValue(),'8');assert.equal(await page.locator('#sowing').inputValue(),'III');assert.equal(await page.locator('#watering').inputValue(),'III');});
  await page.locator('#growth').fill('7.311');
  await check(key('職種入力精度違反でも倉庫保持'),async()=>{assert.equal(await page.locator('#app-message').isVisible(),true);assert.equal(await page.locator('.seed-card').count(),WAREHOUSE_CAPACITY);assert.equal(await page.locator('.live-badge').textContent(),'入力を確認');});
  await page.locator('#growth').fill('7.31');
  await check(key('エラー修正後に再計算復帰'),async()=>assert.equal(await page.locator('#app-message').isVisible(),false));
  const showcase=[slot('gold-wheat','Q3',60,0),slot('moon-flax','Q0',80,1),slot('red-radish','Q5',20,2),slot('pepe','Q2',35,3)];
  await page.evaluate(slots=>localStorage.setItem('azupro-seed-planner:v1',JSON.stringify({version:1,warehouse:{slots}})),showcase);await page.reload();await page.waitForSelector('body[data-ready="true"]');
  await page.locator('#normal-plots').fill('6');await page.locator('#fertile-plots').fill('2');await page.locator('#sowing').selectOption('I');await page.locator('#watering').selectOption('II');await page.locator('#growth').fill('7.31');await page.locator('#target-hours').fill('4');await page.locator('#target-minutes').fill('0');await page.locator('#high-quality').check();
  await check(key('文字表示でも全操作可能・横はみ出しなし'),async()=>{assert.equal(await page.locator('.seed-icon img').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await page.locator('#chart svg path').count(),2);});
  if(layout==='mobile')await check(key('320px幅でも横はみ出しなし・結果への代替導線'),async()=>{await page.setViewportSize({width:320,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await page.locator('.mobile-result-link').isVisible(),true);await page.setViewportSize(viewport);});
  await check(key('区画内訳の保存・復元、合計は保存しない'),async()=>{
   const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('azupro-seed-planner:farm:v1')));assert.deepEqual(saved,{version:1,normalPlots:6,fertilePlots:2});
   await page.reload();await page.waitForSelector('body[data-ready="true"]');assert.equal(await page.locator('#normal-plots').inputValue(),'6');assert.equal(await page.locator('#fertile-plots').inputValue(),'2');assert.equal(await page.locator('#total-plots').textContent(),'8');
   await page.locator('#sowing').selectOption('I');await page.locator('#watering').selectOption('II');await page.locator('#growth').fill('7.31');await page.locator('#target-hours').fill('4');await page.locator('#target-minutes').fill('0');await page.locator('#high-quality').check();
  });
  if(layout==='desktop')await check(key('768/1024/1280px幅で横スクロールなし・倉庫と結果は左右配置'),async()=>{
   for(const width of [768,1024,1280]){await page.setViewportSize({width,height:1080});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);const boxes=await page.locator('.warehouse-panel,.results-column').evaluateAll(nodes=>nodes.map(el=>({top:el.getBoundingClientRect().top,left:el.getBoundingClientRect().left})));assert.equal(boxes[0].top,boxes[1].top);assert.ok(boxes[1].left>boxes[0].left);}await page.setViewportSize(viewport);
  });
  if(layout==='desktop')await check(key('100%ズームで入力と2主指標を同時視認、拡大前の寸法を維持'),async()=>{
   await page.evaluate(()=>scrollTo(0,0));
   const state=await page.evaluate(()=>{const rect=id=>{const b=document.getElementById(id).getBoundingClientRect();return {top:b.top,bottom:b.bottom,left:b.left,right:b.right};};return {input:rect('add-form'),full:rect('full-time'),complete:rect('completion'),warehouse:rect('warehouse'),results:rect('results'),panelPadding:getComputedStyle(document.querySelector('.farm-panel')).paddingTop,gap:getComputedStyle(document.querySelector('.workspace')).columnGap,controlHeight:document.getElementById('normal-plots').getBoundingClientRect().height,scale:visualViewport.scale,zoom:getComputedStyle(document.documentElement).zoom};});
   assert.equal(state.scale,1);assert.equal(state.zoom,'1');assert.equal(state.warehouse.top,state.results.top);assert.ok(state.input.right<=state.results.left);assert.equal(state.panelPadding,'21px');assert.equal(state.gap,'22px');assert.ok(state.controlHeight<=45);
   for(const box of [state.input,state.full,state.complete]){assert.ok(box.top>=0);assert.ok(box.bottom<=viewport.height);}
  });
  await page.screenshot({path:join(output,`${browserName}-${layout}.png`),fullPage:true});
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:join(output,`${browserName}-${layout}-viewport.png`)});
  await page.locator('#results').screenshot({path:join(output,`${browserName}-${layout}-results.png`)});
  await page.locator('.seed-card').first().screenshot({path:join(output,`${browserName}-${layout}-card.png`)});
  if(layout==='desktop')await check(key('既存枠の数量編集中も2主指標を同時視認'),async()=>{
   const input=page.locator('.seed-card [data-field="quantity"]').first();await input.scrollIntoViewIfNeeded();
   for(const locator of [input,page.locator('#full-time'),page.locator('#completion')]){const rect=await locator.boundingBox();assert.ok(rect.y>=0&&rect.y+rect.height<=viewport.height);}
   const layoutState=await page.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight},zoom:getComputedStyle(document.documentElement).zoom,scale:visualViewport.scale,padding:getComputedStyle(document.querySelector('.farm-panel')).paddingTop,gap:getComputedStyle(document.querySelector('.workspace')).columnGap,inputHeight:document.getElementById('normal-plots').getBoundingClientRect().height,bodyFont:getComputedStyle(document.body).fontSize}));
   await writeFile(join(output,`${browserName}-adjusted-layout.json`),JSON.stringify(layoutState,null,2));
   await page.screenshot({path:join(output,`${browserName}-${layout}-editing-viewport.png`)});
  });

  const formValues=()=>page.evaluate(()=>Object.fromEntries(['normal-plots','fertile-plots','sowing','watering','growth','target-hours','target-minutes','high-quality'].map(id=>{const el=document.getElementById(id);return [id,el.type==='checkbox'?el.checked:el.value];})));
  let restoredForm,restoredStorage;
  await check(key('複数設定・種の作物/品質/数量/手動順を同時復元'),async()=>{
   await page.locator('#target-minutes').fill('15');await page.locator('.seed-card').first().locator('[data-action="down"]').click();restoredForm=await formValues();restoredStorage=await page.evaluate(()=>({...localStorage}));const full=await page.locator('#full-time').textContent();
   await page.reload();await page.waitForSelector('body[data-ready="true"]');assert.deepEqual(await formValues(),restoredForm);assert.deepEqual(await page.evaluate(()=>({...localStorage})),restoredStorage);assert.equal(await page.locator('#full-time').textContent(),full);assert.equal(await page.locator('#reduction').textContent(),'14.59%');assert.equal(await page.locator('#total-plots').textContent(),'8');
   const expected=JSON.parse(restoredStorage['azupro-seed-planner:v1']).warehouse.slots.sort((a,b)=>a.priority-b.priority);const actual=await page.locator('.seed-card').evaluateAll(cards=>cards.map(card=>({id:card.dataset.slotId,cropId:card.querySelector('[data-field="cropId"]').value,quality:card.querySelector('[data-field="quality"]').value,quantity:Number(card.querySelector('[data-field="quantity"]').value)})));assert.deepEqual(actual,expected.map(({id,cropId,quality,quantity})=>({id,cropId,quality,quantity})));
  });
  await check(key('全削除キャンセルではデータと設定を一切変更しない'),async()=>{page.once('dialog',dialog=>dialog.dismiss());await page.locator('#clear-warehouse').click();assert.deepEqual(await page.evaluate(()=>({...localStorage})),restoredStorage);assert.deepEqual(await formValues(),restoredForm);assert.equal(await page.locator('.seed-card').count(),4);});
  await check(key('全削除確定で空倉庫を保存し即時再計算、設定は保持'),async()=>{
   page.once('dialog',dialog=>dialog.accept());await page.locator('#clear-warehouse').click();assert.equal(await page.locator('.seed-card').count(),0);assert.equal(await page.locator('#clear-warehouse').isDisabled(),true);assert.equal(await page.locator('#total-seeds').textContent(),'0 個');assert.equal(await page.locator('#full-time').textContent(),formatDuration(0));assert.equal(await page.locator('#completion').textContent(),formatDuration(0));assert.deepEqual(await formValues(),restoredForm);
   const saved=await page.evaluate(()=>({...localStorage}));assert.deepEqual(JSON.parse(saved['azupro-seed-planner:v1']).warehouse,{slots:[]});for(const key of ['azupro-seed-planner:farm:v1','azupro-seed-planner:settings:v1'])assert.equal(saved[key],restoredStorage[key]);
   await page.screenshot({path:join(output,`${browserName}-${layout}-cleared.png`),fullPage:true});
  });
  await check(key('全削除後の更新でも空倉庫と全農園設定を維持'),async()=>{await page.reload();await page.waitForSelector('body[data-ready="true"]');assert.deepEqual(await formValues(),restoredForm);assert.equal(await page.locator('.seed-card').count(),0);assert.equal(await page.locator('#clear-warehouse').isDisabled(),true);});
  await check(key('全削除後の新規登録と再更新も正常'),async()=>{await add(page,'gold-wheat','Q1',2);await page.reload();await page.waitForSelector('body[data-ready="true"]');assert.equal(await page.locator('.seed-card').count(),1);assert.equal(await page.locator('.seed-card [data-field="quantity"]').inputValue(),'2');assert.equal(await page.locator('#clear-warehouse').isDisabled(),false);assert.deepEqual(await formValues(),restoredForm);});
  await page.getByRole('link',{name:'使い方',exact:true}).click();
  await check(key('操作説明へ遷移'),async()=>assert.match(await page.title(),/使い方/));
  await check(key('JS例外・外部通信なし'),async()=>{assert.deepEqual(pageErrors,[]);assert.deepEqual(external,[]);});
  await context.close();
 }
 // 心得の製品経路。Ⅱは暫定乗算モデルの検証であり実ゲーム検証ではない。
 for(const [layout,viewport]of [['desktop',{width:1440,height:1080}],['mobile',{width:390,height:844}]]){
  const c=await browser.newContext({viewport,locale:'ja-JP'}),p=await c.newPage(),errors=[],requests=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>requests.push([r.method(),r.url()]));
  await ready(p);await p.locator('#target-hours').fill('0');await p.locator('#target-minutes').fill('14');await add(p,'gold-wheat','Q1',5);
  await check(`${layout}: 心得3段階と未検証注記の初期状態`,async()=>{assert.deepEqual(await p.locator('#knowledge-stage option').allTextContents(),['未取得（0%）','農具の改良Ⅰ（5%）','農具の改良Ⅱ（仮）']);assert.equal(await p.locator('#knowledge-stage').inputValue(),'0');assert.equal(await p.locator('#knowledge-note').isHidden(),true);});
  for(const stage of [0,1,2]){
   await p.locator('#knowledge-stage').selectOption(String(stage));
   await check(`${layout}: 心得${stage}${stage===2?' 暫定乗算モデル':''} 全指標・色・グラフの即時更新`,async()=>{
    const d=[900,855,812.25][stage],full=stage!==2;
    for(const [id,seconds]of [['full-time',d],['mobile-full-time',d],['completion',2*d],['mobile-completion',2*d],['exhaustion',d],['total-plot-time',5*d],['average-time',5*d/4]])assert.equal(await p.locator('#'+id).textContent(),formatDuration(seconds));
    assert.equal(await p.locator('.seed-duration strong').textContent(),formatDuration(d));assert.equal(await p.locator('#reduction').textContent(),['0.00%','5.00%','9.75%'][stage]);
    assert.equal(await p.locator('#target-active').textContent(),`${full?4:1} / 4 区画`);assert.equal(await p.locator('#margin').textContent(),`${full?'余裕':'不足'} ${formatDuration(Math.abs(d-840))}`);
    assert.equal(await p.locator('#results').getAttribute('data-plan-state'),full?'achieved':'unmet');assert.equal(await p.locator('#target-verdict').getAttribute('data-status'),full?'full':'partial');
    assert.equal(await p.locator('#chart svg path').count(),2);assert.ok(Math.abs(Number(await p.locator('#chart line[stroke-dasharray]').getAttribute('x1'))-(64+840/(2*d*1.08)*432))<1e-9);assert.ok((await p.locator('#chart svg desc').textContent()).includes(formatDuration(2*d)));assert.ok((await p.locator('#chart-description').textContent()).includes(`目標到達時 ${full?4:1} 区画`));
    assert.equal(await p.locator('#knowledge-note').isVisible(),stage===2);if(stage===2)assert.match(await p.locator('#knowledge-note').textContent(),/未検証.*それぞれ乗算/);
    assert.equal(await p.locator('#startup-active').textContent(),'4 / 4 区画');assert.equal(await p.locator('#startup-missing').textContent(),'0 個');
   });
   await check(`${layout}: 心得${stage} 保存・復元と注記`,async()=>{
    const stored=await p.evaluate(()=>JSON.parse(localStorage.getItem('azupro-seed-planner:settings:v2')));assert.equal(stored.common.knowledgeStage,stage);assert.equal(stored.version,2);assert.equal(stored.calculationModel,'legacy-v1');assert.equal('knowledgeCoefficient'in stored.common,false);
    await p.reload();await p.waitForSelector('body[data-ready="true"]');assert.equal(await p.locator('#knowledge-stage').inputValue(),String(stage));assert.equal(await p.locator('#knowledge-note').isVisible(),stage===2);assert.equal(await p.locator('#full-time').textContent(),formatDuration([900,855,812.25][stage]));
   });
  }
  await check(`${layout}: 研究理論値のUI短縮率とカード成熟時間`,async()=>{
   await p.locator('#sowing').selectOption('III');await p.locator('#watering').selectOption('III');await p.locator('#growth').fill('10');await p.locator('#knowledge-stage').selectOption('1');assert.equal(await p.locator('#reduction').textContent(),'30.75%');assert.equal(await p.locator('.seed-duration strong').textContent(),formatDuration(623.295));
   await p.locator('#growth').fill('12');await p.locator('#knowledge-stage').selectOption('2');assert.equal(await p.locator('#reduction').textContent(),'35.67%');assert.equal(await p.locator('.seed-duration strong').textContent(),formatDuration(578.9718));
  });
  await check(`${layout}: 心得Ⅱ注記表示時のPC・スマートフォン配置`,async()=>{
   for(const width of layout==='desktop'?[1440,1280,1024,768]:[390,320]){await p.setViewportSize({width,height:viewport.height});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await p.locator('#knowledge-stage').isVisible(),true);assert.equal(await p.locator('#knowledge-note').isVisible(),true);}
   await p.setViewportSize(viewport);await p.screenshot({path:join(output,`${browserName}-knowledge-${layout}.png`),fullPage:true});
   if(layout==='desktop'){await p.evaluate(()=>scrollTo(0,0));for(const loc of [p.locator('#add-form'),p.locator('#full-time'),p.locator('#completion')]){const box=await loc.boundingBox();assert.ok(box.y>=0&&box.y+box.height<=viewport.height);}await p.screenshot({path:join(output,`${browserName}-knowledge-desktop-viewport.png`)});}
  });
  if(args['--import-fixture']){
   await p.waitForFunction(()=>document.getElementById('image-import')?.dataset.ready==='true');await p.locator('#image-import').evaluate(el=>el.open=true);
   const settingsKey='azupro-seed-planner:settings:v2';let prefs,warehouseBefore;
   await check(`${layout}: 画像取り込みで心得Ⅱと全設定を保持`,async()=>{
    prefs=await p.evaluate(k=>localStorage.getItem(k),settingsKey);warehouseBefore=await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:v1'));
    await p.locator('#import-file').setInputFiles(resolve(args['--import-fixture']));await p.waitForSelector('#import-review:not([hidden])',{timeout:90000});p.once('dialog',d=>d.accept());await p.locator('#import-apply').click();
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),settingsKey),prefs);assert.equal(await p.locator('#knowledge-stage').inputValue(),'2');assert.equal(await p.locator('#total-seeds').textContent(),'3,882 個');
   });
   await check(`${layout}: 画像取り込み後の心得変更とundoは現在の心得Ⅰを保持`,async()=>{
    await p.locator('#knowledge-stage').selectOption('1');const current=await p.evaluate(k=>localStorage.getItem(k),settingsKey);p.once('dialog',d=>d.accept());await p.locator('#import-undo').click();
    assert.equal(await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:v1')),warehouseBefore);assert.equal(await p.evaluate(k=>localStorage.getItem(k),settingsKey),current);assert.equal(await p.locator('#knowledge-stage').inputValue(),'1');assert.equal(await p.locator('#knowledge-note').isHidden(),true);
   });
   await p.locator('#knowledge-stage').selectOption('2');
  }
  await check(`${layout}: 全削除で心得と既存農園設定を保持`,async()=>{const before=await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v1'));p.once('dialog',d=>d.accept());await p.locator('#clear-warehouse').click();assert.equal(await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v1')),before);assert.equal(await p.locator('#knowledge-stage').inputValue(),'2');assert.equal(await p.locator('#knowledge-note').isVisible(),true);assert.equal(await p.locator('#total-seeds').textContent(),'0 個');});
  await check(`${layout}: 心得操作の外部通信・POST・JS例外なし`,async()=>{assert.deepEqual(errors,[]);assert.deepEqual(requests.filter(([method,url])=>method!=='GET'||(!url.startsWith(origin)&&!url.startsWith('blob:'+new URL(origin).origin+'/'))),[]);});
  await c.close();
 }
 for(const legacy of ['v1.0.0','v1.1.0']){
  const c=await browser.newContext();await c.addInitScript(version=>{
   localStorage.setItem('azupro-seed-planner:v1',JSON.stringify({version:1,warehouse:{...(version==='v1.0.0'?{capacity:12}:{}),slots:[{id:'old',cropId:'gold-wheat',quality:'Q1',quantity:5,priority:3}]}}));
   localStorage.setItem('azupro-seed-planner:farm:v1',JSON.stringify(version==='v1.0.0'?{version:1,plots:4}:{version:1,normalPlots:3,fertilePlots:1}));
   localStorage.setItem('azupro-seed-planner:settings:v1',JSON.stringify({version:1,sowing:'III',watering:'II',growthPercent:8.25,hours:4,minutes:30,highQuality:true}));
   window.beforeSettings=localStorage.getItem('azupro-seed-planner:settings:v1');
  },legacy);const p=await c.newPage();await ready(p);
  await check(`${legacy}: 旧保存の心得欠損は未取得・既存項目を復元し移行書込なし`,async()=>{assert.equal(await p.locator('#knowledge-stage').inputValue(),'0');assert.equal(await p.locator('#sowing').inputValue(),'III');assert.equal(await p.locator('#watering').inputValue(),'II');assert.equal(await p.locator('#growth').inputValue(),'8.25');assert.equal(await p.locator('#target-hours').inputValue(),'4');assert.equal(await p.locator('#target-minutes').inputValue(),'30');assert.equal(await p.locator('#high-quality').isChecked(),true);assert.equal(await p.locator('#total-seeds').textContent(),'5 個');assert.equal(await p.locator('#total-plots').textContent(),'4');assert.equal(await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v1')===window.beforeSettings),true);});await c.close();
 }
 for(const bad of [null,'2',3]){
  const c=await browser.newContext();await c.addInitScript(value=>{const raw=JSON.stringify({version:1,sowing:'III',watering:'III',growthPercent:10,hours:2,minutes:0,highQuality:true,knowledgeStage:value});localStorage.setItem('azupro-seed-planner:settings:v1',raw);window.badSettings=raw;},bad);const p=await c.newPage();await ready(p);
  await check(`不正心得${JSON.stringify(bad)}: 保存原本保護と画面内再計算`,async()=>{await p.locator('#knowledge-stage').selectOption('2');await add(p,'gold-wheat','Q1',4);assert.equal(await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v1')===window.badSettings),true);assert.match(await p.locator('#preferences-save-status').textContent(),/保護/);assert.equal(await p.locator('#full-time').textContent(),formatDuration(812.25));});await c.close();
 }
 if(args['--compare-layout']==='true'){
  const baselineRoot=resolve('test-results/phase2-owner-review/before-source');
  const baselineContext=await browser.newContext({viewport:{width:1440,height:1080},locale:'ja-JP'});const baselinePage=await baselineContext.newPage();
  const sources={'/':'docs/index.html','/index.html':'docs/index.html','/css/style.css':'docs/css/style.css','/js/app.js':'docs/js/app.js','/js/ui-model.js':'docs/js/ui-model.js'};
  await baselinePage.route('**/*',async route=>{const path=new URL(route.request().url()).pathname;if(sources[path])await route.fulfill({status:200,contentType:path.endsWith('.css')?'text/css':path.endsWith('.js')?'text/javascript':'text/html',body:await readFile(join(baselineRoot,sources[path]),'utf8')});else await route.continue();});
  await baselineContext.addInitScript(()=>{
   localStorage.setItem('azupro-seed-planner:v1',JSON.stringify({version:1,warehouse:{slots:[{id:'gold-wheatQ3',cropId:'gold-wheat',quality:'Q3',quantity:60,priority:0},{id:'moon-flaxQ0',cropId:'moon-flax',quality:'Q0',quantity:80,priority:1},{id:'red-radishQ5',cropId:'red-radish',quality:'Q5',quantity:20,priority:2},{id:'pepeQ2',cropId:'pepe',quality:'Q2',quantity:35,priority:3}]}}));
   localStorage.setItem('azupro-seed-planner:farm:v1',JSON.stringify({version:1,normalPlots:6,fertilePlots:2}));
  });
  await ready(baselinePage);await baselinePage.locator('#sowing').selectOption('I');await baselinePage.locator('#watering').selectOption('II');await baselinePage.locator('#growth').fill('7.31');await baselinePage.locator('#target-hours').fill('4');await baselinePage.locator('#high-quality').check();
  await baselinePage.evaluate(()=>scrollTo(0,0));
  await check('拡大前のUIも1440×1080・ズーム100%で再撮影',async()=>{
   const measurement=await baselinePage.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight},zoom:getComputedStyle(document.documentElement).zoom,scale:visualViewport.scale,padding:getComputedStyle(document.querySelector('.farm-panel')).paddingTop,gap:getComputedStyle(document.querySelector('.workspace')).columnGap,inputHeight:document.getElementById('normal-plots').getBoundingClientRect().height,bodyFont:getComputedStyle(document.body).fontSize}));
   assert.equal(measurement.zoom,'1');assert.equal(measurement.scale,1);assert.equal(measurement.padding,'21px');assert.equal(measurement.gap,'22px');assert.equal(measurement.bodyFont,'14px');
   await writeFile(join(output,`${browserName}-baseline-layout.json`),JSON.stringify(measurement,null,2));
   await baselinePage.screenshot({path:join(output,`${browserName}-desktop-before.png`),fullPage:true});await baselinePage.screenshot({path:join(output,`${browserName}-desktop-before-viewport.png`)});
  });await baselineContext.close();
 }
 const legacyContext=await browser.newContext();await legacyContext.addInitScript(()=>localStorage.setItem('azupro-seed-planner:farm:v1',JSON.stringify({version:1,plots:7})));const legacyPage=await legacyContext.newPage();await ready(legacyPage);
 await check('旧plots保存を通常7・沃土0へ移行',async()=>{assert.equal(await legacyPage.locator('#normal-plots').inputValue(),'7');assert.equal(await legacyPage.locator('#fertile-plots').inputValue(),'0');assert.equal(await legacyPage.locator('#total-plots').textContent(),'7');await legacyPage.locator('#fertile-plots').fill('2');const saved=await legacyPage.evaluate(()=>JSON.parse(localStorage.getItem('azupro-seed-planner:farm:v1')));assert.deepEqual(saved,{version:1,normalPlots:7,fertilePlots:2});});await legacyContext.close();
 const brokenFarmContext=await browser.newContext();await brokenFarmContext.addInitScript(()=>localStorage.setItem('azupro-seed-planner:farm:v1','{broken'));const brokenFarmPage=await brokenFarmContext.newPage();await ready(brokenFarmPage);
 await check('破損した区画保存値は上書きせず倉庫操作を継続',async()=>{await brokenFarmPage.locator('#fertile-plots').fill('2');await add(brokenFarmPage,'gold-wheat','Q1',1);assert.equal(await brokenFarmPage.evaluate(()=>localStorage.getItem('azupro-seed-planner:farm:v1')),'{broken');assert.match(await brokenFarmPage.locator('#farm-save-status').textContent(),/保護/);assert.equal(await brokenFarmPage.locator('#total-seeds').textContent(),'1 個');});await brokenFarmContext.close();
 const zeroContext=await browser.newContext();await zeroContext.addInitScript(()=>localStorage.setItem('azupro-seed-planner:farm:v1',JSON.stringify({version:1,normalPlots:0,fertilePlots:0})));const zeroPage=await zeroContext.newPage();await ready(zeroPage);
 await check('保存済み0+0から起動しても計算せず入力修正で復帰',async()=>{assert.equal(await zeroPage.locator('#total-plots').textContent(),'0');assert.equal(await zeroPage.locator('#full-time').textContent(),'—');assert.match(await zeroPage.locator('#app-message').textContent(),/合計0区画/);assert.doesNotMatch(await zeroPage.locator('#app-message').textContent(),/前回/);await zeroPage.locator('#fertile-plots').fill('4');assert.equal(await zeroPage.locator('#app-message').isVisible(),false);assert.equal(await zeroPage.locator('#target-active').textContent(),'0 / 4 区画');});await zeroContext.close();
 const brokenPreferencesContext=await browser.newContext();await brokenPreferencesContext.addInitScript(()=>localStorage.setItem('azupro-seed-planner:settings:v1','{broken'));const brokenPreferencesPage=await brokenPreferencesContext.newPage();await ready(brokenPreferencesPage);
 await check('破損した追加農園設定は保護し、倉庫と区画は利用可能',async()=>{await brokenPreferencesPage.locator('#growth').fill('8');await add(brokenPreferencesPage,'gold-wheat','Q1',1);assert.equal(await brokenPreferencesPage.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v1')),'{broken');assert.match(await brokenPreferencesPage.locator('#preferences-save-status').textContent(),/保護/);assert.equal(await brokenPreferencesPage.locator('#total-seeds').textContent(),'1 個');});await brokenPreferencesContext.close();
 const deniedContext=await browser.newContext();await deniedContext.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('denied','SecurityError');}}));const deniedPage=await deniedContext.newPage();await ready(deniedPage);
 await check('localStorageアクセス拒否でも農園設定と計算は利用可能',async()=>{await deniedPage.locator('#normal-plots').fill('2');await deniedPage.locator('#sowing').selectOption('III');await deniedPage.locator('#growth').fill('8.25');await add(deniedPage,'gold-wheat','Q1',4);assert.equal(await deniedPage.locator('#total-seeds').textContent(),'4 個');assert.notEqual(await deniedPage.locator('#full-time').textContent(),'—');assert.match(await deniedPage.locator('#save-status').textContent(),/保護/);});await deniedContext.close();
 const quotaPreserveContext=await browser.newContext();const preservePage=await quotaPreserveContext.newPage();await ready(preservePage);await add(preservePage,'gold-wheat','Q1',1);await preservePage.locator('#normal-plots').fill('4');await preservePage.locator('#growth').fill('0');
 await check('容量不足でも全3キーの正常保存値を保護',async()=>{const before=await preservePage.evaluate(()=>({...localStorage}));await preservePage.evaluate(()=>{Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError');};});await preservePage.locator('#normal-plots').fill('3');await preservePage.locator('#growth').fill('8');await preservePage.locator('.seed-card [data-field="quantity"]').fill('2');assert.equal(await preservePage.locator('#total-seeds').textContent(),'2 個');assert.deepEqual(await preservePage.evaluate(()=>({...localStorage})),before);assert.match(await preservePage.locator('#save-status').textContent(),/保存できません/);assert.match(await preservePage.locator('#preferences-save-status').textContent(),/保存できません/);});await quotaPreserveContext.close();
 const oldContext=await browser.newContext();await oldContext.addInitScript(()=>{localStorage.setItem('azupro-seed-planner:v1',JSON.stringify({version:1,warehouse:{capacity:12,slots:[{id:'old-stable',cropId:'gold-wheat',quality:'Q1',quantity:2,priority:9}]}}));localStorage.setItem('azupro-seed-planner:farm:v1',JSON.stringify({version:1,plots:7}));});const oldPage=await oldContext.newPage();await ready(oldPage);
 await check('旧倉庫capacity12・旧plotsを同時復元して正常編集',async()=>{assert.equal(await oldPage.locator('#normal-plots').inputValue(),'7');assert.equal(await oldPage.locator('#total-seeds').textContent(),'2 個');await oldPage.locator('.seed-card [data-field="quantity"]').fill('3');const saved=await oldPage.evaluate(()=>JSON.parse(localStorage.getItem('azupro-seed-planner:v1')));assert.equal(saved.warehouse.capacity,undefined);assert.equal(saved.warehouse.slots[0].id,'old-stable');assert.equal(saved.warehouse.slots[0].priority,9);assert.equal(saved.warehouse.slots[0].quantity,3);});await oldContext.close();
 // エラー経路は独立した保存領域で検証。
 const context=await browser.newContext();const page=await context.newPage();
 await context.addInitScript(()=>localStorage.setItem('azupro-seed-planner:v1','{broken'));
 await ready(page);await add(page,'gold-wheat','Q1',2);
 await check('破損保存値を自動上書きしない',async()=>{assert.equal(await page.evaluate(()=>localStorage.getItem('azupro-seed-planner:v1')),'{broken');assert.match(await page.locator('#save-status').textContent(),/保護/);});await context.close();
 const quotaContext=await browser.newContext();await quotaContext.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('test','QuotaExceededError');};});const quotaPage=await quotaContext.newPage();await ready(quotaPage);await add(quotaPage,'gold-wheat','Q1',3);
 await check('保存例外時も入力・計算を維持',async()=>{assert.equal(await quotaPage.locator('.seed-card').count(),1);assert.match(await quotaPage.locator('#save-status').textContent(),/保存できません/);assert.equal(await quotaPage.locator('#total-seeds').textContent(),'3 個');});await quotaContext.close();
 const missingContext=await browser.newContext();const missingPage=await missingContext.newPage();await missingPage.route('**/data/icon-manifest.json',async route=>{const response=await route.fetch();const m=await response.json();const e=m.entries.find(e=>e.cropId==='gold-wheat'&&e.quality==='Q1'&&e.itemType==='seed');Object.assign(e,{status:'registered',dbId:'test-fixture',officialName:'テスト用',filename:'missing-test.png'});await route.fulfill({response,json:m});});await ready(missingPage);await add(missingPage,'gold-wheat','Q1',4);
 await check('登録済み画像の実ファイル欠落も名称へ代替',async()=>{await missingPage.waitForFunction(()=>document.querySelector('.seed-icon')?.textContent==='金');assert.equal(await missingPage.locator('#total-seeds').textContent(),'4 個');});await missingContext.close();

 // New-user default and atomic setting updates are separate from legacy formula expectations.
 for(const [layout,viewport]of [['desktop',{width:1440,height:1080}],['mobile',{width:390,height:844}]]){
  const c=await freshContext({viewport}),p=await c.newPage();await ready(p);
  await check(`${layout}: 新規は第三報・評価0で旧設定を作らない`,async()=>{assert.match(await p.locator('#calculation-model').textContent(),/第三報/);assert.equal(await p.locator('#watering-rating').inputValue(),'0');assert.equal(await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v1')),null);assert.equal(JSON.parse(await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v2'))).calculationModel,'maturity-report3-v1');});
  await add(p,'gold-wheat','Q1',5);await p.locator('#sowing').selectOption('III');await p.locator('#watering').selectOption('III');await p.locator('#knowledge-stage').selectOption('1');await p.locator('#watering-rating').fill('63');
  await check(`${layout}: 新式の共通成熟時間・内部速度・区画結果`,async()=>{assert.equal(await p.locator('#watering-speed').textContent(),'+10.90%');assert.equal(await p.locator('.seed-duration strong').textContent(),'0時間10分21秒');assert.equal(await p.locator('#full-time').textContent(),'0時間10分21秒');assert.equal(await p.locator('#completion').textContent(),'0時間20分42秒');});
  await check(`${layout}: 新式不正入力と保存失敗で確定値を保持`,async()=>{const before=await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v2'));await p.locator('#watering-rating').fill('63.5');assert.equal(await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v2')),before);assert.equal(await p.locator('#full-time').textContent(),'0時間10分21秒');await p.locator('#watering-rating').fill('63');await p.evaluate(()=>{window.actualSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='azupro-seed-planner:settings:v2')throw Error('quota');return window.actualSet.call(this,k,v);};});await p.locator('#watering-rating').fill('64');assert.equal(await p.locator('#watering-rating').inputValue(),'63');assert.equal(await p.evaluate(()=>localStorage.getItem('azupro-seed-planner:settings:v2')),before);await p.evaluate(()=>Storage.prototype.setItem=window.actualSet);});
  await p.reload();await p.waitForSelector('body[data-ready="true"]');await check(`${layout}: 新方式の復元・推定表示と横はみ出し防止`,async()=>{assert.equal(await p.locator('#watering-rating').inputValue(),'63');await p.locator('#knowledge-stage').selectOption('2');assert.match(await p.locator('#knowledge-note').textContent(),/未検証.*合計10%/);await p.locator('#watering-rating').fill('70');assert.match(await p.locator('#rating-evidence').textContent(),/未検証/);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);});await c.close();
 }
}catch(error){if(checks.at(-1)?.pass!==false)checks.push({name:'操作フロー中の例外',pass:false,error:error.message});console.error(error);process.exitCode=1;}finally{
 const summary={browser:browserName,engine,target:args['--url']?'production':'local',basePath,version:browser.version(),checks:checks.length,passed:checks.filter(c=>c.pass).length,failed:checks.filter(c=>!c.pass).length,milliseconds:performance.now()-start,results:checks};
 await writeFile(join(output,`${browserName}-results.json`),JSON.stringify(summary,null,2));console.log(JSON.stringify({...summary,results:undefined}));await browser.close();await new Promise(resolve=>server.close(resolve));
}
