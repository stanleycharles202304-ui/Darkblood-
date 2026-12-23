// The list of chats in the sidebar: projects, pinned chats, days, search, and a menu for each chat.
import {kit,hooks} from "./kit.js";
import {menu,askText} from "./menu.js";
import {projects,projectOf,openProject,showProject,editProject,moveMenu} from "./projects.js";
const $=kit.$,esc=kit.escape,list=$("chatList"),field=$("filter"),STEP=80;
let limit=STEP,shown=new Map(),query="",hits=null,job=0,searched=null;

// ---------------------------------------------------------------- the rows
function rows(){
  const chats=kit.chats?.()||[],out=[],head=(text,extra={})=>out.push({key:"h:"+text,type:"head",text,...extra});
  if(query){
    for(const h of hits||[])out.push({key:h.chat.id,type:"chat",chat:h.chat,hit:h});
    return out;
  }
  const here=openProject();
  if(here)out.push({key:"back",type:"back"},{key:"p:"+here.id,type:"open",p:here});
  else{
    const all=projects();
    if(all.length)head("Projects",{add:true});
    for(const p of all)out.push({key:"p:"+p.id,type:"project",p});
    if(!all.length&&chats.some(c=>c.messages.length))out.push({key:"new",type:"new"});
  }
  const mine=chats.filter(c=>c.messages.length&&(!here||c.project===here.id)).sort((a,b)=>b.updated-a.updated);
  const today=new Date().setHours(0,0,0,0),yesterday=new Date(today-1).setHours(0,0,0,0);
  let last="";
  for(const c of [...mine.filter(c=>c.pinned),...mine.filter(c=>!c.pinned)]){
    const day=c.pinned?"Pinned":c.updated>=today?"Today":c.updated>=yesterday?"Yesterday":"Earlier";
    if(day!==last)head(last=day);
    out.push({key:c.id,type:"chat",chat:c});
  }
  return out;
}
function make(row){
  const el=document.createElement("div");el.dataset.key=row.key;
  if(row.type==="chat"){
    el.className="chat-item";el.dataset.id=row.chat.id;
    el.innerHTML=`<button type="button" class="open"><i class="mark"></i><span class="words"><span class="title" data-raw></span><small class="hit" data-raw hidden></small></span><i class="pinned" hidden>${kit.icon("pin")}</i></button><button type="button" class="more" title="Options">${kit.icon("more")}</button>`;
  }else if(row.type==="head"){
    el.className="side-label";
    el.innerHTML=`<span>${esc(row.text)}</span>`+(row.add?`<button type="button" class="icon-btn" data-new-project title="New project" aria-label="New project">${kit.icon("plus")}</button>`:"");
  }else if(row.type==="back"){
    el.className="side-item";el.innerHTML=`<button type="button" class="open" data-back><i class="mark turn">${kit.icon("chevron-right")}</i><span class="words">All chats</span></button>`;
  }else if(row.type==="new"){
    el.className="side-item quiet";el.innerHTML=`<button type="button" class="open" data-new-project><i class="mark">${kit.icon("folder-plus")}</i><span class="words">New project</span></button>`;
  }else{
    el.className="side-item project"+(row.type==="open"?" opened":"");el.dataset.project=row.p.id;
    el.innerHTML=`<button type="button" class="open"><i class="mark"><i class="spot"></i></i><span class="words"><span class="title" data-raw></span><small class="hit" hidden></small></span></button><button type="button" class="more" title="Edit project" aria-label="Edit project">${kit.icon(row.type==="open"?"pen-line":"more")}</button>`;
  }
  return el;
}
// Changes only what is different, so a key press or a new message costs almost nothing.
function update(el,row){
  if(row.type==="chat"){
    const c=row.chat,p=projectOf(c),kind=c.messages[0]?.code?"code-xml":c.messages[0]?.picture?"image":"message-square",active=c.id===kit.current?.()?.id;
    const now=[c.title,kind,p?.id,p?.color,!!c.pinned,active,row.hit?.text].join("\n");
    if(el.now===now)return;
    el.now=now;
    el.classList.toggle("active",active);
    const open=el.firstChild;
    if(active)open.setAttribute("aria-current","true");else open.removeAttribute("aria-current");
    el.querySelector(".mark").innerHTML=p&&!openProject()?`<i class="spot" data-color="${esc(p.color)}"></i>`:kit.icon(kind);
    const title=el.querySelector(".title"),hit=el.querySelector(".hit");
    title.textContent=c.title;title.dir="auto";
    hit.hidden=!row.hit?.text;hit.innerHTML=row.hit?.text||"";
    el.querySelector(".pinned").hidden=!c.pinned;
    el.querySelector(".more").setAttribute("aria-label","Options for "+c.title);
  }else if(row.p){
    const count=kit.chats().reduce((n,c)=>n+(c.project===row.p.id&&c.messages.length>0),0),now=[row.p.name,row.p.color,row.p.goal,count].join("\n");
    if(el.now===now)return;
    el.now=now;el.querySelector(".spot").dataset.color=row.p.color;el.querySelector(".title").textContent=row.p.name;
    const small=el.querySelector(".hit");small.hidden=false;
    small.textContent=row.type==="open"&&row.p.goal?row.p.goal:count===1?"1 chat":count+" chats";
  }
}
export function renderChatList(){
  if(field.value.trim().toLowerCase()!==query||query&&searched!==kit.chats())return search();
  draw();
}
function draw(){
  const all=rows(),next=new Map();
  let at=list.firstChild;
  for(const row of all.slice(0,limit)){
    const key=row.type+row.key,el=shown.get(key)||make(row);
    update(el,row);next.set(key,el);
    if(el===at)at=at.nextSibling;else list.insertBefore(el,at);
  }
  while(at){const gone=at;at=at.nextSibling;gone.remove();}
  shown=next;
  if(!all.some(r=>r.type==="chat")){
    const empty=document.createElement("p");empty.className="empty";
    empty.textContent=query?job?"Searching…":"No matching chats.":openProject()?"New chats you start now go into this project.":"Your conversations will appear here.";
    list.append(empty);
  }
  list.more=all.length>limit;
}
const grow=e=>{const el=e.currentTarget;if(list.more&&el.scrollHeight-el.scrollTop-el.clientHeight<700){limit+=STEP;draw();}};
list.addEventListener("scroll",grow,{passive:true});$("sidebar").addEventListener("scroll",grow,{passive:true});

