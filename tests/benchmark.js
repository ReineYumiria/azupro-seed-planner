import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { simulate } from '../docs/js/simulator.js';
import { WAREHOUSE_CAPACITY } from '../docs/js/limits.js';
const crops=JSON.parse(readFileSync(new URL('../docs/data/crops.json',import.meta.url)));
const all=crops.flatMap(c=>(c.hasQuality?['Q1','Q2','Q3','Q4','Q5']:['Q0']).map(quality=>({id:`${c.id}-${quality}`,cropId:c.id,quality,quantity:10_000_000,priority:0})));
const cases={
 'single-billion':[{id:'single',cropId:'moon-flax',quality:'Q0',quantity:1_000_000_000,priority:0}],
 '12-crops':crops.map((c,i)=>({id:String(i),cropId:c.id,quality:c.hasQuality?'Q1':'Q0',quantity:10_000_000,priority:i})),
};
const modules={current:simulate};
if(process.argv.includes('--compare-base')){
 const base=execFileSync('git',['rev-list','--max-parents=0','HEAD'],{encoding:'utf8'}).trim();
 const source=name=>execFileSync('git',['show',`${base}:docs/js/${name}.js`],{encoding:'utf8'});
 const url=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
 const simulator=source('simulator').replace("'./calculator.js'",JSON.stringify(url(source('calculator')))).replace("'./seed-warehouse.js'",JSON.stringify(url(source('seed-warehouse'))));
 modules.baseline=(await import(url(simulator))).simulate;
}
for(const [version,engine] of Object.entries(modules))for(const [name,slots] of Object.entries(cases)){
 const input={warehouse:version==='baseline'?{capacity:WAREHOUSE_CAPACITY,slots}:{slots},crops,plots:1000};
 const times=[];let result;
 for(let i=0;i<24;i++){const begin=performance.now();result=engine(input);if(i>=3)times.push(performance.now()-begin);}
 times.sort((a,b)=>a-b);
 console.log(JSON.stringify({version,case:name,node:process.version,plots:1000,slots:slots.length,seeds:result.totalSeeds,completionSeconds:result.completionSeconds,samples:times.length,minMs:times[0],medianMs:times[Math.floor(times.length/2)],maxMs:times.at(-1)}));
}
assert.throws(()=>simulate({warehouse:{slots:all},crops,plots:1000}),/枠数/);
console.log(JSON.stringify({version:'current',case:'phase1-52-slots',result:'rejected-by-fixed-capacity'}));
if(modules.baseline){const begin=performance.now();const r=modules.baseline({warehouse:{capacity:WAREHOUSE_CAPACITY,slots:all},crops,plots:1000});console.log(JSON.stringify({version:'baseline',case:'phase1-52-slots',seeds:r.totalSeeds,ms:performance.now()-begin,completionSeconds:r.completionSeconds}));}
