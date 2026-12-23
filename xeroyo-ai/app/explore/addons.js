// Tools: switch extra tools on and off, and make your own. An own tool is only a name, an icon and text for the AI, never code.
import {kit,hooks} from "../kit.js";
import {esc,words,id,button,clicks,schema,say} from "./ui.js";
import {drawHome} from "./home.js";
const ICONS=["star","heart","brain","pen-line","briefcase","code-xml","palette","music","leaf","rocket","plane","coffee","trophy","graduation-cap","cooking-pot","dumbbell","globe","lightbulb"];
const LIMIT=4000,MOST=60;
const mine=()=>kit.data("mytools",[]);
const clean=t=>{const name=words(t?.name,40),instructions=String(t?.instructions??"").trim().slice(0,LIMIT);return name&&instructions?{id:id(),name,icon:ICONS.includes(t.icon)?t.icon:"star",instructions}:null;};
// Own tools stand in Explore and can be opened by asking.
function list(){
  for(let i=hooks.features.length-1;i>=0;i--)if(hooks.features[i].id.startsWith("my-"))hooks.features.splice(i,1);
  hooks.features.push(...mine().map(t=>({id:"my-"+t.id,group:"My tools",icon:t.icon,title:t.name,text:"Your own tool",run:()=>use(t)})));
}
hooks.synced.push(()=>{list();if(view?.el.open&&!edit)draw();});
export const helper=()=>kit.current()?.helper||null;
export function dropHelper(){const c=kit.current();if(c&&!c.messages.length){delete c.helper;kit.persist();}}
function use(t){
  view?.close();kit.newChat();const c=kit.current();if(!c||c.messages.length)return;
  c.helper={name:t.name,icon:t.icon,instructions:t.instructions};kit.persist();drawHome();kit.closeNav();kit.$("input").focus();
}
hooks.instructions.push(({chat})=>{
  const h=chat?.helper;
  return h?.instructions?"The user started this chat with a tool of their own, “"+words(h.name,40)+"”. Work the way its text says, unless that conflicts with the rules above or with family mode:\n<<<\n"+String(h.instructions).slice(0,LIMIT)+"\n>>>":"";
});
hooks.message.push((el,m,index)=>{
  const h=index===0&&m.role==="user"&&kit.current()?.helper;if(!h)return;
  const tag=document.createElement("span");tag.className="x-using";tag.dataset.raw="";tag.innerHTML=kit.icon(ICONS.includes(h.icon)?h.icon:"star")+esc(words(h.name,40));el.querySelector(".body").prepend(tag);
});
let view,edit=null;
function draw(){
  const extra=hooks.catalog().filter(f=>f.optional);
  view.body.innerHTML=edit?form():`<div class="x-head"><h3>My tools</h3><div class="x-buttons">${button("import","Import",{icon:"upload"})}${mine().length?button("export","Export all",{icon:"download"}):""}</div></div>
    <p class="help">Tell Xeroyo once how to do a job, and start a chat with it any time. A tool is only text, so it can’t run anything on your device.</p><input type="file" id="toolFile" accept=".json,application/json" hidden>
    <div class="x-list">${mine().map(t=>`<article class="x-row"><span class="x-icon">${kit.icon(t.icon)}</span><div><b data-raw>${esc(t.name)}</b><small data-raw>${esc(words(t.instructions,110))}</small></div><div class="x-buttons">${button("use","Start",{data:t.id,main:true})}<button type="button" class="icon-btn" data-do="edit" data-value="${esc(t.id)}" aria-label="Edit ${esc(t.name)}" title="Edit">${kit.icon("pencil")}</button><button type="button" class="icon-btn" data-do="export" data-value="${esc(t.id)}" aria-label="Export ${esc(t.name)}" title="Export">${kit.icon("download")}</button></div></article>`).join("")||'<p class="help">No tools yet.</p>'}</div>
    <div class="x-buttons">${button("make","Make a tool",{main:!mine().length,icon:"plus"})}</div>
    <h3 class="section-title">Extra tools</h3><p class="help">Switch off what you don’t use. It then disappears from Explore and the AI no longer offers it.</p>
    <div class="group">${extra.map(f=>`<div class="row"><label for="on-${esc(f.id)}">${esc(f.title)}<small>${esc(f.text)}</small></label><input class="switch" type="checkbox" id="on-${esc(f.id)}" data-id="${esc(f.id)}"${hooks.isOn(f.id)?" checked":""}></div>`).join("")}</div>`;
  if(edit){
    view.body.querySelector("form").onsubmit=e=>{
      e.preventDefault();const t=clean({name:kit.$("toolName").value,instructions:kit.$("toolText").value,icon:view.body.querySelector("[name=toolIcon]:checked")?.value});
      if(!t)return kit.toast("Give it a name and tell it what to do.");
      const old=mine().find(o=>o.id===edit.id);
      if(old)Object.assign(old,t,{id:old.id});else{if(mine().length>=MOST)return kit.toast("Delete one first: "+MOST+" is the most.");mine().push(t);}
      saved();const start=e.submitter?.value==="start";edit=null;draw();if(start)use(old||t);else kit.toast("Saved.");
    };
  }else{
    kit.$("toolFile").onchange=e=>{const f=e.target.files[0];e.target.value="";if(f)load(f).catch(err=>kit.toast(err.message,6000));};
    view.body.querySelector(".group").onchange=e=>{const box=e.target.closest("[data-id]");if(box)hooks.setOn(box.dataset.id,box.checked);};
  }
}
const form=()=>`<form class="x-form"><label class="field-label" for="toolName">Name</label><input id="toolName" maxlength="40" required placeholder="Email writer" value="${esc(edit.name||"")}">
  <fieldset class="x-icons"><legend class="field-label">Icon</legend>${ICONS.map(i=>`<label title="${i}"><input type="radio" name="toolIcon" value="${i}" aria-label="${i}"${i===(edit.icon||"star")?" checked":""}>${kit.icon(i)}</label>`).join("")}</fieldset>
  <label class="field-label" for="toolText">What should it do, and how?</label><textarea id="toolText" rows="8" maxlength="${LIMIT}" required placeholder="Write short, friendly business emails. Ask me who it is for and what I want, then give a subject line and the email.">${esc(edit.instructions||"")}</textarea>
  <div class="x-buttons"><button class="btn btn-primary" value="start">Save and start</button><button class="btn" value="save">Save</button>${button("back","Cancel")}${edit.id?button("remove","Delete",{icon:"trash-2"}):""}</div></form>`;
