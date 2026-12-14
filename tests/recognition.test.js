import test from 'node:test';
import assert from 'node:assert/strict';
import {image} from '../docs/js/recognition/pixels.js';
import {recognizeQuality} from '../docs/js/recognition/quality.js';
import {recognizeQuantity} from '../docs/js/recognition/digits.js';
import {recognizeSlotQuantity} from '../docs/js/recognition/quantity.js';
import {draftFromRecognition,inspectImportRows} from '../docs/js/import-model.js';
import {readFileSync} from 'node:fs';

const cream=()=>{const im=image(104,30,3);im.data.fill(200);return im;};
test('品質非対応作物の無印だけをQ0として採用する',()=>{
 const roi=cream();
 assert.equal(recognizeQuality(roi,[104,30],false,[]).quality,0);
 for(const capability of [true,null])assert.equal(recognizeQuality(roi,[104,30],capability,[]).status,'hold');
});
test('品質非対応作物でも青い印の矛盾をQ0へ補正しない',()=>{
 const roi=cream();for(let y=10;y<20;y++)for(let x=45;x<55;x++)roi.data.set([80,100,200],(y*104+x)*3);
 assert.equal(recognizeQuality(roi,[104,30],false,[]).quality,null);
});
const assets=()=>({digits:Array.from({length:10},(_,digit)=>({digit:String(digit),gray:image(8,12,1)}))});
test('数字証拠のない帯を数量0として採用しない',()=>{
 const r=recognizeQuantity(cream(),assets());assert.equal(r.status,'hold');assert.equal(r.quantity,null);
});
test('数量帯を検出できない場合は別窓を試しても保留する',()=>{
 const src=image(320,240,3);src.data.fill(200);
 const r=recognizeSlotQuantity(src,[160,100],{unit:1},assets());assert.equal(r.status,'hold');assert.equal(r.quantity,null);
});
test('品質だけの保留は作物と4桁数量を保持し、一括反映を止める',()=>{
 const crops=JSON.parse(readFileSync(new URL('../docs/data/crops.json',import.meta.url)));
 const slots=Array.from({length:12},(_,i)=>({slot:i+1,occupancy:{status:i?'empty_candidate':'occupied'},after:{status:i?'empty':'recognized',cropId:i?null:'retchilf'},quality:{status:i?'not_applicable':'hold',quality:null},quantity:{status:i?'not_applicable':'recognized',quantity:i?null:'1040'},status:i?'empty':'review'}));
 const rows=draftFromRecognition({panel:{status:'candidate'},slots});
 assert.equal(rows[0].cropId,'retchilf');assert.equal(rows[0].quantity,'1040');assert.equal(rows[0].quality,'');assert.equal(inspectImportRows(rows,crops).partial,true);
 rows[0].quality='Q1';assert.equal(inspectImportRows(rows,crops).totalSeeds,1040);assert.equal(inspectImportRows(rows,crops).partial,false);
});
