import {loadPreferences,savePreferences,readPreferenceInputs} from './preferences.js';
import {loadPlotCounts,savePlotCounts,totalPlots} from './farm-plots.js';
import {simulate} from './simulator.js';
import {formatDuration} from './calculator.js';
import {WAREHOUSE_CAPACITY,LIMITS,TIME_SCALE,KNOWLEDGE_STAGES} from './limits.js';
import {addSeeds,removeSeeds,orderSlots,normalizeWarehouse} from './seed-warehouse.js';
import {loadWarehouse,saveWarehouse} from './storage.js';
import {validateCrops,validateIconManifest,qualitiesFor} from './master.js';
import {readFarmSettings,readPlotInputs,cropsInBagOrder,parseGrowthPercent,stepGrowthPercent,startupSummary,editSlot,moveSlot} from './ui-model.js';
const $=id=>document.getElementById(id);
const numberFormat=new Intl.NumberFormat('ja-JP');
const qualityNames={Q0:'品質なし',Q1:'☆1 普通',Q2:'☆2 上質',Q3:'☆3 極上',Q4:'☆4 逸品',Q5:'☆5 至高'};
let crops=[],displayCrops=[],manifest,warehouse={slots:[]},lastResult=null,settings=null,draggedId=null,saveBlocked=false,plotSaveBlocked=false,preferencesSaveBlocked=false;
let importUndo=null;
function replaceImported(next){
 if(saveBlocked)throw new Error('以前の保存データを保護しているため、画像による置換は実行できません');
 const clean=normalizeWarehouse(next,crops),before=normalizeWarehouse(warehouse,crops);
 try{saveWarehouse(window.localStorage,clean,crops);}catch{throw new Error('保存できなかったため置き換えませんでした');}
 warehouse=clean;importUndo=before;renderWarehouse();recalculate();$('save-status').textContent='取り込んだ種倉庫を保存しました。';$('save-status').classList.remove('error');
}
function undoImported(){
 if(!importUndo)return;const target=importUndo;replaceImported(target);importUndo=null;
}
const cropFor=id=>crops.find(c=>c.id===id);
function message(text){$('app-message').textContent=text;$('app-message').hidden=!text;}
function option(value,label){const el=document.createElement('option');el.value=value;el.textContent=label;return el;}
function fillQuality(select,cropId,current){
 const choices=qualitiesFor(cropFor(cropId));select.replaceChildren(...choices.map(q=>option(q,qualityNames[q])));
 select.value=choices.includes(current)?current:choices[0];select.disabled=choices.length===1;
}
function cropOptions(select,current){select.replaceChildren(...displayCrops.map(c=>option(c.id,c.name)));select.value=current??displayCrops[0].id;}
function markValidity(input){input.setAttribute('aria-invalid',String(!input.validity.valid));}
function getSettings(){
 const growth=$('growth');growth.setCustomValidity('');try{parseGrowthPercent(growth.value);}catch(error){growth.setCustomValidity(error.message);}
 updateGrowthButtons();
 const inputs=[...$('farm-settings').querySelectorAll('input,select')];inputs.forEach(markValidity);
 return readFarmSettings({normalPlots:$('normal-plots').value,fertilePlots:$('fertile-plots').value,sowing:$('sowing').value,watering:$('watering').value,knowledgeStage:$('knowledge-stage').value,growthPercent:$('growth').value,hours:$('target-hours').value,minutes:$('target-minutes').value});
}
function persist(){
 if(saveBlocked)return;
 try{saveWarehouse(window.localStorage,warehouse,crops);$('save-status').textContent='種倉庫をこのブラウザーに保存しました。作物・品質・数量・手動順を保存しています。';$('save-status').classList.remove('error');}
 catch{$('save-status').textContent='端末に保存できませんでした。入力はこの画面に保持しています。ページを閉じると失われる可能性があります。';$('save-status').classList.add('error');}
}
function currentPlotCounts(){return readPlotInputs({normalPlots:$('normal-plots').value,fertilePlots:$('fertile-plots').value});}
function updatePlotSummary(){
  try{const counts=currentPlotCounts();$('total-plots').textContent=String(totalPlots(counts));return counts;}
  catch{$('total-plots').textContent='—';return null;}
}
function persistPlots(counts){
  if(plotSaveBlocked)return;
  try{savePlotCounts(window.localStorage,counts);$('farm-save-status').textContent='通常区画数と沃土区画数を保存しました。合計は自動計算します。';$('farm-save-status').classList.remove('error');}
  catch{$('farm-save-status').textContent='区画設定を保存できませんでした。入力はこの画面に保持しています。';$('farm-save-status').classList.add('error');}
}
function currentPreferences(){return readPreferenceInputs({sowing:$('sowing').value,watering:$('watering').value,knowledgeStage:$('knowledge-stage').value,growthPercent:$('growth').value,hours:$('target-hours').value,minutes:$('target-minutes').value,highQuality:$('high-quality').checked});}
function persistPreferences(){
 if(preferencesSaveBlocked)return;
 let input;try{input=currentPreferences();}catch{return;}
 const status=$('preferences-save-status');
 try{savePreferences(window.localStorage,input);status.textContent='補正・目標時間・高品質優先設定を保存しました。';status.classList.remove('error');status.hidden=false;}
 catch{status.textContent='農園設定を保存できませんでした。画面内の入力は保持しています。';status.classList.add('error');status.hidden=false;}
}
function farmInputChanged(event){
 if(['normal-plots','fertile-plots'].includes(event.target.id)){const counts=updatePlotSummary();if(counts)persistPlots(counts);}
 persistPreferences();recalculate();
}
function durationText(seconds){return formatDuration(seconds);}
function recalculate(){
 updatePlotSummary();
 const stage=KNOWLEDGE_STAGES.find((_,i)=>String(i)===$('knowledge-stage').value);
 $('knowledge-note').hidden=!stage?.provisional;
 try{
  settings=getSettings();
  if($('warehouse-grid').querySelector('[aria-invalid="true"]'))throw new RangeError('種の数量を確認してください。最後に確定した計算結果を表示しています。');
  const result=simulate({warehouse,crops,plots:settings.plots,modifiers:settings.modifiers,highQuality:$('high-quality').checked,targetSeconds:settings.targetSeconds});
  lastResult=result;message('');$('results').dataset.planState=result.target.meetsFullDuration?'achieved':'unmet';$('results').classList.remove('result-stale');document.querySelector('.results-column').classList.remove('result-stale');
  $('results').setAttribute('aria-busy','false');$('reduction').replaceChildren(document.createTextNode(settings.reductionPercent.toFixed(2)),Object.assign(document.createElement('span'),{textContent:'%'}));
  $('full-time').textContent=durationText(result.fullOperationSeconds);$('mobile-full-time').textContent=durationText(result.fullOperationSeconds);document.querySelector('.live-badge').textContent='LIVE';
  $('target-label').textContent=durationText(result.target.seconds);
  $('margin').textContent=result.target.marginSeconds>=0?`余裕 ${durationText(result.target.marginSeconds)}`:`不足 ${durationText(-result.target.marginSeconds)}`;
  const verdict=$('target-verdict');verdict.dataset.status=result.target.status;
  verdict.textContent=result.totalSeeds===0?'種がありません。作物・品質・数量を選んで追加しましょう。':result.target.status==='full'?'✓ 目標時間まで、全区画の稼働を維持できます。':result.target.status==='partial'?'一部の区画が、目標時間より前に停止します。':'すべての区画が、目標時間より前に停止します。';
  if(result.totalSeeds>0&&result.target.activePlots===0&&result.target.status!=='all-stopped')verdict.textContent+=' 目標到達時点では全区画が停止しています。';
  $('total-seeds').textContent=`${numberFormat.format(result.totalSeeds)} 個`;
  $('target-active').textContent=`${result.target.activePlots} / ${settings.plots} 区画`;
  $('exhaustion').textContent=durationText(result.exhaustionSeconds);$('completion').textContent=durationText(result.completionSeconds);$('mobile-completion').textContent=durationText(result.completionSeconds);
  const startup=startupSummary(result,settings.plots);
  $('startup-active').textContent=`${startup.activePlots} / ${startup.totalPlots} 区画`;$('startup-rate').textContent=`${Number(startup.utilizationPercent.toFixed(2))}%`;
  $('startup-empty').textContent=`${startup.emptyPlots} 区画`;$('startup-missing').textContent=`${startup.missingSeeds} 個`;
  $('seed-shortage').textContent=startup.missingSeeds?`種が${startup.missingSeeds}個不足しているため、開始時から${startup.emptyPlots}区画が空きます。稼働中の作物は「全成熟完了時間」までに育ちます。`:'開始時からすべての区画で栽培できます。';
  $('total-plot-time').textContent=durationText(result.totalPlotSeconds);$('average-time').textContent=durationText(result.averageSeconds);
  for(const card of $('warehouse-grid').querySelectorAll('[data-slot-id]')){
   const slot=warehouse.slots.find(s=>s.id===card.dataset.slotId);card.querySelector('.seed-duration strong').textContent=durationText(result.durations[slot.cropId]);
  }
  renderChart(result,settings.plots);
 }catch(error){message(`${error.message} 入力済みの正常な種データは保持しています。${lastResult?'修正するまで前回の正常な計算結果を表示します。':'入力を修正すると計算結果を表示します。'}`);document.querySelector('.live-badge').textContent='入力を確認';document.querySelector('.results-column').classList.add('result-stale');$('results').classList.add('result-stale');$('results').setAttribute('aria-busy','false');}
}
function svgElement(tag,attrs={},text){const node=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value]of Object.entries(attrs))node.setAttribute(key,String(value));if(text!==undefined)node.textContent=text;return node;}
function axisTime(seconds){if(seconds===0)return '0';if(seconds<3600)return `${Math.round(seconds/60)}分`;const h=seconds/3600;return `${h>=100?Math.round(h):Number(h.toFixed(1))}h`;}
function renderChart(result,plots){
 const width=520,height=270,left=64,right=24,top=40,bottom=55,plotWidth=width-left-right,plotHeight=height-top-bottom;
 const maxTime=Math.max(result.completionSeconds,result.target.seconds,60)*1.08;
 const x=t=>left+(t/maxTime)*plotWidth,y=count=>top+plotHeight*(1-count/plots);
 const svg=svgElement('svg',{viewBox:`0 0 ${width} ${height}`,role:'img','aria-labelledby':'chart-title chart-desc'});
 svg.append(svgElement('title',{id:'chart-title'},'稼働区画数の推移'),svgElement('desc',{id:'chart-desc'},`横軸は経過時間、縦軸は稼働区画数。開始時${result.timeline[0].activePlots}区画、最終成熟まで${durationText(result.completionSeconds)}。目標${durationText(result.target.seconds)}の稼働数は${result.target.activePlots}区画。`));
 const levels=[...new Set([0,Math.ceil(plots/2),plots])];
 for(const count of levels){svg.append(svgElement('line',{x1:left,y1:y(count),x2:width-right,y2:y(count),stroke:'#354b46','stroke-width':1}),svgElement('text',{x:left-10,y:y(count)+4,'text-anchor':'end'},count));}
 const tickCount=window.matchMedia('(max-width:760px)').matches?2:3;
 for(let i=0;i<=tickCount;i++){const time=maxTime*i/tickCount;svg.append(svgElement('text',{x:x(time),y:height-23,'text-anchor':i===0?'start':i===tickCount?'end':'middle'},axisTime(time)));}
 svg.append(svgElement('text',{x:left,y:22},'区画'),svgElement('text',{x:width-right,y:height-7,'text-anchor':'end'},'経過時間'));
 let path=`M ${x(0)} ${y(result.timeline[0].activePlots)}`;
 for(const point of result.timeline.slice(1))path+=` H ${x(point.seconds)} V ${y(point.activePlots)}`;
 path+=` H ${x(maxTime)}`;
 const area=`${path} L ${x(maxTime)} ${y(0)} L ${x(0)} ${y(0)} Z`;
 svg.append(svgElement('path',{d:area,fill:'#a5d7bc','fill-opacity':'.09'}),svgElement('path',{d:path,fill:'none',stroke:'#a5d7bc','stroke-width':2.5,'stroke-linejoin':'round'}));
 const targetX=x(result.target.seconds);svg.append(svgElement('line',{x1:targetX,y1:top,x2:targetX,y2:y(0),stroke:'#d9e8a0','stroke-width':1.5,'stroke-dasharray':'4 5'}),svgElement('text',{x:targetX-5,y:top+12,'text-anchor':targetX<100?'start':'end'},'目標'));
 if(result.totalSeeds===0)svg.append(svgElement('text',{x:width/2,y:height/2,'text-anchor':'middle'},'種を追加すると推移を表示します'));
 $('chart').replaceChildren(svg);$('chart-description').textContent=`開始時 ${result.timeline[0].activePlots} 区画 → 目標到達時 ${result.target.activePlots} 区画。目標と停止が一致した区画は、稼働数に含みません。`;
}
function icon(cropId,quality){
 const wrapper=document.createElement('span');wrapper.className='seed-icon';wrapper.setAttribute('aria-hidden','true');
 const crop=cropFor(cropId);wrapper.textContent=crop.name.slice(0,1);
 return wrapper;
}
function button(label,action,title){const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.action=action;b.title=title;b.setAttribute('aria-label',title);return b;}
function renderWarehouse(focusId,focusAction){
 const slots=orderSlots(warehouse.slots,false),effective=orderSlots(warehouse.slots,$('high-quality').checked);
 const cards=slots.map((slot,index)=>{
  const card=document.createElement('article');card.className='seed-card';card.dataset.slotId=slot.id;card.dataset.quality=slot.quality;card.setAttribute('aria-label',`${index+1}枠目 ${cropFor(slot.cropId).name} ${qualityNames[slot.quality]}`);
  const top=document.createElement('div');top.className='seed-top';top.append(icon(slot.cropId,slot.quality));
  const ident=document.createElement('div');ident.className='seed-ident';ident.append(Object.assign(document.createElement('strong'),{textContent:cropFor(slot.cropId).name}),Object.assign(document.createElement('small'),{textContent:qualityNames[slot.quality]}));
  top.append(ident,Object.assign(document.createElement('span'),{className:'slot-number',textContent:`配置 ${String(index+1).padStart(2,'0')}`}));
  const fields=document.createElement('div');fields.className='seed-fields';
  for(const [field,labelText]of [['cropId','作物'],['quality','品質'],['quantity','数量']]){
   const label=document.createElement('label');label.textContent=labelText;if(field==='cropId')label.className='crop-field';
   const control=document.createElement(field==='quantity'?'input':'select');control.dataset.field=field;control.setAttribute('aria-label',`${index+1}枠目の${labelText}`);
   if(field==='cropId')cropOptions(control,slot.cropId);else if(field==='quality')fillQuality(control,slot.cropId,slot.quality);else{control.type='number';control.min='1';control.max=String(LIMITS.quantity);control.step='1';control.required=true;control.value=String(slot.quantity);}
   label.append(control);fields.append(label);
  }
  const duration=document.createElement('p');duration.className='seed-duration';duration.append('1個あたり ',Object.assign(document.createElement('strong'),{textContent:lastResult?durationText(lastResult.durations[slot.cropId]):'—'}));
  const actions=document.createElement('div');actions.className='seed-actions';const handle=button('⠿ 移動','drag',`${index+1}枠目をドラッグして移動`);handle.className='drag-handle';handle.draggable=true;
  const up=button('↑','up',`${index+1}枠目を上へ`);up.disabled=index===0;const down=button('↓','down',`${index+1}枠目を下へ`);down.disabled=index===slots.length-1;const remove=button('削除','delete',`${index+1}枠目を削除`);remove.className='delete-slot';actions.append(handle,up,down,remove);
  const rank=document.createElement('div');rank.className='sowing-order';rank.append(Object.assign(document.createElement('span'),{textContent:'播種順'}),Object.assign(document.createElement('strong'),{className:'sowing-rank',textContent:String(effective.findIndex(s=>s.id===slot.id)+1)}));
  card.append(top,rank,fields,duration,actions);return card;
 });
 for(let i=slots.length;i<WAREHOUSE_CAPACITY;i++){const empty=document.createElement('div');empty.className='empty-slot';empty.append(Object.assign(document.createElement('span'),{textContent:'＋'}),document.createTextNode('空き枠'),Object.assign(document.createElement('small'),{textContent:String(i+1).padStart(2,'0')}));cards.push(empty);}
 $('warehouse-grid').replaceChildren(...cards);$('warehouse-count').textContent=`${slots.length} / ${WAREHOUSE_CAPACITY} 枠`;$('free-slots').textContent=`空き ${WAREHOUSE_CAPACITY-slots.length} 枠`;$('clear-warehouse').disabled=slots.length===0;updateAddState();
 if(focusId){const card=[...$('warehouse-grid').children].find(el=>el.dataset.slotId===focusId);const target=card?.querySelector(`[data-action="${focusAction}"]`)??card?.querySelector('select');(target&&!target.disabled?target:card?.querySelector('select'))?.focus();}
}
function updateAddState(){const pair=warehouse.slots.some(s=>s.cropId===$('add-crop').value&&s.quality===$('add-quality').value);const full=warehouse.slots.length>=WAREHOUSE_CAPACITY;const b=$('add-button');b.disabled=full&&!pair;b.textContent=pair?'＋ 既存枠に合流':'＋ 種を追加';$('add-help').textContent=full&&!pair?'12枠使用中です。既存と同じ作物・品質を選ぶか、枠を削除してください。':'同じ作物・品質は自動で合流します。';}
function commit(next,focusId,focusAction){warehouse=next;renderWarehouse(focusId,focusAction);persist();recalculate();}
function updateGrowthButtons(){
 try{const rate=parseGrowthPercent($('growth').value);$('growth-up').disabled=rate>=LIMITS.growthBasisPoints/10_000;$('growth-down').disabled=rate<=0;}
 catch{$('growth-up').disabled=true;$('growth-down').disabled=true;}
}
function stepGrowth(direction){try{$('growth').value=stepGrowthPercent($('growth').value,direction);$('growth').dispatchEvent(new Event('input',{bubbles:true}));}catch(error){message(error.message);}}
function bind(){
 $('clear-warehouse').addEventListener('click',()=>{if(!warehouse.slots.length)return;const count=warehouse.slots.reduce((sum,slot)=>sum+slot.quantity,0);if(window.confirm(`種倉庫の全${warehouse.slots.length}枠・${numberFormat.format(count)}個の種を削除しますか？\n農園設定・目標時間・高品質優先は変更しません。`))commit({slots:[]});});
 $('growth-up').addEventListener('click',()=>stepGrowth(1));$('growth-down').addEventListener('click',()=>stepGrowth(-1));
 $('growth').addEventListener('keydown',event=>{if(['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();stepGrowth(event.key==='ArrowUp'?1:-1);}});
 $('farm-settings').addEventListener('submit',event=>event.preventDefault());$('farm-settings').addEventListener('input',farmInputChanged);$('farm-settings').addEventListener('change',farmInputChanged);
 $('high-quality').addEventListener('change',()=>{persistPreferences();renderWarehouse();recalculate();});
 $('add-crop').addEventListener('change',()=>{fillQuality($('add-quality'),$('add-crop').value,$('add-quality').value);updateAddState();});$('add-quality').addEventListener('change',updateAddState);
 $('add-form').addEventListener('submit',event=>{event.preventDefault();try{
  const input=$('add-quantity');markValidity(input);if(!input.validity.valid||!input.value.trim())throw new RangeError('追加数量は1以上の整数で入力してください');
  const candidate={cropId:$('add-crop').value,quality:$('add-quality').value,quantity:Number(input.value),priority:warehouse.slots.length?Math.min(Math.max(...warehouse.slots.map(s=>s.priority))+1,LIMITS.priority):0};
  commit(addSeeds(warehouse,candidate,crops));
 }catch(error){message(error.message);}});
 $('warehouse-grid').addEventListener('input',event=>{const input=event.target;if(input.dataset.field!=='quantity')return;const id=input.closest('[data-slot-id]').dataset.slotId;
  try{markValidity(input);if(!input.validity.valid||!input.value.trim())throw new RangeError('種の数量は1以上の整数で入力してください');warehouse=editSlot(warehouse,id,{quantity:Number(input.value)},crops);persist();recalculate();}
  catch(error){input.setAttribute('aria-invalid','true');message(`${error.message} 正常な数量と前回の計算結果を保持しています。`);document.querySelector('.live-badge').textContent='入力を確認';document.querySelector('.results-column').classList.add('result-stale');$('results').classList.add('result-stale');}
 });
 $('warehouse-grid').addEventListener('change',event=>{const control=event.target,field=control.dataset.field;if(!['cropId','quality'].includes(field))return;const id=control.closest('[data-slot-id]').dataset.slotId,slot=warehouse.slots.find(s=>s.id===id);
  try{const patch=field==='cropId'?{cropId:control.value,quality:qualitiesFor(cropFor(control.value)).includes(slot.quality)?slot.quality:qualitiesFor(cropFor(control.value))[0]}:{quality:control.value};commit(editSlot(warehouse,id,patch,crops));}catch(error){message(error.message);renderWarehouse();}
 });
 $('warehouse-grid').addEventListener('click',event=>{const b=event.target.closest('button[data-action]');if(!b||b.disabled||b.dataset.action==='drag')return;const id=b.closest('[data-slot-id]').dataset.slotId;try{
  if(b.dataset.action==='delete')commit(removeSeeds(warehouse,id,crops));else{const slots=orderSlots(warehouse.slots,false),index=slots.findIndex(s=>s.id===id);commit(moveSlot(warehouse,id,index+(b.dataset.action==='up'?-1:1),crops),id,b.dataset.action);}
 }catch(error){message(error.message);}});
 $('warehouse-grid').addEventListener('dragstart',event=>{const handle=event.target.closest('[data-action="drag"]');if(!handle){event.preventDefault();return;}draggedId=handle.closest('[data-slot-id]').dataset.slotId;event.dataTransfer.setData('text/plain',draggedId);event.dataTransfer.effectAllowed='move';});
 $('warehouse-grid').addEventListener('dragover',event=>{const card=event.target.closest('[data-slot-id]');if(card&&draggedId){event.preventDefault();card.classList.add('drag-over');}});
 $('warehouse-grid').addEventListener('dragleave',event=>event.target.closest('[data-slot-id]')?.classList.remove('drag-over'));
 $('warehouse-grid').addEventListener('drop',event=>{event.preventDefault();const card=event.target.closest('[data-slot-id]');if(card&&draggedId){const index=orderSlots(warehouse.slots,false).findIndex(s=>s.id===card.dataset.slotId);try{commit(moveSlot(warehouse,draggedId,index,crops));}catch(error){message(error.message);}}draggedId=null;document.querySelectorAll('.drag-over').forEach(el=>el.classList.remove('drag-over'));});
 $('warehouse-grid').addEventListener('dragend',()=>{draggedId=null;document.querySelectorAll('.drag-over').forEach(el=>el.classList.remove('drag-over'));});
}
async function start(){
 try{
  const response=await fetch('data/crops.json');if(!response.ok)throw new Error('作物データを読み込めませんでした');
  crops=validateCrops(await response.json());displayCrops=cropsInBagOrder(crops);
  try{const r=await fetch('data/icon-manifest.json');if(!r.ok)throw new Error();manifest=validateIconManifest(await r.json(),crops);}
  catch{manifest={entries:[]};$('icon-status').hidden=false;$('icon-status').textContent='画像データを読み込めませんでした。名称表示で手動入力・計算を利用できます。';}
  try{warehouse=loadWarehouse(window.localStorage,crops);}catch{saveBlocked=true;$('save-status').textContent='保存データを読み込めませんでした。以前の保存値は保護し、この画面の操作では上書きしません。';$('save-status').classList.add('error');}
  try{const counts=loadPlotCounts(window.localStorage);$('normal-plots').value=String(counts.normalPlots);$('fertile-plots').value=String(counts.fertilePlots);}
  catch{plotSaveBlocked=true;$('farm-save-status').textContent='区画の保存データを読み込めませんでした。以前の保存値を保護し、区画設定はこの画面内だけで変更します。';$('farm-save-status').classList.add('error');}
  $('knowledge-stage').replaceChildren(...KNOWLEDGE_STAGES.map((entry,i)=>option(String(i),entry.label)));
  try{const saved=loadPreferences(window.localStorage);$('knowledge-stage').value=String(saved.knowledgeStage);$('sowing').value=saved.sowing;$('watering').value=saved.watering;$('growth').value=String(saved.growthPercent);$('target-hours').value=String(saved.hours);$('target-minutes').value=String(saved.minutes);$('high-quality').checked=saved.highQuality;}
  catch{preferencesSaveBlocked=true;const status=$('preferences-save-status');status.textContent='農園設定の保存データを読み込めませんでした。元の保存値を保護し、この画面内だけで設定を変更します。';status.hidden=false;status.classList.add('error');}
  $('normal-plots').max=String(LIMITS.plots);$('fertile-plots').max=String(LIMITS.plots);$('growth').max=String(LIMITS.growthBasisPoints/100);$('target-hours').max=String(Math.floor(LIMITS.targetSeconds/3600));$('add-quantity').max=String(LIMITS.quantity);
  cropOptions($('add-crop'));fillQuality($('add-quality'),$('add-crop').value);bind();renderWarehouse();recalculate();document.body.dataset.ready='true';
  import('./image-import.js').then(({initImageImport})=>initImageImport({root:$('image-import'),crops:displayCrops,getWarehouse:()=>warehouse,applyWarehouse:replaceImported,undoImport:undoImported,hasUndo:()=>importUndo!==null})).catch(()=>{$('import-status').textContent='画像取り込みを準備できませんでした。手動入力を利用できます。';});
 }catch(error){message(`起動できませんでした。${error.message} ローカルではHTTPサーバー経由で開いてください。`);$('results').setAttribute('aria-busy','false');}
}
start();
