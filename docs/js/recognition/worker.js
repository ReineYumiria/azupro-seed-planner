import {prepareAssets,recognize} from './engine.js';
let assets;
self.onmessage=e=>{
  const {type,id}=e.data;
  try{
    if(type==='init'){assets=prepareAssets(e.data.manifest,e.data.decoded);self.postMessage({type:'ready'});}
    else if(type==='recognize'){
      if(!assets)throw new Error('参照の準備ができていません');
      const result=recognize(e.data.source,assets,text=>self.postMessage({type:'progress',id,text}));
      self.postMessage({type:'result',id,result});
    }
  }catch(error){self.postMessage({type:'error',id,message:String(error.message||error)});}
};
