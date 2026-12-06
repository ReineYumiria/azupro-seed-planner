import {recognizeFile} from './recognition/client.js';
import {draftFromRecognition,inspectImportRows,validatedImport} from './import-model.js';
import {qualitiesFor} from './master.js';
import {LIMITS} from './limits.js';
export function initImageImport({root,crops,getWarehouse,applyWarehouse,undoImport,hasUndo}){
 const $=id=>root.querySelector('#'+id);let controller=null,rows=null,urls=[],generation=0;
 const cropFor=id=>crops.find(c=>c.id===id);
 function release(){urls.forEach(url=>URL.revokeObjectURL(url));urls=[];$('import-rows').replaceChildren();}
 function notify(text,error=false){$('import-status').textContent=text;$('import-status').classList.toggle('error',error);}
 function cancel(){generation++;controller?.abort();controller=null;rows=null;release();$('import-review').hidden=true;$('import-cancel').hidden=true;$('import-file').value='';notify('取り込みをキャンセルしました。種倉庫は変更していません。');}
 function summary(){
  if(!rows)return;
  const check=inspectImportRows(rows,crops);$('import-summary').textContent=`使用 ${check.used}/12枠・${check.partial?'確認できた分のみ ':''}${check.totalSeeds.toLocaleString('ja-JP')}個${check.partial?'（種総数は未確定）':''}`;
  $('import-errors').textContent=check.errors.join('。');$('import-duplicates').hidden=!check.duplicates.length;
  $('import-apply').disabled=check.errors.length>0||(check.duplicates.length>0&&!$('import-duplicate-ack').checked);
  for(const row of rows){const card=$('import-rows').children[row.slot-1];let valid=!row.used;
   if(row.used)valid=!inspectImportRows(rows.map(r=>r.slot===row.slot?r:{...r,used:false}),crops).errors.length;
   card.dataset.state=!row.used?'empty':valid?'recognized':row.cropId?'review':'unknown';card.querySelector('.import-row-state').textContent=!row.used?'空き枠':valid?(row.corrected?'確認・修正済み':'認識済み'):(row.cropId?'要確認':'判別不能');
  }
 }
 function qualityOptions(select,row){
  const crop=cropFor(row.cropId),options=crop?qualitiesFor(crop):[];select.replaceChildren(new Option('品質を選択',''),...options.map(q=>new Option(q==='Q0'?'品質なし':`☆${q.slice(1)}`,q)));
  if(crop&&!crop.hasQuality)row.quality='Q0';select.value=row.quality;select.disabled=!row.used||!crop||!crop.hasQuality;
 }
 function render(resetScroll=false){
  $('import-rows').replaceChildren(...rows.map(row=>{
   const card=document.createElement('article');card.className='import-row';card.dataset.importSlot=row.slot;
   const top=document.createElement('div');top.className='import-row-top';const img=document.createElement('img');img.src=urls[row.slot-1];img.alt=`元画像の${row.slot}枠目`;img.width=92;img.height=95;
   const heading=document.createElement('div');heading.append(Object.assign(document.createElement('strong'),{textContent:`配置 ${row.slot}`}));const state=document.createElement('p');state.className='import-row-state';heading.append(state);top.append(img,heading);
   const label=document.createElement('label');label.className='import-used';const used=document.createElement('input');used.type='checkbox';used.checked=row.used;used.dataset.field='used';used.setAttribute('aria-label',`${row.slot}枠目を使用する`);label.append(used,'使用中');
   const fields=document.createElement('div');fields.className='import-fields';
   for(const [field,title] of [['cropId','作物'],['quality','品質'],['quantity','数量']]){
    const l=document.createElement('label');l.textContent=title;const input=document.createElement(field==='quantity'?'input':'select');input.dataset.field=field;input.setAttribute('aria-label',`取り込み${row.slot}枠目の${title}`);
    if(field==='cropId'){input.append(new Option('作物を選択',''),...crops.map(c=>new Option(c.name,c.id)));input.value=row.cropId;}
    else if(field==='quality')qualityOptions(input,row);
    else{input.type='number';input.min='1';input.max=String(LIMITS.quantity);input.step='1';input.value=row.quantity;input.inputMode='numeric';}
    if(!row.used)input.disabled=true;l.append(input);fields.append(l);
   }
   const hint=document.createElement('p');hint.className='field-help';const hints=[];
   if(row.used&&!row.cropId&&row.candidate.cropId)hints.push(`作物候補：${cropFor(row.candidate.cropId)?.name??'不明'}`);
   if(row.used&&!row.quantity&&row.candidate.quantity)hints.push(`数量候補：${row.candidate.quantity}（未確定）`);
   hint.textContent=hints.join(' ／ ');card.append(top,label,fields,hint);return card;
  }));if(resetScroll)$('import-rows').scrollTop=0;summary();
 }
 async function input(file){
  controller?.abort();controller=new AbortController();const own=controller,seq=++generation;release();rows=null;
  root.open=true;$('import-review').hidden=true;$('import-cancel').hidden=false;$('import-duplicate-ack').checked=false;
  try{
   const response=await recognizeFile(file,{signal:own.signal,onProgress:text=>{if(seq===generation)notify(text);}});
   if(seq!==generation){response.previews.forEach(URL.revokeObjectURL);return;}
   urls=response.previews;rows=draftFromRecognition(response.result);$('import-review').hidden=false;render(true);notify('認識結果を確認してください。まだ種倉庫は変更していません。');
  }catch(error){if(seq!==generation)return;rows=null;release();$('import-review').hidden=true;notify(error.name==='AbortError'?'取り込みをキャンセルしました。':`${error.message} 手動入力は引き続き利用できます。`,error.name!=='AbortError');}
  finally{if(seq===generation){controller=null;$('import-file').value='';if(!rows)$('import-cancel').hidden=true;}}
 }
 $('import-file').addEventListener('change',e=>{if(e.target.files[0])input(e.target.files[0]);});
 document.addEventListener('paste',e=>{const f=Array.from(e.clipboardData?.items||[]).find(i=>i.kind==='file'&&i.type.startsWith('image/'))?.getAsFile()||Array.from(e.clipboardData?.files||[]).find(f=>f.type.startsWith('image/'));if(f){e.preventDefault();input(f);}});
 $('import-drop').addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('import-drop').classList.add('drag-over');}});
 $('import-drop').addEventListener('dragleave',()=>$('import-drop').classList.remove('drag-over'));
 $('import-drop').addEventListener('drop',e=>{const file=e.dataTransfer.files[0];if(file){e.preventDefault();$('import-drop').classList.remove('drag-over');input(file);}});
 $('import-cancel').addEventListener('click',cancel);
 $('import-rows').addEventListener('input',e=>{
  const field=e.target.dataset.field;if(!field||!rows)return;const card=e.target.closest('[data-import-slot]'),row=rows[Number(card.dataset.importSlot)-1];
  row[field]=field==='used'?e.target.checked:e.target.value;row.corrected=true;$('import-duplicate-ack').checked=false;
  if(field==='used'||field==='cropId')render();else summary();
 });
 $('import-duplicate-ack').addEventListener('change',summary);
 $('import-apply').addEventListener('click',()=>{
  try{
   const next=validatedImport(rows,crops,{ackDuplicates:$('import-duplicate-ack').checked}),before=getWarehouse();
   const prompt=next.used?`現在の${before.slots.length}枠を、確認した${next.warehouse.slots.length}枠・${next.totalSeeds.toLocaleString('ja-JP')}個の種で置き換えますか？`:`全空の画像です。現在の種倉庫${before.slots.length}枠を空にしますか？`;
   if(!window.confirm(prompt+'\n加算ではなく全体の置き換えです。農園設定・目標時間・高品質優先は変更しません。'))return;
   applyWarehouse(next.warehouse);rows=null;release();$('import-review').hidden=true;$('import-cancel').hidden=true;$('import-undo').hidden=!hasUndo();notify('種倉庫を置き換え、作付計画を再計算して保存しました。');
  }catch(error){notify(`${error.message} 元の種倉庫は保持しています。`,true);}
 });
 $('import-undo').addEventListener('click',()=>{
  if(!hasUndo())return;
  if(!window.confirm('現在の倉庫を、直前の取り込み前の倉庫へ戻しますか？取り込み後の手動変更も置き換わります。農園設定は変更しません。'))return;
  try{undoImport();$('import-undo').hidden=true;notify('取り込み前の倉庫へ戻し、再計算・保存しました。');}catch(error){notify(`${error.message} 現在の種倉庫は保持しています。`,true);}
 });
 root.dataset.ready='true';return {cancel};
}
