import {ticket,remember,forget} from "./remember.js";
import {merge} from "./merge.js";
// Device-local accounts. The IDB value contains an authenticated, encrypted
// snapshot. Local metadata includes username, revision, salt, an optional email lookup tag and a wrapped key.
const enc = new TextEncoder(), dec = new TextDecoder();
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
const idFor = name => name.trim().toLowerCase();
const invalid = () => new Error("Check your username and password. A profile from a different device needs a backup or shared sign-in.");
const b64 = bytes => btoa(String.fromCharCode(...bytes));
async function emailTag(email){
  if(!email)return undefined;
  return b64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode("xeroyo-local:"+idFor(email)))));
}
// Older records are indexed after a successful username sign-in. Never try
// to open unrelated profiles or use an unverified email to reset a password.
async function byEmail(email){
  const tag=await emailTag(email),db=await database();
  return new Promise((resolve,reject)=>{
    const cursor=db.transaction("profiles").objectStore("profiles").openCursor();
    let match;
    cursor.onerror=()=>reject(cursor.error);
    cursor.onsuccess=()=>{
      const item=cursor.result;
      if(!item){resolve(match);return;}
      if(item.value.emailTag===tag){
        if(match){reject(Error("Several profiles use that email. Sign in with your username."));return;}
        match=item.value;
      }
      item.continue();
    };
  });
}
let dbPromise;
function database() {
  if (!dbPromise) dbPromise = new Promise((resolve,reject) => {
    if (!globalThis.crypto?.subtle || !globalThis.indexedDB)
      return reject(new Error("Encrypted storage is unavailable. Use the installed app or HTTPS."));
    const req = indexedDB.open("xeroyo.accounts",1);
    req.onupgradeneeded = () => req.result.createObjectStore("profiles",{keyPath:"id"});
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error("Allow this app to store data on your device."));
  });
  return dbPromise;
}
async function read(id) {
  const db = await database();
  return new Promise((resolve,reject) => {
    const os = db.transaction("profiles").objectStore("profiles");
    const req = id ? os.get(id) : os.count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export const profileCount = () => read();
async function commit(row, rev) {
  const db = await database();
  return new Promise((resolve,reject) => {
    const tx = db.transaction("profiles","readwrite");
    const os = tx.objectStore("profiles"), prev = os.get(row.id);
    let conflict;
    prev.onsuccess = () => {
      if ((prev.result?.rev || 0) !== rev) {
        conflict = new Error(rev ? "Another window changed this profile. Reopen the app before editing." : "That username already exists here. Sign in instead.");
        return tx.abort();
      }
      os.put(row);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(conflict || new Error("Could not save. Check storage space and try again."));
  });
}
async function derive(pw,salt,extractable=false) {
  const material = await crypto.subtle.importKey("raw",enc.encode(pw),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",iterations:600000,salt},material,
    {name:"AES-GCM",length:256},extractable,["encrypt","decrypt"]);
}
function params(id,iv) { return {name:"AES-GCM",iv,additionalData:enc.encode("xeroyo/1/"+id)}; }
function checkPassword(pw) {
  if (pw.trim().length < 12 || pw.length > 256) throw new Error("Choose a password with 12–256 characters.");
}
async function open(row,pw,extractable=false) {
  const key = await derive(pw,row.salt,extractable);
  return decrypt(row,key);
}
async function decrypt(row,key){
  let state;
  try {
    const plain = await crypto.subtle.decrypt(params(row.id,row.iv),key,row.data);
    state = JSON.parse(dec.decode(plain));
    if (idFor(state.name)!==row.id || !Array.isArray(state.chats)) throw invalid();
  } catch { throw invalid(); }
  return {key,state};
}
export async function resumeDevice({id,key}){
  const row=await read(id);
  const {state}=await decrypt(row,key);
  return session(id,row.salt,key,row.rev,state,row.recovery);
}
function session(id,salt,key,rev,state,recovery) {
  let saved=JSON.stringify(state); // What this window last read or wrote, to tell its changes from another window's.
  let queue = Promise.resolve();
  function enqueue(operation) {
    const work = queue.then(operation);
    queue = work.catch(()=>{});
    return work;
  }
  async function write(bytes,k,s,wrapped=recovery) {
    const iv = rnd(12);
    const data = await crypto.subtle.encrypt(params(id,iv),k,bytes);
    await commit({id,salt:s,iv,data,rev:rev+1,emailTag:await emailTag(state.email),recovery:wrapped},rev);
    rev++;
  }
  async function store(){
    let merged=false;
    const row=await read(id);
    if(row&&rev&&row.rev!==rev){
      // Another window saved first. Keep its changes and ours.
      let theirs;
      try{({state:theirs}=await decrypt(row,key));}
      catch{throw new Error("The password was changed in another window. Sign in again.");}
      const both=merge(JSON.parse(saved),state,theirs);
      // Keep the same list object: the app holds on to it while this save is under way.
      state.chats.splice(0,Infinity,...both.chats);state.settings=both.settings;
      rev=row.rev;recovery=row.recovery;merged=true;
    }
    const text=JSON.stringify(state);
    await write(enc.encode(text),key,salt);
    saved=text;
    return merged;
  }
  return {
    state,
    remember:()=>remember({id,key}),
    save:()=>enqueue(store),
    get hasRecovery(){return !!recovery;},
    prepareRecovery(pw){
      return enqueue(async()=>{
        await store();
        const row=await read(id);
        const {key:source}=await open(row,pw,true).catch(()=>{throw new Error("Your current password is not correct.");});
        const raw=rnd(32);
        const wrapping=await crypto.subtle.importKey("raw",raw,"AES-KW",false,["wrapKey"]);
        const wrapped=await crypto.subtle.wrapKey("raw",source,wrapping,"AES-KW");
        const forSalt=salt;
        return {value:"XRY1."+id+"."+b64(raw).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,""),
          confirm:()=>enqueue(async()=>{
            if(salt!==forSalt)throw Error("Password changed. Create a new recovery key.");
            await write(enc.encode(JSON.stringify(state)),key,salt,wrapped);
            recovery=wrapped;
          })
        };
      });
    },
    changePassword(oldPw,newPw) {
      checkPassword(newPw);
      return enqueue(async()=>{
        await store();
        const record = await read(id);
        await open(record,oldPw).catch(()=>{throw new Error("Your current password is not correct.");});
        const newSalt = rnd(16), newKey = await derive(newPw,newSalt);
        await write(enc.encode(JSON.stringify(state)),newKey,newSalt,null);
        recovery=null;
        salt = newSalt; key = newKey;
        if((await ticket().catch(()=>null))?.id===id)await remember({id,key}).catch(()=>forget().catch(()=>{}));
      });
    },
    async backup() {
      await enqueue(store);
      const r = await read(id);
      const header = enc.encode(JSON.stringify({format:"xeroyo/1",id})+"\n");
      return new Blob([header,r.salt,r.iv,r.data],{type:"application/octet-stream"});
    }
  };
}
export async function signIn(name,pw,create=false,backup=null,email="") {
  let id = idFor(name);
  if(!create&&!backup&&id.includes("@")){
    const match=await byEmail(id);
    if(!match)throw Error("Use your username once on the original device to enable email sign-in. To move this profile, import its backup.");
    id=match.id;
  }
  if (!/^[a-z0-9_]{3,24}$/.test(id)) throw new Error("Use 3–24 letters, digits or underscores for your username.");
  if (backup) {
    const state=await openBackup(backup,id,pw);
    const salt=rnd(16),key=await derive(pw,salt);
    const profile=session(id,salt,key,0,state);
    await profile.save();
    return profile;
  }
  if(create) {
    checkPassword(pw);
    const salt = rnd(16), key = await derive(pw,salt);
    const profile = session(id,salt,key,0,{name:name.trim(),email:email.trim(),chats:[],current:null,settings:{}});
    await profile.save();
    return profile;
  }
  const r = await read(id);
  if(!r) { await derive(pw,rnd(16)); throw invalid(); }
  const {key,state} = await open(r,pw);
  const profile=session(id,r.salt,key,r.rev,state,r.recovery);
  if(state.email&&!r.emailTag)await profile.save();
  return profile;
}

export async function resetDevice(input,newPw){
  checkPassword(newPw);
  const raw=input.trim().match(/^XRY1\.([a-z0-9_]{3,24})\.([A-Za-z0-9_-]{43})$/);
  const bad=()=>Error("This key does not match an active profile here. Use your latest key on the original device.");
  if(!raw)throw bad();
  const [,id,token]=raw,row=await read(id);
  if(!row?.recovery)throw bad();
  let state;
  try{
    const secret=Uint8Array.from(atob(token.replaceAll("-","+").replaceAll("_","/")+"="),c=>c.charCodeAt(0));
    const wrapping=await crypto.subtle.importKey("raw",secret,"AES-KW",false,["unwrapKey"]);
    const unlocked=await crypto.subtle.unwrapKey("raw",row.recovery,wrapping,"AES-KW","AES-GCM",false,["decrypt"]);
    state=(await decrypt(row,unlocked)).state;
  }catch{throw bad();}
  const salt=rnd(16),key=await derive(newPw,salt);
  await session(id,salt,key,row.rev,state).save();
  if((await ticket().catch(()=>null))?.id===id)await forget();
  return state.name;
}
export async function backupName(file){
  if(!file||file.size>128*1024*1024)throw Error("Choose a Xeroyo backup under 128 MB.");
  try{
    const header=JSON.parse((await file.slice(0,128).text()).split("\n")[0]);
    if(header.format==="xeroyo/1"&&/^[a-z0-9_]{3,24}$/.test(header.id))return header.id;
  }catch{}
  throw Error("Choose an encrypted .xeroyo backup exported from Account.");
}
export async function portableBackup(state,password){
  checkPassword(password);
  const id=idFor(state.name),salt=rnd(16),iv=rnd(12);
  const key=await derive(password,salt);
  const data=await crypto.subtle.encrypt(params(id,iv),key,enc.encode(JSON.stringify(state)));
  return new Blob([enc.encode(JSON.stringify({format:"xeroyo/1",id})+"\n"),salt,iv,data],{type:"application/octet-stream"});
}
export async function openBackup(file,name,password){
  if(!file||file.size>128*1024*1024)throw Error("Choose a valid Xeroyo backup under 128 MB.");
  const id=idFor(name),raw=new Uint8Array(await file.arrayBuffer()),n=raw.indexOf(10);
  let header;
  try{header=JSON.parse(dec.decode(raw.slice(0,n>0&&n<128?n:0)));}catch{}
  if(header?.format!=="xeroyo/1")throw Error("Choose an encrypted .xeroyo backup exported from Account.");
  if(header.id!==id)throw Error("Enter the username used for this backup.");
  const r={id,salt:raw.slice(n+1,n+17),iv:raw.slice(n+17,n+29),data:raw.slice(n+29).buffer};
  try{return (await open(r,password)).state;}
  catch{throw Error("Use the password from when this backup was made. A later password change does not update old files.");}
}
