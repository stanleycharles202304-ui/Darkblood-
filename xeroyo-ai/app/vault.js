// Encrypted storage on this device. A profile is one small row plus one row for each chat, setting and piece of data,
// every one of them sealed with AES-GCM under the profile's key. Saving writes only what changed.
const enc=new TextEncoder(),dec=new TextDecoder(),open=new Map();
export const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
export const b64=bytes=>btoa(String.fromCharCode(...bytes));
export const unb64=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
export async function sha(text){return b64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(text))));}
const wait=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
export function database(name){
  if(!open.has(name))open.set(name,new Promise((resolve,reject)=>{
    if(!globalThis.crypto?.subtle||!globalThis.indexedDB)
      return reject(new Error("Encrypted storage is unavailable. Use the installed app or HTTPS."));
    const req=indexedDB.open(name,2);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains("profiles"))db.createObjectStore("profiles",{keyPath:"id"});
      if(!db.objectStoreNames.contains("items"))db.createObjectStore("items",{keyPath:["owner","id"]}).createIndex("rev",["owner","rev"]);
    };
    // Another window with an older version of the app would otherwise block the update for ever.
    req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();open.delete(name);};resolve(req.result);};
    req.onblocked=()=>reject(new Error("Xeroyo was updated. Close its other windows and open it again."));
    req.onerror=()=>reject(new Error("Allow this app to store data on your device."));
  }).catch(e=>{open.delete(name);throw e;}));
  return open.get(name);
}
export const rows=async name=>wait((await database(name)).transaction("profiles").objectStore("profiles").getAll());
export const row=async(name,id)=>wait((await database(name)).transaction("profiles").objectStore("profiles").get(id));
export const count=async name=>wait((await database(name)).transaction("profiles").objectStore("profiles").count());
export async function derive(pw,salt,extractable=false){
  const material=await crypto.subtle.importKey("raw",enc.encode(pw),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt},material,
    {name:"AES-GCM",length:256},extractable,["encrypt","decrypt"]);
}
const about=(iv,label)=>({name:"AES-GCM",iv,additionalData:enc.encode(label)});
export async function seal(key,label,data){
  const iv=rnd(12);
  return {iv,data:await crypto.subtle.encrypt(about(iv,label),key,typeof data==="string"?enc.encode(data):data)};
}
export const unsealBytes=async(key,label,{iv,data})=>new Uint8Array(await crypto.subtle.decrypt(about(iv,label),key,data));
export const unseal=async(key,label,box)=>dec.decode(await unsealBytes(key,label,box));
const itemLabel=(owner,id)=>"xeroyo/2/"+owner+"/"+id;

// The items that were written after revision `since`: [[id,text or undefined]].
export async function readItems(name,owner,key,since=0){
  const db=await database(name),range=IDBKeyRange.bound([owner,since],[owner,Infinity],true);
  const list=await wait(db.transaction("items").objectStore("items").index("rev").getAll(range));
  let damaged=0;
  const out=await Promise.all(list.map(async x=>{
    if(!x.data)return [x.id,undefined];
    try{return [x.id,await unseal(key,itemLabel(owner,x.id),x)];}catch{damaged++;return null;}
  }));
  // One unreadable chat must not lock someone out of all others. A wrong key is noticed before this.
  if(damaged&&damaged===list.length)throw new Error("Your saved chats could not be read.");
  return Object.assign(out.filter(Boolean),{damaged});
}
// Writes a profile and its changed items in one step, or nothing. Returns false if another window saved first.
export async function commit(name,next,expected,key,put,drop,{replace=false}={}){
  const owner=next.id,rev=expected+1;
  const sealed=await Promise.all([...put].map(async([id,text])=>({owner,id,rev,...await seal(key,itemLabel(owner,id),text)})));
  const db=await database(name);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(["profiles","items"],"readwrite"),profiles=tx.objectStore("profiles"),items=tx.objectStore("items"),old=profiles.get(owner);
    let late=false;
    old.onsuccess=()=>{
      if((old.result?.rev||0)!==expected){late=true;return tx.abort();}
      profiles.put({...next,rev});
      if(replace)items.delete(IDBKeyRange.bound([owner],[owner,[]]));
      for(const x of sealed)items.put(x);
      // Other windows learn from this mark that the item was deleted.
      for(const id of drop)if(!replace)items.put({owner,id,rev});
    };
    tx.oncomplete=()=>resolve(true);
    tx.onabort=()=>late?resolve(false):reject(new Error("Could not save. Check storage space and try again."));
  });
}
export async function erase(name,owner){
  const db=await database(name);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(["profiles","items"],"readwrite");
    tx.objectStore("profiles").delete(owner);tx.objectStore("items").delete(IDBKeyRange.bound([owner],[owner,[]]));
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
}
// Tells the other windows of this profile that something was saved.
export function bell(name,heard){
  if(!globalThis.BroadcastChannel)return {ring(){},close(){}};
  const channel=new BroadcastChannel(name);channel.onmessage=()=>heard();
  return {ring:()=>channel.postMessage(1),close:()=>channel.close()};
}
