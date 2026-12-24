import {remember} from "./remember.js";
import {ACCOUNT_ORIGIN} from "./connection.js";
import {portableBackup} from "./profile.js";
import {toItems,absorbAll,clean,emptyState} from "./merge.js";
import {rnd,sha,derive,seal,unseal,unsealBytes,unb64,rows,row as readRow,readItems,commit,erase,bell} from "./vault.js";
// Shared accounts. The server has the account; this device keeps an encrypted copy, so that the app opens and saves
// without a connection. Changes go to the server one by one as soon as it can be reached.
const DB="xeroyo.shared",PROTOCOL=2,BATCH=3e6;
// The limits of the server, checked here first: a body that is far too big would be cut off without an answer.
const tooBig=(id,text)=>{
  if(text.length<2.5e6)return "";
  const data=id.startsWith("data/"),size=new Blob([text]).size;
  return data&&size>8*1024*1024?"One of the saved lists is over its 8 MB sync limit.":
    size>18*1024*1024?"One chat is over the 18 MB sync limit. It stays on this device. Export a backup to keep a copy.":"";
};
export function serverURL(s){
  try{
    const u=new URL(s);
    const dev=location.hostname==="127.0.0.1"&&u.hostname==="127.0.0.1"&&u.protocol==="http:";
    if((u.protocol!=="https:"&&!dev)||u.username||u.password||u.pathname!=="/"||u.search||u.hash)return "";
    return u.origin;
  }catch{return "";}
}
export const origin=()=>serverURL(ACCOUNT_ORIGIN || localStorage.getItem("xeroyo.server"));
export async function api(path,data,token="",endpoint=origin()){
  if(!endpoint)throw Error("Connect your Xeroyo server on both devices to use shared accounts.");
  const headers={"content-type":"application/json"},body=JSON.stringify(data);
  if(token)headers.Authorization="Bearer "+token;
  let r;
  try{
    r=await fetch(endpoint+path,{method:"POST",headers,body,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(path==="/pull"?300000:path==="/push"?60000+body.length/70:15000)});
  }catch{throw Object.assign(Error("Can’t reach the account server. Check the address and connection."),{offline:true});}
  const out=await r.json().catch(()=>null);
  if(!out || !r.ok){const e=Error(String(out?.error||"Server not responding.").slice(0,200));e.status=r.status;e.need=out?.need;e.offline=!out;throw e;}
  return out;
}
export async function checkServer(endpoint){
  const row=await api("/health",{},"",endpoint);
  if(row.service!=="xeroyo")throw Error("This isn’t a Xeroyo account server.");
  if(!(row.version>=PROTOCOL))throw Error("This account server runs an older version. Update it to use shared accounts.");
  return row;
}