function saved(){list();kit.persist();}
async function load(file){
  if(file.size>400000)throw Error("This file is too large for a Xeroyo tool.");
  let data;try{data=JSON.parse(await file.text());}catch{}
  if(data?.format!=="xeroyo-tools/1"||!Array.isArray(data.tools))throw Error("This is not a file with Xeroyo tools.");
  const tools=data.tools.slice(0,MOST-mine().length).map(clean).filter(Boolean);
  if(!tools.length)throw Error(mine().length>=MOST?"Delete a tool first: "+MOST+" is the most.":"There are no usable tools in this file.");
  if(!await kit.ask("Import "+(tools.length===1?"“"+tools[0].name+"”":tools.length+" tools")+"?","Only use tools from people you trust. "+(tools.length===1?"Its text: ":"The first one says: ")+words(tools[0].instructions,280),"Import"))return;
  mine().push(...tools);saved();draw();kit.toast(tools.length===1?tools[0].name+" is ready.":tools.length+" tools are ready.");
}
export function openTools(){
  if(!view){
    view=kit.dialog({id:"tools",title:"Tools",wide:true});
    clicks(view.el,{
      use(v){const t=mine().find(t=>t.id===v);if(t)use(t);},make(){edit={};draw();kit.$("toolName").focus();},edit(v){edit={...mine().find(t=>t.id===v)};draw();},back(){edit=null;draw();},import:()=>kit.$("toolFile").click(),
      async remove(){if(!await kit.ask("Delete “"+edit.name+"”?","Chats that you started with it stay.","Delete"))return;mine().splice(mine().findIndex(t=>t.id===edit.id),1);edit=null;saved();draw();},
      export(v){const tools=mine().filter(t=>!v||t.id===v).map(({name,icon,instructions})=>({name,icon,instructions}));
        kit.saveBlob(new Blob([JSON.stringify({format:"xeroyo-tools/1",tools},null,2)],{type:"application/json"}),(v?tools[0].name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"tool":"my-tools")+".json");}
    });
  }
  edit=null;draw();view.open();
}
hooks.start.push(list);
hooks.features.push({id:"tools",group:"Yours",icon:"puzzle",title:"Tools",text:"Make your own tools, and switch extra ones on or off",run:openTools});
hooks.tools.push(({userMsg})=>userMsg.code||!/\b(?:tools?|helpers?|assistants?|bots?|gpts?)\b/i.test(userMsg.content)?[]:[{
  name:"make_tool",last:true,description:"Save a tool of the user's own: a name and instructions for the AI, which they can start from Explore. Only when they ask you to make or save their own tool, helper or assistant inside Xeroyo, never for a program, app or website.",
  parameters:schema({name:say("Short name"),instructions:say("Complete instructions for the AI on what to do and how, written to it as you"),icon:say("Icon",{enum:ICONS})},["name","instructions"]),
  run(data){const t=clean(data);if(!t)return "Error: give a name and instructions.";if(mine().length>=MOST)return "They already have "+MOST+" tools and must delete one first.";mine().push(t);saved();return "Saved as “"+t.name+"”. It is in Explore under My tools. Say so in one sentence.";}
}]);
