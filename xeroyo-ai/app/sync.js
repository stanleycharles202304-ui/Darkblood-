import {rememberShared} from "./remember.js";
import {ACCOUNT_ORIGIN} from "./connection.js";
import {portableBackup} from "./profile.js";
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
  const headers={"content-type":"application/json"};
  if(token)headers.Authorization="Bearer "+token;
  let r;
  try{
    r=await fetch(endpoint+path,{method:"POST",headers,body:JSON.stringify(data),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(path==="/sync"?35000:15000)});
  }catch{throw Error("Can’t reach the account server. Check the address and connection.");}
  const out=await r.json().catch(()=>null);
  if(!out || !r.ok){const e=Error(String(out?.error||"Server not responding.").slice(0,200));e.status=r.status;throw e;}
  return out;
}
const clone=v=>JSON.parse(JSON.stringify(v));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function merge(base,local,remote){
  const asMap=arr=>new Map(arr.map(c=>[c.id,c]));
  const [old,own,other]=[base,local,remote].map(s=>asMap(s.chats));
  const list=[];
  for(const id of new Set([...own.keys(),...other.keys()])){
    const a=old.get(id),b=own.get(id),c=other.get(id);
    if(!a){if(b||c)list.push(b||c);continue;}
    if(!b||!c){
      const changed=b||c;
      if(changed&&!equal(changed,a))list.push({...changed,id:crypto.randomUUID(),title:"Recovered · "+changed.title.slice(0,50)});
      continue;
    }
    if(equal(a,b)){list.push(c);continue;}
    if(!equal(a,c)&&!equal(c,b))list.push({...c,id:crypto.randomUUID(),title:"Other device · "+c.title.slice(0,50)});
    list.push(b);
  }
  const prefs={...remote.settings};
  for(const k of Object.keys(local.settings))if(!equal(local.settings[k],base.settings[k]))prefs[k]=local.settings[k];
  return {chats:list.sort((a,b)=>b.updated-a.updated),settings:prefs};
}
export function sharedSession(first,{changed,busy,generating=()=>false,notice,expired}){
  const {token}=first,endpoint=origin();
  const call=(p,d={})=>api(p,d,token,endpoint).catch(e=>{if(e.status===401)expired();throw e;});
  let rev=first.rev,base=clone(first.state),stopped=false,dirty=false,waiting=false,change=0;
  let queue=Promise.resolve();
  const state={...first.state,name:first.name,email:first.email,enabled:first.enabled,current:first.state.chats[0]?.id};
  function snapshot(){
    const {persona,imageSize}=state.settings;
    return clone({chats:state.chats.filter(c=>c.messages.length).map(c=>({
      ...c,messages:c.messages.filter(m=>m.role!=="assistant"||m.content||m.image)
    })),settings:{persona,imageSize}});
  }
  function absorb(row){
    const next=dirty?merge(base,snapshot(),row.state):row.state;
    const empty=state.chats.find(c=>c.id===state.current&&!c.messages.length);
    rev=row.rev;base=clone(row.state);
    Object.assign(state,{email:row.email,enabled:row.enabled,name:row.name,settings:{...state.settings,...next.settings},chats:empty?[empty,...next.chats]:next.chats});
    if(!state.chats.some(c=>c.id===state.current)){
      const fresh={id:crypto.randomUUID(),title:"New chat",messages:[],updated:Date.now()};
      state.chats.unshift(fresh);state.current=fresh.id;
    }
    changed(state);
  }
  function enqueue(task){
    const work=queue.then(task);queue=work.catch(()=>{});return work;
  }
  async function write(){
    if(stopped||!dirty)return;
    for(let trial=0;trial<3;trial++){
      const local=snapshot(),version=change;
      if(equal(base,local)){dirty=false;notice("Synced");return;}
      const row=await call("/sync",{rev,state:local});
      if(row.conflict){
        // A save counts as busy. Only defer replacing a thread while a
        // response is streaming into it. Completion schedules another write.
        if(generating()){notice("Waiting for reply…");return;}
        absorb(row);continue;
      }
      rev=row.rev;base=local;
      if(change===version){dirty=false;notice("Synced");return;}
    }
    if(dirty)throw Error("Changes are queued. Keep Xeroyo open to retry.");
  }
  const save=()=>{dirty=true;change++;notice("Saving…");return enqueue(write);};
  async function poll(){
    if(stopped||waiting||document.hidden||busy())return;
    waiting=true;
    try{
      await enqueue(async()=>{
        if(stopped||busy())return;
        if(dirty){await write();return;}
        const start=change;
        const row=await call("/poll",{rev});
        if(row.rev!==rev&&!stopped&&!busy()&&!dirty&&change===start)absorb(row);
        if(!dirty)notice("Synced");
      });
    }catch{notice("Reconnecting…");}finally{waiting=false;}
  }
  const timer=setInterval(poll,1000);
  document.addEventListener("visibilitychange",poll);
  return {state,shared:true,save,call,remember:()=>rememberShared(endpoint,token),
    async logout(){
      await enqueue(write);
      if(dirty)throw Error("A change is still waiting to sync. Keep the app open and retry.");
      stopped=true;clearInterval(timer);document.removeEventListener("visibilitychange",poll);await call("/logout").catch(()=>{});},
    async changePassword(current,password){await call("/password",{current,password});},
    async backup(password){return portableBackup(state,password);},
    async edit(data){
      return enqueue(async()=>{
        const row=await call("/profile",data);
        Object.assign(state,{name:row.name,email:row.email,enabled:row.enabled});
        changed(state);await pollSoon();
      });
    }
  };
  function pollSoon(){setTimeout(poll,0);}
}
