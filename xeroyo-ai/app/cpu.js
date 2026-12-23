// Text inference in a WebAssembly worker on devices without a compatible graphics adapter.
// Pinned public Qwen checkpoints. No chat text goes to the model download host.
import {Wllama} from "./vendor/wllama.js";
const models={
  "cpu-chat":{slug:"Qwen2.5-0.5B-Instruct",revision:"9217f5db79a29953eb74d5343926648285ec7e67",bytes:491400032},
  "cpu-code":{slug:"Qwen2.5-Coder-0.5B-Instruct",revision:"ebb2015119c907b064c512bf053e945850b5875f",bytes:491400064}
};
function cache(key,value) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open("xeroyo.weights",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("models");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction("models",value?"readwrite":"readonly"), os=tx.objectStore("models");
      const r=value?os.put(value,key):os.get(key);
      tx.oncomplete=()=>{db.close();resolve(r.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}
// Save small checkpoints before starting inference. A process restart can lose
// at most the current block. Never replace the account store or purge old models.
const BLOCK=8*1024*1024;
const partKey=(m,n)=>m.revision+"."+n;
const magic=async file=>file instanceof Blob && await file.slice(0,4).text()==="GGUF";
async function inspect(m){
  const old=await cache(m.revision);
  if(old?.size===m.bytes && await magic(old))return {file:old,bytes:m.bytes};
  const parts=[];
  let bytes=0;
  while(bytes<m.bytes){
    const piece=await cache(partKey(m,bytes));
    if(!(piece instanceof Blob)||piece.size!==Math.min(BLOCK,m.bytes-bytes)||(!bytes && !await magic(piece)))break;
    parts.push(piece);bytes+=piece.size;
  }
  return {parts,bytes,file:bytes===m.bytes?new Blob(parts):null};
}
export async function cpuStatus(target){
  const m=models[target],{bytes,file}=await inspect(m);
  return {saved:!!file,bytes,total:m.bytes};
}
async function loadFile(m,signal,progress){
  const {parts,bytes,file}=await inspect(m);
  if(file)return file;
  const storage=navigator.storage;
  await storage?.persist?.().catch(()=>false);
  const info=await storage?.estimate?.().catch(()=>null);
  if(info && info.quota-info.usage<m.bytes-bytes+16*1024*1024)
    throw Error("Not enough storage. Free up space without deleting Xeroyo, then retry.");
  const url="https://huggingface.co/Qwen/"+m.slug+"-GGUF/resolve/"+m.revision+"/"+m.slug.toLowerCase()+"-q4_k_m.gguf";
  const options={signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"};
  const r=await fetch(url,{...options,headers:bytes?{Range:"bytes="+bytes+"-"}:{}});
  if(!r.ok || !r.body)throw Error("The model host couldn’t finish the download. Retry when connected.");
  const reader=r.body.getReader();
  let offset=bytes,used=0,last=-1;
  try{
    if(r.status===206){
      const range=r.headers.get("Content-Range");
      if(range && range!=="bytes "+bytes+"-"+(m.bytes-1)+"/"+m.bytes)throw Error("Incorrect download range.");
      const length=r.headers.get("Content-Length");
      if(!range && Number(length)!==m.bytes-bytes)throw Error("Cannot verify the resumed model download.");
    }else if(r.status===200){offset=0;parts.length=0;}
    else throw Error("Unexpected model response.");
    let buffer=new Uint8Array(Math.min(BLOCK,m.bytes-offset));
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      if(offset+used+value.length>m.bytes)throw Error("Unexpected model size.");
      for(let pos=0;pos<value.length;){
        const n=Math.min(value.length-pos,buffer.length-used);
        buffer.set(value.subarray(pos,pos+n),used);used+=n;pos+=n;
        if(used===buffer.length){
          const piece=new Blob([buffer]);
          if(!offset && !await magic(piece))throw Error("Invalid model file.");
          await cache(partKey(m,offset),piece);
          parts.push(piece);offset+=used;used=0;
          buffer=new Uint8Array(Math.min(BLOCK,m.bytes-offset));
        }
      }
      const percent=Math.min(99,Math.floor(100*(offset+used)/m.bytes));
      if(last!==percent){progress(percent);last=percent;}
    }
    if(offset!==m.bytes)throw Error("Download interrupted. Retry to continue from the saved blocks.");
    const saved=await inspect(m);
    if(!saved.file)throw Error("Could not reopen the saved model. Check storage and retry.");
    return saved.file;
  }finally{await reader.cancel().catch(()=>{});}
}
async function getBlob(m,signal,progress){
  try{return await loadFile(m,signal,progress);}
  catch(e){
    if(e.name==="QuotaExceededError")throw Error("Storage full. Free up space and retry. Keep Xeroyo installed.");
    throw e;
  }
}
export async function startCPU(target,signal,progress,compact=false){
  const file=await getBlob(models[target],signal,progress);
  signal.throwIfAborted();
  progress(100);
  const w=new Wllama({default:new URL("./vendor/wllama.wasm",import.meta.url).href},{logger:{log(){},warn(){},debug(){},error(){}}});
  w.setCompat({wasm:new URL("./vendor/wllama-compat.wasm",import.meta.url).href});
  try {
    await w.loadModel([file],{n_ctx:compact?2048:4096,n_batch:compact?32:128,n_ubatch:compact?32:128,n_gpu_layers:0,n_threads:1,warmup:false});
    signal.throwIfAborted();
    return w;
  }catch(e){await w.exit().catch(()=>{});throw e;}
}
export async function* streamCPU(engine,msgs,sys,signal,code,compact=false){
  const messages=[{role:"system",content:sys},...msgs.map(m=>({role:m.role,content:m.text}))];
  const stream=await engine.createChatCompletion({messages,stream:true,abortSignal:signal,max_tokens:compact?(code?680:480):code?1300:900,temperature:code?0.12:0.45});
  for await(const chunk of stream){
    signal.throwIfAborted();
    yield chunk.choices[0]?.delta?.content||"";
  }
}
