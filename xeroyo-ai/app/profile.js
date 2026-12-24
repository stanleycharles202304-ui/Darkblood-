import {ticket,remember,forget} from "./remember.js";
import {toItems,absorbAll,clean,emptyState} from "./merge.js";
import {rnd,b64,unb64,sha,derive,seal,unseal,rows,row as readRow,count,readItems,commit,bell} from "./vault.js";
// Device-local accounts. Everything is encrypted with a key made from the password. What stays readable on the
// device is the username, a revision number, the salt, an optional email lookup tag and a wrapped key.
const DB="xeroyo.accounts";
const enc = new TextEncoder(), dec = new TextDecoder();
const idFor = name => name.trim().toLowerCase();
const invalid = () => new Error("Check your username and password. A profile from a different device needs a backup or shared sign-in.");
async function emailTag(email){
  if(!email)return undefined;
  return sha("xeroyo-local:"+idFor(email));
}
// Older records are indexed after a successful username sign-in. Never try
// to open unrelated profiles or use an unverified email to reset a password.
async function byEmail(email){
  const tag=await emailTag(email),match=(await rows(DB)).filter(x=>x.emailTag===tag);
  if(match.length>1)throw Error("Several profiles use that email. Sign in with your username.");
  return match[0];
}
export const profileCount = () => count(DB);
// The people who have a profile here, for the sign-in screen.
export const people=async()=>(await rows(DB)).map(x=>({name:x.label||x.id,kind:"device"}));
function params(id,iv) { return {name:"AES-GCM",iv,additionalData:enc.encode("xeroyo/1/"+id)}; }
function checkPassword(pw) {
  if (pw.trim().length < 12 || pw.length > 256) throw new Error("Choose a password with 12–256 characters.");
  if (new Set(pw).size < 5) throw new Error("That password is too easy to guess. Use more different characters.");
}
// Reads what versions up to 3.2.0 and backup files hold: the whole profile in one piece.
async function decrypt(row,key){
  let state;
  try {
    const plain = await crypto.subtle.decrypt(params(row.id,row.iv),key,row.data);
    state = JSON.parse(dec.decode(plain));
    if (idFor(state.name)!==row.id || !Array.isArray(state.chats)) throw invalid();
  } catch { throw invalid(); }
  return clean(state);
}
// Returns {state,known}. known is what is stored, to tell this window's changes from another window's.
async function load(row,key,pending=null){
  if(row.v!==2)return {state:await decrypt(row,key),known:new Map(),core:""};
  let core;
  try{core=await unseal(key,"xeroyo/2/"+row.id,row);}catch{throw invalid();}
  const state={...emptyState(),...JSON.parse(core)},known=new Map(),items=await (pending||readItems(DB,row.id,key));
  absorbAll(state,items,known);
  return {state:clean(state),known,core,damaged:items.damaged};
}
async function open(row,pw,extractable=false) {
  const key = await derive(pw,row.salt,extractable);
  return {key,...await load(row,key)};
}
export async function resumeDevice({id,key}){
  const row=await readRow(DB,id);
  if(!row)throw invalid();
  return session(row,key,await load(row,key));
}
function session({id,salt,rev=0,recovery},key,{state,known=new Map(),core="",damaged=0}) {
  let queue = Promise.resolve();
  const on={changed(){},busy:()=>false};
  const others=bell("xeroyo:"+id,()=>{if(!on.busy())enqueue(refresh).catch(()=>{});});
  function enqueue(operation) {
    const work = queue.then(operation);
    queue = work.catch(()=>{});
    return work;
  }
  async function write(k,s,wrapped,all=false){
    const want=toItems(state),put=new Map(),head=JSON.stringify({name:state.name,email:state.email,current:state.current});
    for(const [item,text] of want)if(all||known.get(item)!==text)put.set(item,text);
    const drop=[...known.keys()].filter(item=>!want.has(item));
    if(rev&&!all&&!put.size&&!drop.length&&head===core&&wrapped===recovery)return true;
    const next={id,v:2,label:state.name,salt:s,...await seal(k,"xeroyo/2/"+id,head),emailTag:await emailTag(state.email),recovery:wrapped};
    if(!await commit(DB,next,rev,k,put,drop,{replace:all}))return false;
    rev++;known=want;core=head;recovery=wrapped;others.ring();
    return true;
  }
  // Takes over what another window saved. Its changes and ours are both kept.
  async function refresh(){
    const row=await readRow(DB,id);
    if(!row)throw new Error("This profile was removed from this device.");
    if(row.rev===rev)return false;
    if(!rev)throw new Error("That username already exists here. Sign in instead.");
    let changes;
    try{await unseal(key,"xeroyo/2/"+id,row);changes=await readItems(DB,id,key,rev);}
    catch{throw new Error("The password was changed in another window. Sign in again.");}
    rev=row.rev;recovery=row.recovery;
    const changed=absorbAll(state,changes,known);
    if(changed)on.changed(state,changed);
    return !!changed;
  }
  async function store(){
    let merged=false;
    for(let trial=0;trial<8;trial++){
      if(await write(key,salt,recovery))return merged;
      merged=await refresh()||merged;
    }
    throw new Error("Another window keeps saving. Try again in a moment.");
  }
  return {
    id,
    state,on,damaged,
    remember:()=>remember({id,key}),
    save:()=>enqueue(store),
    leave:()=>others.close(),
    get hasRecovery(){return !!recovery;},
    prepareRecovery(pw){
      return enqueue(async()=>{
        await store();
        const row=await readRow(DB,id),source=await derive(pw,row.salt,true);
        await unseal(source,"xeroyo/2/"+id,row).catch(()=>{throw new Error("Your current password is not correct.");});
        const raw=rnd(32);
        const wrapping=await crypto.subtle.importKey("raw",raw,"AES-KW",false,["wrapKey"]);
        const wrapped=await crypto.subtle.wrapKey("raw",source,wrapping,"AES-KW");
        const forSalt=salt;
        return {value:"XRY1."+id+"."+b64(raw).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,""),
          confirm:()=>enqueue(async()=>{
            await store();
            if(salt!==forSalt)throw Error("Password changed. Create a new recovery key.");
            if(!await write(key,salt,wrapped))throw Error("Another window changed this profile. Try again.");
          })
        };
      });
    },
    changePassword(oldPw,newPw) {
      checkPassword(newPw);
      return enqueue(async()=>{
        await store();
        const row = await readRow(DB,id);
        await unseal(await derive(oldPw,row.salt),"xeroyo/2/"+id,row).catch(()=>{throw new Error("Your current password is not correct.");});
        const newSalt = rnd(16), newKey = await derive(newPw,newSalt);
        if(!await write(newKey,newSalt,null,true))throw new Error("Another window changed this profile. Try again.");
        salt = newSalt; key = newKey;
        if((await ticket().catch(()=>null))?.id===id)await remember({id,key}).catch(()=>forget().catch(()=>{}));
      });
    },
    async backup() {
      await enqueue(store);
      return pack(id,salt,key,state);
    }
  };
}
// The backup file: a line that names the profile, then the salt, the nonce and the encrypted profile.
async function pack(id,salt,key,state){
  const iv=rnd(12),data=await crypto.subtle.encrypt(params(id,iv),key,enc.encode(JSON.stringify(clean({...state,chats:state.chats.map(c=>({...c}))}))));
  return new Blob([enc.encode(JSON.stringify({format:"xeroyo/1",id})+"\n"),salt,iv,data],{type:"application/octet-stream"});
}
export async function signIn(name,pw,create=false,backup=null,email="") {
  let id = idFor(name);
  if(!create&&!backup&&id.includes("@")){
    const match=await byEmail(id);
    if(!match)throw Error("Use your username once on the original device to enable email sign-in. To move this profile, import its backup.");
    id=match.id;
  }
  if (!/^[a-z0-9_]{3,24}$/.test(id)) throw new Error("Use 3–24 letters, digits or underscores for your username.");
  if (backup||create) {
    if(!backup)checkPassword(pw);
    const state=backup?await openBackup(backup,id,pw):{...emptyState(),name:name.trim(),email:email.trim()};
    const salt=rnd(16),profile=session({id,salt},await derive(pw,salt),{state});
    await profile.save();
    return profile;
  }
  const r = await readRow(DB,id);
  if(!r) { await derive(pw,rnd(16)); throw invalid(); }
  const {key,...found} = await open(r,pw);
  const profile=session(r,key,found);
  // Profiles of earlier versions are rewritten once, so that later saves are small.
  if(r.v!==2||found.state.email&&!r.emailTag)await profile.save();
  return profile;
}

