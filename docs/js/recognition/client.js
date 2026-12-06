import {crop} from './pixels.js';
import {WAREHOUSE_CAPACITY} from '../limits.js';
let assetsPromise;
const aborted=()=>new DOMException('取り込みをキャンセルしました','AbortError');
function check(signal){if(signal?.aborted)throw aborted();}
async function decode(blob){
 const url=URL.createObjectURL(blob),img=new Image();
 try{img.src=url;try{await img.decode();}catch{throw new Error('画像を読み込めませんでした。別のPNG・JPEG等の画像を選択してください');}if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>24_000_000)throw new RangeError('画像の寸法が大きすぎます（2,400万画素まで）');
  const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);const rgba=ctx.getImageData(0,0,canvas.width,canvas.height),data=new Uint8Array(canvas.width*canvas.height*3);
  for(let i=0;i<data.length/3;i++)for(let c=0;c<3;c++)data[i*3+c]=rgba.data[i*4+c];
  const result={w:canvas.width,h:canvas.height,c:3,data};canvas.width=canvas.height=0;return result;
 }finally{img.src='';URL.revokeObjectURL(url);}
}
async function assets(){
 if(!assetsPromise)assetsPromise=(async()=>{
  const manifestURL=new URL('../../data/recognition-manifest.json',import.meta.url),response=await fetch(manifestURL);if(!response.ok)throw new Error('認識用データを読み込めません。手動入力を利用できます。');
  const manifest=await response.json(),paths=[...manifest.crops.map(c=>c.path),...manifest.digits.map(d=>d.path),manifest.title];
  const decoded=Object.fromEntries(await Promise.all(paths.map(async path=>{const url=new URL(path,manifestURL);if(url.origin!==location.origin)throw new Error('認識資産の参照先が不正です');const r=await fetch(url);if(!r.ok)throw new Error('認識画像を読み込めません。手動入力を利用できます。');return [path,await decode(await r.blob())];})));
  return {manifest,decoded};
 })().catch(error=>{assetsPromise=undefined;throw error;});return assetsPromise;
}
async function preview(src,box){
 const image=crop(src,box),canvas=document.createElement('canvas');canvas.width=image.w;canvas.height=image.h;
 const data=new ImageData(image.w,image.h);for(let i=0;i<image.w*image.h;i++){for(let c=0;c<3;c++)data.data[i*4+c]=image.data[i*3+c];data.data[i*4+3]=255;}
 canvas.getContext('2d').putImageData(data,0,0);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=0;if(!blob)throw new Error('確認用画像を作成できませんでした');return URL.createObjectURL(blob);
}
export async function recognizeFile(file,{signal,onProgress=()=>{}}={}){
 const urls=[];let worker;
 try{
  check(signal);if(!file||!/^image\/(png|jpeg|webp|bmp)$/.test(file.type))throw new TypeError('PNG・JPEG・WebP・BMPの画像を選択してください');
  if(file.size>40*1024*1024)throw new RangeError('画像ファイルは40MB以下にしてください');
  onProgress('画像を読み込んでいます…');const source=await decode(file);check(signal);
  onProgress('認識用データを準備しています…');const refs=await assets();check(signal);
  const result=await new Promise((resolve,reject)=>{
   worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
   const cancel=()=>{worker.terminate();reject(aborted());};signal?.addEventListener('abort',cancel,{once:true});
   const finish=fn=>value=>{signal?.removeEventListener('abort',cancel);fn(value);};
   worker.onerror=finish(e=>reject(new Error('画像認識を実行できませんでした。手動入力を利用できます。')));
   worker.onmessage=event=>{
    const data=event.data;if(data.type==='ready'){const transferred=source.data.slice();worker.postMessage({type:'recognize',id:1,source:{...source,data:transferred}},[transferred.buffer]);}
    else if(data.type==='progress')onProgress(data.text);
    else if(data.type==='error')finish(reject)(new Error(data.message));
    else if(data.type==='result')finish(resolve)(data.result);
   };
   worker.postMessage({type:'init',...refs});
  });
  check(signal);
  if(result.panel?.status!=='candidate'||result.slots.length!==WAREHOUSE_CAPACITY)throw new Error('種倉庫全体を認識できませんでした。見出しと全枠が写った画像を選んでください。元の倉庫は変更していません。');
  for(const slot of result.slots){urls.push(await preview(source,slot.box));check(signal);}
  return {result,previews:urls};
 }catch(error){urls.forEach(url=>URL.revokeObjectURL(url));throw error;}
 finally{worker?.terminate();}
}