// ---------------------------------------------------------------- search
const lowered=new WeakMap(); // Lower-case text of each message, made once.
function low(m){
  const text=m.content||"",known=lowered.get(m);
  if(known?.text===text)return known.low;
  const made=text.toLowerCase();lowered.set(m,{text,low:made});return made;
}
function piece(text,at,size){
  const from=Math.max(0,at-14),flat=s=>esc(s.replace(/[\s#*`|>_]+/g," "));
  return (from?"…":"")+flat(text.slice(from,at)).trimStart()+"<mark>"+flat(text.slice(at,at+size))+"</mark>"+flat(text.slice(at+size,at+size+70));
}
function test(chat,q){
  const title=chat.title.toLowerCase().includes(q);
  for(let i=chat.messages.length-1;i>=0;i--){
    const at=low(chat.messages[i]).indexOf(q);
    if(at>=0)return {chat,index:i,at,text:piece(chat.messages[i].content,at,q.length)};
  }
  return title?{chat,index:-1,text:""}:null;
}
// Looks through all chats in short turns, so typing never waits for it.
function search(){
  const q=field.value.trim().toLowerCase(),before=query,narrower=q&&before&&q.startsWith(before)&&!job&&hits&&searched===kit.chats();
  clearTimeout(job);job=0;limit=STEP;
  if(!q){query="";hits=null;draw();return;}
  const from=narrower?hits.map(h=>h.chat):[...kit.chats()].filter(c=>c.messages.length).sort((a,b)=>b.updated-a.updated);
  query=q;searched=kit.chats();hits=[];
  let i=0;
  const turn=()=>{
    const until=performance.now()+9,had=hits.length;job=0;
    for(;i<from.length&&performance.now()<until;i++){const h=test(from[i],q);if(h)hits.push(h);}
    if(i<from.length)job=setTimeout(turn);
    if(!job||hits.length!==had||!list.childElementCount)draw();
  };
  turn();
}
field.oninput=search;
// Opens a chat at the message that was found, and marks the words.
function jump(h){
  const words=field.value;
  if(!kit.openChat(h.chat.id))return;
  // On a PC the results stay, to look at the next one.
  if(!matchMedia("(max-width:840px)").matches){field.value=words;search();}
  if(h.index>=0)showMessage(h.index,query||words.trim().toLowerCase());
}
export function showMessage(index,words=""){
  if(kit.firstShown()>index)kit.showEarlier(index-10);
  const el=document.querySelector(`#thread .msg[data-index="${index}"]`);
  if(!el)return;
  const body=el.querySelector(".md,.bubble")||el,walk=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);let target=el;
  while(words&&walk.nextNode()){
    const at=walk.currentNode.data.toLowerCase().indexOf(words);
    if(at<0)continue;
    const range=document.createRange();range.setStart(walk.currentNode,at);range.setEnd(walk.currentNode,at+words.length);
    target=document.createElement("mark");target.className="found";range.surroundContents(target);break;
  }
  target.closest("details")?.setAttribute("open","");
  target.scrollIntoView({block:"center"});
  if(target===el)el.classList.add("found-message");
  setTimeout(()=>{if(target!==el)target.replaceWith(...target.childNodes);else el.classList.remove("found-message");body.normalize();},4000);
}

// ---------------------------------------------------------------- what people do with a chat
export const chatById=id=>kit.chats().find(c=>c.id===id);
export async function renameChat(id){
  const chat=chatById(id);if(!chat)return;
  const title=await askText({title:"Rename chat",label:"Name",value:chat.title,max:70}),now=chatById(id);
  if(!title||!now||title===now.title)return;
  now.title=title;now.named=true;kit.persist();renderChatList();
}
export function pinChat(id){
  const c=chatById(id);if(!c)return;
  if(c.pinned)delete c.pinned;else c.pinned=true;
  kit.persist();renderChatList();
}
function chatMenu(at,id){
  const c=chatById(id);if(!c)return;
  menu(at,[{id:"pin",icon:c.pinned?"pin-off":"pin",title:c.pinned?"Unpin":"Pin",run:()=>pinChat(id)},
    {id:"rename",icon:"pen-line",title:"Rename",run:()=>renameChat(id)},
    {id:"move",icon:"folder-open",title:"Move to project",run:()=>moveMenu(at,id)},
    {id:"share",icon:"share-2",title:"Share",run:()=>kit.shareChat(id)},"line",
    {id:"delete",icon:"trash-2",title:"Delete",danger:true,run:()=>kit.removeChat(id)}],{label:"Options for "+c.title});
}
let quiet=0,press=0,start=null; // A long press has opened the menu: the click after it does nothing.
list.addEventListener("click",e=>{
  if(performance.now()<quiet)return e.preventDefault();
  if(e.target.closest("[data-new-project]"))return editProject();
  if(e.target.closest("[data-back]"))return showProject(null);
  const row=e.target.closest(".chat-item,.side-item");if(!row)return;
  const more=e.target.closest(".more"),p=row.dataset.project,id=row.dataset.id;
  if(p)return more||row.classList.contains("opened")?editProject(p):showProject(p);
  if(more)return chatMenu(more,id);
  const hit=query&&hits?.find(h=>h.chat.id===id);
  if(hit)jump(hit);else kit.openChat(id);
});
const options=(row,at)=>{if(row?.dataset.id)chatMenu(at,row.dataset.id);else if(row?.dataset.project)editProject(row.dataset.project);else return false;return true;};
list.addEventListener("contextmenu",e=>{
  const row=e.target.closest(".chat-item,.side-item");
  if(performance.now()<quiet)return e.preventDefault();
  if(options(row,e.clientX||e.clientY?{x:e.clientX,y:e.clientY}:row)){e.preventDefault();clearTimeout(press);}
});
list.addEventListener("pointerdown",e=>{
  clearTimeout(press);quiet=0;
  if(e.pointerType==="mouse")return;
  const row=e.target.closest(".chat-item,.side-item");start={x:e.clientX,y:e.clientY};
  press=setTimeout(()=>{if(options(row,start))quiet=performance.now()+800;},480);
});
list.addEventListener("pointermove",e=>{if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>9)clearTimeout(press);});
for(const name of ["pointerup","pointercancel","pointerleave"])list.addEventListener(name,()=>clearTimeout(press));
list.addEventListener("scroll",()=>clearTimeout(press),{passive:true});
list.addEventListener("keydown",e=>{
  const all=[...list.querySelectorAll(".open")],at=all.indexOf(e.target),id=e.target.closest(".chat-item,.side-item")?.dataset.id;
  if(at<0)return;
  if(e.key==="ArrowDown")all[at+1]?.focus();
  else if(e.key==="ArrowUp")(all[at-1]||field).focus();
  else if(e.key==="F2"&&id)renameChat(id);
  else if(e.key==="Delete"&&id){kit.removeChat(id);(list.querySelectorAll(".open")[at]||field).focus();}
  else return;
  e.preventDefault();
});
field.addEventListener("keydown",e=>{
  if(e.key==="ArrowDown"){e.preventDefault();list.querySelector(".open")?.focus();}
  if(e.key==="Enter"&&hits?.length){e.preventDefault();jump(hits[0]);}
  if(e.key==="Escape"&&field.value){e.stopPropagation();field.value="";search();}
});

// ---------------------------------------------------------------- continue where you left off
const HERE=kit.desktop||window.xeroyoDesktop?"PC":/iPad/.test(navigator.userAgent)||navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1?"iPad":/iPhone/.test(navigator.userAgent)?"iPhone":"PC";
hooks.sending.push(async(m,chat)=>{chat.on=HERE;});
export function ago(time){
  const min=Math.round((Date.now()-time)/60000),say=(n,unit)=>new Intl.RelativeTimeFormat(document.documentElement.lang||"en",{numeric:"auto"}).format(-n,unit);
  return min<1?"just now":min<60?say(min,"minute"):min<60*22?say(Math.round(min/60),"hour"):say(Math.max(1,Math.round(min/1440)),"day");
}
const card=document.createElement("button");card.type="button";card.id="continueCard";card.className="continue";card.hidden=true;
$("shortcuts").before(card);
hooks.home.push(home=>{
  const here=openProject(),now=kit.current?.()?.id;
  const last=home&&kit.chats().reduce((best,c)=>c.messages.length&&c.id!==now&&(!here||c.project===here.id)&&c.updated>(best?.updated||0)?c:best,null);
  card.hidden=!last;
  if(!last)return card.replaceChildren();
  const m=last.messages.at(-1),text=m.image?"A picture":kit.plainText((m.content||"").slice(0,500)).replace(/\s+/g," ").slice(0,140);
  card.dataset.id=last.id;
  card.innerHTML=`<span class="round">${kit.icon("history")}</span><span class="words"><small>Continue where you left off · ${esc(ago(last.updated))}${last.on&&last.on!==HERE?" on your "+esc(last.on):""}</small><b data-raw></b><span data-raw></span></span>${kit.icon("arrow-right")}`;
  card.querySelector("b").textContent=last.title;card.querySelector(".words>span").textContent=text;
});
card.onclick=()=>kit.openChat(card.dataset.id);