export async function resetDevice(input,newPw){
  checkPassword(newPw);
  const raw=input.trim().match(/^XRY1\.([a-z0-9_]{3,24})\.([A-Za-z0-9_-]{43})$/);
  const bad=()=>Error("This key does not match an active profile here. Use your latest key on the original device.");
  if(!raw)throw bad();
  const [,id,token]=raw,row=await readRow(DB,id);
  if(!row?.recovery)throw bad();
  let found;
  try{
    const secret=unb64(token.replaceAll("-","+").replaceAll("_","/")+"=");
    const wrapping=await crypto.subtle.importKey("raw",secret,"AES-KW",false,["unwrapKey"]);
    const unlocked=await crypto.subtle.unwrapKey("raw",row.recovery,wrapping,"AES-KW","AES-GCM",false,["decrypt"]);
    found=await load(row,unlocked);
  }catch{throw bad();}
  const salt=rnd(16),key=await derive(newPw,salt),state=found.state;
  const head=JSON.stringify({name:state.name,email:state.email,current:state.current});
  const next={id,v:2,label:state.name,salt,...await seal(key,"xeroyo/2/"+id,head),emailTag:await emailTag(state.email),recovery:null};
  if(!await commit(DB,next,row.rev,key,toItems(state),[],{replace:true}))throw Error("Another window changed this profile. Try again.");
  if((await ticket().catch(()=>null))?.id===id)await forget();
  return state.name;
}
export async function backupName(file){
  if(!file||file.size>512*1024*1024)throw Error("Choose a Xeroyo backup under 512 MB.");
  try{
    const header=JSON.parse((await file.slice(0,128).text()).split("\n")[0]);
    if(header.format==="xeroyo/1"&&/^[a-z0-9_]{3,24}$/.test(header.id))return header.id;
  }catch{}
  throw Error("Choose an encrypted .xeroyo backup exported from Account.");
}
export async function portableBackup(state,password){
  checkPassword(password);
  const salt=rnd(16);
  return pack(idFor(state.name),salt,await derive(password,salt),state);
}
export async function openBackup(file,name,password){
  if(!file||file.size>512*1024*1024)throw Error("Choose a valid Xeroyo backup under 512 MB.");
  const id=idFor(name),raw=new Uint8Array(await file.arrayBuffer()),n=raw.indexOf(10);
  let header;
  try{header=JSON.parse(dec.decode(raw.slice(0,n>0&&n<128?n:0)));}catch{}
  if(header?.format!=="xeroyo/1")throw Error("Choose an encrypted .xeroyo backup exported from Account.");
  if(header.id!==id)throw Error("Enter the username used for this backup.");
  const r={id,iv:raw.slice(n+17,n+29),data:raw.slice(n+29)};
  try{return await decrypt(r,await derive(password,raw.slice(n+1,n+17)));}
  catch{throw Error("Use the password from when this backup was made. A later password change does not update old files.");}
}
