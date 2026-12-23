// Keyboard shortcuts, and the screen that lists them (Ctrl+/).
import {kit} from "./kit.js";
const $=kit.$,mac=/Mac|iPad|iPhone/.test(navigator.platform||""),MOD=mac?"⌘":"Ctrl";
const click=sel=>[...document.querySelectorAll(sel)].at(-1)?.click();
const KEYS=[
  ["Chats",[[[MOD,"I"],"New chat"],[[MOD,"K"],"Search chats"],[["Alt","↑"],"Newer chat"],[["Alt","↓"],"Older chat"],[["F2"],"Rename the chat in the list"],[["Del"],"Delete the chat in the list"]]],
  ["Messages",[[["Enter"],"Send"],[["Shift","Enter"],"New line"],[["↑"],"Edit your last message, when the box is empty"],[["/"],"Go to the message box"],[["Esc"],"Stop the answer"],[[MOD,"Shift","U"],"Copy the last answer"],[[MOD,"Shift","L"],"Read the last answer aloud"]]],
  ["Xeroyo",[[[MOD,"B"],"Show or hide the sidebar"],[[MOD,","],"Settings"],[[MOD,"Shift","E"],"Share this chat"],[[MOD,"/"],"This list"]]]
];
let view;
export function shortcuts(){
  view||=kit.dialog({id:"keys",title:"Keyboard shortcuts",icon:"keyboard",html:KEYS.map(([name,list])=>`<h3 class="section-title">${name}</h3><dl class="keys">${list.map(([keys,text])=>`<div><dt>${text}</dt><dd>${keys.map(k=>`<kbd>${k}</kbd>`).join("")}</dd></div>`).join("")}</dl>`).join("")});
  if(view.el.open)view.close();else view.open();
}
$("quickKeys").onclick=()=>{$("moreMenu").hidden=true;shortcuts();};
// Without a keyboard the list is of no use.
if(matchMedia("(hover:none) and (pointer:coarse)").matches)$("quickKeys").hidden=true;
function step(by){
  const list=kit.chats().filter(c=>c.messages.length).sort((a,b)=>b.updated-a.updated),at=list.findIndex(c=>c.id===kit.current()?.id),to=list[at<0?0:at+by];
  if(to)kit.openChat(to.id);
}
document.addEventListener("keydown",e=>{
  if($("app").hidden||e.isComposing||e.defaultPrevented)return;
  const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase(),typing=e.target.closest?.("input,textarea,select,[contenteditable]"),dialog=document.querySelector("dialog[open]");
  const go=run=>{e.preventDefault();run();};
  if(mod&&(key==="/"||key==="?"||e.code==="Slash")&&(!dialog||dialog.id==="keys"))return go(shortcuts);
  if(dialog)return;
  if(mod&&e.shiftKey&&!e.altKey){
    if(key==="u")go(()=>click('.assistant [data-act="copy-msg"]'));
    else if(key==="l")go(()=>click('.assistant [data-act="speak"]'));
    else if(key==="e")go(()=>kit.shareChat());
  }else if(mod&&!e.altKey){
    if(key==="b")go(()=>$("app").classList.contains("compact")||matchMedia("(max-width:840px)").matches&&!$("app").classList.contains("nav-open")?kit.openNav():$("closeNav").click());
    else if(key===",")go(kit.openSettings);
  }else if(e.altKey&&!mod&&!e.shiftKey&&(key==="arrowup"||key==="arrowdown"))go(()=>step(key==="arrowup"?-1:1));
  else if(key==="/"&&!typing&&!mod&&!e.altKey)go(()=>$("input").focus());
  else if(key==="arrowup"&&e.target.id==="input"&&!e.target.value&&!kit.busy()&&kit.current()?.messages.length)go(()=>click('.user [data-act="edit"]'));
  else if(key==="escape"&&kit.busy()&&!document.querySelector(".menu,#plusMenu,.lightbox")&&$("moreMenu").hidden&&$("preview").hidden&&!$("app").classList.contains("nav-open"))kit.stop();
});
