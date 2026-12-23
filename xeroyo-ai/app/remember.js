// Trusted devices only. No password or provider key is stored here.
const marker="xeroyo.trusted";
function entry(value){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open("xeroyo.session",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("active");
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      try{
        const tx=db.transaction("active",value===undefined?"readonly":"readwrite");
        const store=tx.objectStore("active");
        const op=value===undefined?store.get(1):value===null?store.delete(1):store.put(value,1);
        tx.oncomplete=()=>resolve(op.result);
        tx.onabort=()=>reject(tx.error);
      }catch(e){reject(e);}finally{db.close();}
    };
  });
}
export async function forget(){
  localStorage.removeItem(marker);
  await entry(null);
}
export async function remember(data){
  const nonce=crypto.randomUUID();
  localStorage.removeItem(marker);
  await entry({...data,nonce});
  localStorage.setItem(marker,nonce);
}
export async function ticket(){
  const nonce=localStorage.getItem(marker);
  if(!nonce)return;
  const value=await entry();
  if(value?.nonce===nonce)return value;
}
export async function rememberShared(endpoint,token){
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const body=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(endpoint)},key,new TextEncoder().encode(token));
  await remember({endpoint,body,iv,key});
}
export async function readToken({endpoint,body,iv,key}){
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode(endpoint)},key,body));
}
