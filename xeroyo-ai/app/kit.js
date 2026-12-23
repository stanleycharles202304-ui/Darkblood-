// The place where features plug into the app, so that each one can live in its own file.
// A feature file imports {kit,hooks}, registers itself when it is loaded, and is imported once in features.js.
import ICONS from "./vendor/icons.js";
import {deviceKeys} from "./merge.js";
export const hooks={
  features:[],     // {id,group,icon,title,text,run()}: a card in Explore, also known to the AI (open_screen)
  plus:[],         // {id,icon,title,text,run()}: a row in the + menu of the message box
  instructions:[], // ({chat,userMsg,code,spoken}) => text for the AI's instructions, or ""
  tools:[],        // ({chat,userMsg,signal,step,source,web,reply}) => [{name,description,parameters,run(args)}]
  message:[],      // (el,m,index) => {}: adds something to a message on the screen
  acts:{},         // name: (m,{button,el,chat,index}) => {}: a click on <button data-act="name"> in a message
  files:[],        // {match(file),read(file,{progress,signal}) => {text,images?,kind,detail,note,code}}: more kinds of attachments
  direct:[],       // async ({chat,userMsg,reply,step,signal}) => true: answers without the AI, by filling in reply
  picture:[],      // (text) => reason why this picture is not made, or ""
  sending:[],      // async (userMsg,chat) => {}: runs before a message is saved and answered
  finishing:[],    // (reply,{chat,userMsg}) => {}: runs when an answer has ended, before it is drawn for the last time and saved
  answered:[],     // (reply,{chat,userMsg}) => {}: runs when an answer is complete (not when it failed)
  synced:[],       // (ids) => {}: another window or device changed something, for example ids "chat/…", "set/style", "data/folders"
  fresh:[],        // (chat) => {}: a new, empty chat was opened
  home:[],         // (home) => {}: the start screen was drawn (home is false when a conversation is open)
  start:[],        // () => {}: someone signed in
  stop:[],         // () => {}: they signed out
};
// app.js fills in the rest: state(), settings, chats(), current(), busy(), persist(), renderAll(), newChat(), openChat(id),
// tray (attachments), choose(accept), editPicture(url,done), send(text,extra), fillPrompt(text), saveBlob(blob,name), renderMarkdown(text), openPreview(html), closeNav(), ask(title,detail,yes),
// toast(text,ms,{label,run}) with a button such as Undo, menu(at,items) from menu.js, readAloud(text), stopReading().
export const kit={
  $:id=>document.getElementById(id),
  escape:s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),
  icon:name=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||""}</svg>`,
  // Saved with the account and synced, for example kit.data("folders",[]). Change the returned value, then call kit.persist().
  // Call kit.data() again each time. Give entries of a list an id: two devices can then change it at once without losing anything.
  data(name,empty){const all=kit.state().data||={};return all[name]??=empty;},
  // A dialog in the app's style. Returns {el,body,actions,open(),close()}. html is trusted: escape what people typed.
  dialog({id,title,icon,html="",wide=false}){
    const el=document.createElement("dialog");el.id=id;el.className="modal"+(wide?" wide":"");
    el.innerHTML=`<div class="modal-body"><div class="modal-head"><h2>${icon?kit.icon(icon):""}${kit.escape(title)}</h2><button class="icon-btn" type="button" data-close aria-label="Close">${kit.icon("x")}</button></div><div class="modal-content">${html}</div><div class="modal-actions" hidden></div></div>`;
    el.querySelector("[data-close]").onclick=()=>el.close();
    el.addEventListener("click",e=>{if(e.target===el)el.close();});
    document.body.append(el);
    return {el,body:el.querySelector(".modal-content"),actions:el.querySelector(".modal-actions"),open(){kit.closeNav?.();if(!el.open)el.showModal();},close(){el.close();}};
  },
  // A row in Settings that saves itself and follows the account. device:true keeps it on this device (voices, screen size). type: "switch", "select" ([[value,label],…]) or "text". section is a heading in Settings.
  setting({section,key,value,label,help="",type="switch",options=[],device=false,changed=()=>{}}){
    if(device)deviceKeys.add(key);
    kit.settings[key]=value;
    if(type==="select")kit.choices[key]=options.map(o=>o[0]);
    let group=[...document.querySelectorAll("#settings .section-title")].find(h=>(h.dataset.section||h.textContent)===section)?.nextElementSibling;
    if(!group){
      const h=document.createElement("h3");h.className="section-title";h.textContent=section;
      group=document.createElement("div");group.className="group";
      document.querySelector("#settings .modal-actions").before(h,group);
    }
    const row=document.createElement("div");row.className="row"+(type==="text"?" stack":"");
    row.innerHTML=`<label for="set-${key}">${kit.escape(label)}${help?`<small>${kit.escape(help)}</small>`:""}</label>`+
      (type==="switch"?`<input class="switch" type="checkbox" id="set-${key}">`:type==="select"?`<select id="set-${key}"></select>`:`<textarea id="set-${key}" rows="2" maxlength="4000"></textarea>`);
    const input=row.lastElementChild;
    if(type==="select")input.replaceChildren(...options.map(([v,t])=>new Option(t,v)));
    input.onchange=()=>{kit.settings[key]=type==="switch"?input.checked:input.value;changed(kit.settings[key]);kit.persist();};
    kit.fills.push(()=>{if(type==="switch")input.checked=kit.settings[key];else input.value=kit.settings[key];});
    group.append(row);
    return input;
  },
  settings:{},choices:{},fills:[],
};