const tag=(endpoint,login)=>sha("xeroyo-shared:"+endpoint+":"+login.trim().toLowerCase());
const lock=(id,part)=>"xeroyo/shared/"+id+"/"+part;
// The people who have a copy of their shared account on this device, for the sign-in screen.
export const people=async endpoint=>(await rows(DB)).filter(x=>x.endpoint===endpoint).map(x=>({name:x.label,kind:"shared"}));
// The copy has a random key of its own. It is wrapped twice: with the password, to open it offline, and with a key
// that only the server hands out after a sign-in, so that a new password does not cut off changes that were not sent.
async function wrap(id,raw,password,fromServer){
  const salt=rnd(16),server=await crypto.subtle.importKey("raw",unb64(fromServer),"AES-GCM",false,["encrypt"]);
  return {salt,byPassword:await seal(await derive(password,salt),lock(id,"password"),raw),byServer:await seal(server,lock(id,"server"),raw)};
}
const importKey=raw=>crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
async function unwrap(row,password,fromServer){
  if(fromServer)try{
    return await unsealBytes(await crypto.subtle.importKey("raw",unb64(fromServer),"AES-GCM",false,["decrypt"]),lock(row.id,"server"),row.byServer);
  }catch{}
  if(password)try{return await unsealBytes(await derive(password,row.salt),lock(row.id,"password"),row.byPassword);}catch{}
  return null;
}
async function load(row,key){
  const core=JSON.parse(await unseal(key,lock(row.id,"core"),row)),items=await readItems(DB,row.id,key);
  const known=new Map(),base=new Map(),state={...emptyState(),current:core.current};
  absorbAll(state,items.filter(([id])=>!id.startsWith("base/")),known,true);clean(state);
  // An item is in step with the server unless its last known version on the server is stored next to it.
  for(const [id,text] of known)if(!id.startsWith("own/"))base.set(id,text);
  for(const [id,text] of items)if(id.startsWith("base/")&&text!==undefined){known.set(id,text);if(text)base.set(id.slice(5),text);else base.delete(id.slice(5));}
  // Something here could not be read: get everything from the server again instead of taking it for deleted.
  if(items.damaged){base.clear();core.rev=0;}
  return {core,state,known,base,damaged:items.damaged};
}
export async function resumeShared({id,key},hooks){
  const row=await readRow(DB,id);
  if(!row)throw Error("Sign in again to open your account.");
  return session(row,key,await load(row,key),hooks,{trusted:true});
}
// Opens the copy on this device with the password, for when the server can't be reached.
export async function openOffline(endpoint,login,password,hooks){
  const mark=await tag(endpoint,login),row=(await rows(DB)).find(x=>x.endpoint===endpoint&&x.tags?.includes(mark));
  if(!row){await derive(password,rnd(16));throw Error("Can’t reach the account server, and this account has no copy on this device yet.");}
  const raw=await unwrap(row,password);
  if(!raw)throw Error("Can’t reach the account server, and this is not the password last used for this account on this device.");
  const key=await importKey(raw),found=await load(row,key);
  // The password opens what is on this device. The rest of the account needs the second step as well.
  if(found.core.twoStep)found.core.token="";
  return session(row,key,found,hooks);
}
// After a sign-in on the server: opens the copy on this device, or makes a new one.
export async function openOnline(endpoint,account,password,hooks){
  const id=(await sha(endpoint+"|"+account.id)).replace(/[^a-z0-9]/gi,"").slice(0,32),old=await readRow(DB,id);
  let raw=old&&await unwrap(old,password,account.seal),found;
  if(raw)try{found=await load(old,await importKey(raw));}catch{raw=null;}
  raw||=rnd(32);
  const key=await importKey(raw),keys=await wrap(id,raw,password,account.seal);raw.fill(0);
  found||={core:{rev:0},state:emptyState(),known:new Map(),base:new Map(),fresh:true};
  Object.assign(found.core,{token:account.token,name:account.name,email:account.email,enabled:account.enabled,twoStep:account.twoStep});
  const profile=session({...old,id,endpoint,...keys},key,found,hooks,{replace:true});
  await profile.save();
  if(found.fresh)try{await profile.first();}catch(e){await profile.leave();throw e;} // The first time, wait for the chats and settings.
  return profile;
}

