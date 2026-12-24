// Combines changes made to the same things in two places (two devices, or two windows) without losing either side.
// A state is cut into items, "chat/<id>", "set/<setting>", "own/<setting of this device>" and "data/<name>", each
// kept as JSON text. That text is what is compared, encrypted, stored and synced, so a change to one chat stays small.
export const deviceKeys=new Set(["voice"]); // Settings that only make sense on the device where they were made.
const same=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b);
const plain=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const unsafe=k=>k==="__proto__"||k==="constructor"||k==="prototype";
// An answer that never arrived, because the app was closed or the reply has just begun, is not kept.
const finished=m=>m.role!=="assistant"||!!(m.content||m.image||m.failed||m.partial);

export function toItems(state,shared=false){
  const map=new Map();
  for(const c of state.chats){
    const messages=c.messages.every(finished)?c.messages:c.messages.filter(finished);
    if(!shared||messages.length)map.set("chat/"+c.id,JSON.stringify(messages===c.messages?c:{...c,messages}));
  }
  for(const [kind,values] of [["set/",state.settings||{}],["data/",state.data||{}]])for(const k of Object.keys(values)){
    const text=JSON.stringify(values[k]);
    if(text!==undefined)map.set((kind==="set/"&&deviceKeys.has(k)?"own/":kind)+k,text);
  }
  return map;
}
export const emptyState=()=>({chats:[],current:null,settings:{},data:{}});
export const isChat=c=>plain(c)&&typeof c.id==="string"&&typeof c.title==="string"&&Array.isArray(c.messages)&&
  c.messages.every(m=>plain(m)&&(m.role==="user"||m.role==="assistant")&&typeof m.content==="string");
export function clean(state){
  state.chats=(state.chats||[]).filter(isChat);state.settings||={};state.data||={};
  for(const c of state.chats)if(!c.messages.every(finished))c.messages=c.messages.filter(finished);
  return state;
}
const sort=state=>state.chats.sort((a,b)=>(b.updated||0)-(a.updated||0));
const split=id=>{const n=id.indexOf("/");return [id.slice(0,n),id.slice(n+1)];};

// Gives a live object new contents. Parts that are still there stay the same objects, because the app may be using them.
function graft(own,next){
  if(own===next)return own;
  if(Array.isArray(own)&&Array.isArray(next)){
    const ids=new Map(own.filter(x=>plain(x)&&x.id!==undefined).map(x=>[x.id,x]));
    own.splice(0,Infinity,...next.map(x=>plain(x)&&ids.has(x.id)?graft(ids.get(x.id),x):x));
    return own;
  }
  if(!plain(own)||!plain(next))return next;
  // Also in the same order. Otherwise the text would differ, and two devices would send it back and forth for ever.
  const old={...own},keys=Object.keys(next).filter(k=>!unsafe(k)),was=Object.keys(own);
  if(!was.every((k,i)=>k===keys[i]))for(const k of was)delete own[k];
  for(const k of keys)own[k]=graft(old[k],next[k]);
  return own;
}
function put(state,id,text){
  const [kind,name]=split(id),value=text===undefined?undefined:JSON.parse(text);
  if(unsafe(name))return;
  if(kind==="chat"){
    const at=state.chats.findIndex(c=>c.id===name);
    if(value===undefined){if(at>=0)state.chats.splice(at,1);return;}
    if(!isChat(value)||value.id!==name)return;
    if(at>=0)graft(state.chats[at],value);else state.chats.push(value);
    return;
  }
  const values=kind==="data"?state.data||={}:state.settings||={};
  if(value===undefined)delete values[name];else values[name]=graft(values[name],value);
}

// Three-way merge of saved data. Lists are combined by the id of their entries, objects field by field.
export function mergeValue(base,own,other,depth=0){
  if(same(own,other)||same(other,base))return own;
  if(same(own,base))return other;
  if(own===undefined)return other; // Changed on one side and deleted on the other: the change stays.
  if(other===undefined)return own;
  if(plain(own)&&plain(other)&&depth<8){
    const was=plain(base)?base:{},out={};
    for(const k of new Set([...Object.keys(own),...Object.keys(other)])){
      if(unsafe(k))continue;
      const v=mergeValue(was[k],own[k],other[k],depth+1);
      if(v!==undefined)out[k]=v;
    }
    return out;
  }
  if(Array.isArray(own)&&Array.isArray(other)&&depth<8){
    const was=Array.isArray(base)?base:[],all=[...own,...other,...was];
    if(all.every(x=>plain(x)&&["string","number"].includes(typeof x.id))){
      const by=list=>new Map(list.map(x=>[x.id,x])),[b,a,c]=[was,own,other].map(by),out=[];
      for(const id of new Set([...a.keys(),...c.keys()])){
        const v=mergeValue(b.get(id),a.get(id),c.get(id),depth+1);
        if(v!==undefined)out.push(v);
      }
      return out;
    }
    const text=list=>new Set(list.map(x=>JSON.stringify(x))),[b,a,c]=[was,own,other].map(text);
    return [...own.filter(x=>{const t=JSON.stringify(x);return c.has(t)||!b.has(t);}),...other.filter(x=>{const t=JSON.stringify(x);return !a.has(t)&&!b.has(t);})];
  }
  // Two versions of a longer text: keep both, one after the other.
  if(typeof own==="string"&&typeof other==="string"&&(own.length>80||own.includes("\n"))){
    if(own.includes(other))return own;
    return other.includes(own)?other:own+"\n\n— Also written on another device —\n\n"+other;
  }
  return own;
}