function session(row,key,{core,state,known,base,damaged=0,fresh=false},{changed,busy,generating=()=>false,notice:tell,expired,trouble=()=>{},again:signInAgain=()=>{}},{replace=false,trusted=false}={}){
  const {id,endpoint}=row,refused=new Map(); // What the server would not take, so that it doesn't hold up the rest.
  let keys={salt:row.salt,byPassword:row.byPassword,byServer:row.byServer},rev=row.rev||0,head="",stopped=false,replaceAll=replace&&fresh,rewrite=replace;
  let remote=core.rev||0,token=core.token,saving=Promise.resolve(),syncing=null,again=false,fails=0,timer=0,last=Date.now();
  // version counts changes made here, settled is the last one that the server has, unsaved: this device's copy is behind.
  let version=1,settled=0,unsaved=true,asked=false;
  Object.assign(state,{name:core.name,email:core.email,enabled:core.enabled,twoStep:!!core.twoStep});
  const notice=text=>{self.status=text;tell(text);};
  const enqueue=task=>{const work=saving.then(task);saving=work.catch(()=>{});return work;};
  const others=bell("xeroyo:"+id,()=>{if(!stopped&&!busy())enqueue(refresh).catch(()=>{});});
  const local=()=>{const map=toItems(state,true);for(const k of map.keys())if(k.startsWith("own/"))map.delete(k);return map;};

  // ---- the copy on this device
  async function write(){
    const want=toItems(state,true),put=new Map();
    for(const [item,text] of [...want])if(!item.startsWith("own/")&&base.get(item)!==text)want.set("base/"+item,base.get(item)||"");
    for(const [item,text] of base)if(!want.has(item))want.set("base/"+item,text);
    for(const [item,text] of want)if(replaceAll||known.get(item)!==text)put.set(item,text);
    const drop=[...known.keys()].filter(item=>!want.has(item));
    // With two-step sign-in, a device that does not stay signed in keeps nothing that opens the account on the server.
    const next=JSON.stringify({rev:remote,token:state.twoStep&&!trusted?"":token,name:state.name,email:state.email,enabled:state.enabled,twoStep:state.twoStep,current:state.current});
    if(!rewrite&&!put.size&&!drop.length&&head===next)return true;
    const record={id,endpoint,label:state.name,tags:await Promise.all([state.name,state.email].map(x=>tag(endpoint,x))),...keys,...await seal(key,lock(id,"core"),next)};
    if(!await commit(DB,record,rev,key,put,drop,{replace:replaceAll}))return false;
    rev++;known=want;head=next;replaceAll=rewrite=false;others.ring();
    return true;
  }
  async function refresh(){
    const row=await readRow(DB,id);
    if(!row||row.rev===rev)return false;
    const items=await readItems(DB,id,key,rev),mine=new Map([...known].filter(([k])=>!k.startsWith("base/")));
    rev=row.rev;
    for(const [k,text] of items)if(k.startsWith("base/"))if(text===undefined)known.delete(k);else known.set(k,text);
    const touched=absorbAll(state,items.filter(([k])=>!k.startsWith("base/")),mine,true);
    known=new Map([...[...known].filter(([k])=>k.startsWith("base/")),...mine]);
    if(touched){version++;changed(state,touched);}
    return !!touched;
  }
  async function keep(){
    if(stopped)return false;
    let merged=false;unsaved=false;
    for(let trial=0;trial<8;trial++){if(await write())return merged;merged=await refresh()||merged;}
    throw Error("Another window keeps saving. Try again in a moment.");
  }

  // ---- the server
  const call=(path,data={})=>api(path,data,token,endpoint).catch(async e=>{
    if(e.status===401&&!stopped){await enqueue(keep).catch(()=>{});stop();expired();}
    throw e;
  });
  function account(row){
    if(row.name===undefined)return false;
    const before=JSON.stringify([state.name,state.email,state.enabled,state.twoStep]);
    Object.assign(state,{name:row.name,email:row.email,enabled:row.enabled,twoStep:!!row.twoStep});
    return before!==JSON.stringify([state.name,state.email,state.enabled,state.twoStep]);
  }
  async function pull(){
    for(let more=false,first=true;(first||more)&&!stopped;first=false){
      const out=await call("/pull",{rev:remote,next:more});
      // The server no longer has the changes since our last visit: compare everything. Nothing is deleted for that.
      if(out.full)base.clear();
      let touched=account(out)?[]:null;
      if(out.items?.length)touched=absorbAll(state,out.items.map(x=>[x.id,x.body??undefined]),base,true)||touched;
      if(out.full||remote!==out.rev||touched)unsaved=true;
      remote=out.rev;more=!!out.more;
      if(touched||out.full)version++;
      if(touched)changed(state,touched);
    }
  }
  // Returns true when the server has everything.
  async function push(){
    for(let round=0;round<500&&!stopped;round++){
      if(!pending())return !refused.size;
      const from=version,now=local(),put=[],drop=[];let size=0;
      for(const [item,text] of refused)if(now.get(item)!==text)refused.delete(item);
      // Big ones go last, so that they don't hold up the rest on a slow connection.
      for(const [item,text] of [...now].sort((a,b)=>(a[1].length>BATCH)-(b[1].length>BATCH))){
        if(base.get(item)===text||refused.get(item)===text)continue;
        const why=tooBig(item,text);
        if(why){refused.set(item,text);trouble(why);continue;}
        if(size&&size+text.length>BATCH||put.length>=1000)break;
        put.push({id:item,body:text});size+=text.length;
      }
      for(const item of base.keys())if(!now.has(item)&&drop.length<1000)drop.push(item);
      if(!put.length&&!drop.length){settled=from;continue;}
      unsaved=true;
      let out;
      try{out=await call("/push",{rev:remote,put,drop});}
      catch(e){
        if(![400,413].includes(e.status)||!put.length)throw e;
        // Find the one that is refused by sending them singly.
        for(const x of put){
          try{
            const one=await call("/push",{rev:remote,put:[x],drop:[]});
            if(one.conflict)break;
            remote=one.rev;base.set(x.id,x.body);
          }catch(e){if(![400,413].includes(e.status))throw e;refused.set(x.id,x.body);trouble(e.message);}
        }
        continue;
      }
      if(out.conflict){
        if(generating())return false; // The end of the answer saves, and that comes back here.
        await pull();continue;
      }
      remote=out.rev;for(const x of put)base.set(x.id,x.body);for(const item of drop)base.delete(item);
    }
    return false;
  }
  function sync(){
    if(stopped)return Promise.resolve(false);
    if(syncing){again=true;return syncing;}
    clearTimeout(timer);
    return syncing=(async()=>{
      try{
        if(!token){
          await checkServer(endpoint);fails=0;notice("Sign in again to sync");
          if(!asked){asked=true;signInAgain();}
          if(unsaved)await enqueue(keep);
          return false;
        }
        const before=remote;
        let done=await push();
        if(!stopped&&!generating()&&!busy()){await pull();done=await push();}
        if(before!==remote)last=Date.now();
        if(unsaved)await enqueue(keep);
        fails=0;notice(done?"Synced":refused.size?"Not everything is synced":"Saving…");
        return done;
      }catch(e){
        fails++;
        if(!stopped)notice(e.offline?"Offline · saved on this device":"Reconnecting…");
        return false;
      }finally{
        syncing=null;
        if(!stopped){
          const wait=!token?5000:again?0:fails?Math.min(30000,1000*2**Math.min(fails,5)):Date.now()-last>300000?5000:1000;
          again=false;clearTimeout(timer);timer=setTimeout(tick,wait);
        }
      }
    })();
  }
  const tick=()=>{if(document.hidden&&!pending()){timer=setTimeout(tick,1000);return;}sync();};
  const pending=()=>version!==settled;
  const wake=()=>{if(!document.hidden){fails=0;sync();}};
  function stop(){stopped=true;clearTimeout(timer);document.removeEventListener("visibilitychange",wake);removeEventListener("online",wake);others.close();}
  document.addEventListener("visibilitychange",wake);addEventListener("online",wake);

  const self={
    id,state,shared:true,damaged,status:"Synced",on:{},call,sync,pending,
    async remember(){await remember({endpoint,id,key});if(!trusted){trusted=true;await enqueue(keep);}},
    start(){sync();},
    async first(){await pull();await enqueue(keep);},
    async save(){
      version++;last=Date.now();
      const merged=await enqueue(keep);
      if(fails===0)notice("Saving…");
      sync();
      return merged;
    },
    // Without a connection the encrypted copy stays, with what was not sent, until this person signs in again.
    async logout(){
      await enqueue(keep);
      if(syncing)await syncing;
      const clear=await sync()&&!pending();
      if(!clear)return {kept:true};
      stop();await api("/logout",{},token,endpoint).catch(()=>{});await erase(DB,id);
      return {kept:false};
    },
    async leave(){
      trusted=false;await enqueue(keep);stop();
      if(state.twoStep&&token)await Promise.race([api("/logout",{},token,endpoint).catch(()=>{}),new Promise(r=>setTimeout(r,2500))]);
    },
    async changePassword(current,password){
      const out=await call("/password",{current,password});
      const raw=await unwrap({...row,...keys,id},current,out.seal);
      if(raw){keys=await wrap(id,raw,password,out.seal);raw.fill(0);rewrite=true;await enqueue(keep);}
    },
    async backup(password){return portableBackup({...state},password);},
    async edit(data){
      const out=await call("/profile",data);
      account(out);changed(state,[]);await enqueue(keep);sync();
    },
    update(out){if(account(out)){changed(state,[]);enqueue(keep).catch(()=>{});}}
  };
  return self;
}