// The same message on two devices. Two people can press Send in the same millisecond, so for a question the words count too.
const twin=(a,b)=>!!a&&!!b&&a.role===b.role&&(a.time&&b.time?a.time===b.time&&(a.role!=="user"||a.content===b.content):a.content===b.content);
// Questions with their answers, in the order in which they were asked.
function exchanges(list){
  const out=[];
  for(const m of list){if(m.role==="user"||!out.length)out.push([m]);else out.at(-1).push(m);}
  return out;
}
const holds=(list,base)=>{let at=0;for(const m of base){while(at<list.length&&!twin(m,list[at]))at++;if(at++>=list.length)return false;}return true;};
// Both sides only added something: their additions are put together. Returns null when one side took something away.
function mergeMessages(base,own,other){
  if(!holds(own,base)||!holds(other,base))return null;
  // The beginning is the same nearly always. The rest starts at a question, so that answers stay with theirs.
  let n=0;const asks=m=>!m||m.role==="user";
  while(n<base.length&&twin(base[n],own[n])&&twin(base[n],other[n]))n++;
  while(n&&!(asks(own[n])&&asks(other[n])))n--;
  const head=own.slice(0,n).map((m,i)=>mergeValue(base[i],m,other[i])),was=base.slice(n);
  const mine=exchanges(own.slice(n)),out=exchanges(other.slice(n)),shared=new Set();
  const pairs=mine.map(g=>{const t=out.find(t=>twin(t[0],g[0])&&!shared.has(t));if(t)shared.add(t);return t;});
  let at=0;
  mine.forEach((g,i)=>{
    const theirs=pairs[i];
    if(theirs){
      const joined=[...g.map(m=>{const t=theirs.find(x=>twin(x,m));return t?mergeValue(was.find(x=>twin(x,m)),m,t):m;}),...theirs.filter(m=>!g.some(x=>twin(x,m)))];
      const place=out.indexOf(theirs);out[place]=joined;at=Math.max(at,place+1);
      return;
    }
    // Something that only this device has goes where its time belongs, but not past what both have.
    while(at<out.length&&!shared.has(out[at])&&(out[at][0].time||0)<=(g[0].time||0))at++;
    out.splice(at++,0,g);
  });
  return [...head,...out.flat()];
}
function digest(text){
  let a=0x811c9dc5,b=0x9e3779b9;
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2654435761)+a|0;}
  return (a>>>0).toString(36)+(b>>>0).toString(36);
}
const label=(word,title)=>title.startsWith(word)?title:word+title.slice(0,50);

// Brings one item that changed elsewhere into the state. Texts are JSON, undefined means that the item does not exist.
// Returns true if the state changed.
export function absorb(state,id,own,base,other){
  if(own===other||other===base)return false;
  const [kind,name]=split(id),live=kind==="chat"&&state.chats.find(c=>c.id===name);
  // While an answer is being written into this chat it is combined, not replaced.
  if(own===base&&!(live&&other!==undefined&&!live.messages.every(finished))){put(state,id,other);return true;}
  if(kind!=="chat"){
    if(other===undefined)return false;
    if(own===undefined){put(state,id,other);return true;}
    if(kind!=="data"){
      // A setting that was changed in both places: the one made here stays, unless it was only the default.
      if(base!==undefined)return false;
      put(state,id,other);return true;
    }
    const parse=t=>t===undefined?undefined:JSON.parse(t);
    const next=mergeValue(parse(base),state.data[name],parse(other));
    state.data[name]=graft(state.data[name],next);
    return true;
  }
  const chat=state.chats.find(c=>c.id===name);
  if(other===undefined){
    if(chat)chat.title=label("Recovered · ",chat.title);
    return !!chat;
  }
  const theirs=JSON.parse(other),old=base===undefined?null:JSON.parse(base);
  if(!isChat(theirs))return false;
  if(!chat){theirs.title=label("Recovered · ",theirs.title);state.chats.push(theirs);return true;}
  const before=old?.messages||[],messages=mergeMessages(before,chat.messages,theirs.messages);
  if(!messages){
    // One side went back and changed what was said. Keep the other side as a chat of its own, unless it adds nothing.
    const added=theirs.messages.filter(m=>!before.some(x=>same(x,m))&&!chat.messages.some(x=>twin(x,m)));
    if(!added.length)return false;
    const copy=(name.slice(0,60)+"-"+digest(JSON.stringify(theirs.messages)));
    if(state.chats.some(c=>c.id===copy))return false;
    state.chats.push({...theirs,id:copy,title:label("Other device · ",theirs.title)});
    return true;
  }
  const fields=({messages,...rest})=>rest,next=mergeValue(old?fields(old):undefined,fields(chat),fields(theirs));
  next.updated=Math.max(chat.updated||0,theirs.updated||0);
  for(const k of Object.keys(chat))if(k!=="messages"&&!Object.hasOwn(next,k))delete chat[k];
  for(const k of Object.keys(next))chat[k]=next[k];
  chat.messages.splice(0,Infinity,...messages);
  return true;
}
// changes: [[id,text or undefined]]. base is updated to what the other side has now. Returns the ids that changed here, or null.
export function absorbAll(state,changes,base,shared){
  const own=toItems(state,shared),changed=[];
  for(const [id,text] of changes){
    if(absorb(state,id,own.get(id),base.get(id),text))changed.push(id);
    if(text===undefined)base.delete(id);else base.set(id,text);
  }
  if(!changed.length)return null;
  sort(state);return changed;
}
