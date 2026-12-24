// Explore: one screen with everything Xeroyo can do. People never need it, asking in the chat works too.
import {kit,hooks} from "./kit.js";
let view;
// The groups of Explore and what stands in them, in order. A feature that is not named here keeps its own group, before the last one.
const PLACES=[
  ["Write and learn","writing","study","translator"],
  ["Files and links","summarise","meeting","screen"],
  ["Pictures","pictures","edit-picture","remove-background"],
  ["Every day","briefing","reminders","kitchen","gym"],
  ["Games","chess","trivia","bricks"],
  ["My tools"],
  ["Yours","tools","projects","personality","family","usage","tour"]
];
function grouped(){
  const groups=new Map(PLACES.map(([name])=>[name,[]])),last=PLACES.at(-1)[0],end=groups.get(last);groups.delete(last);
  for(const f of hooks.features){
    const name=PLACES.find(([,...ids])=>ids.includes(f.id))?.[0]||f.group;
    if(name===last)end.push(f);else groups.set(name,[...(groups.get(name)||[]),f]);
  }
  groups.set(last,end);
  for(const [name,...ids] of PLACES){const at=f=>(ids.indexOf(f.id)+1)||99;groups.get(name).sort((a,b)=>at(a)-at(b));}
  return [...groups].filter(([,list])=>list.length);
}
// Extra tools (optional:true) can be switched off in Tools. They then disappear here and for the AI.
const off=()=>kit.data("toolsOff",[]);
let all=[];
hooks.catalog=()=>[...hooks.features,...all.filter(f=>!hooks.features.includes(f))].sort((a,b)=>all.indexOf(a)-all.indexOf(b));
hooks.isOn=id=>!kit.state().data?.toolsOff?.includes(id);
hooks.setOn=(id,on)=>{
  const list=off(),at=list.indexOf(id);
  if(on&&at>=0)list.splice(at,1);else if(!on&&at<0)list.push(id);
  apply();kit.persist();
};
function apply(){
  const own=hooks.features.filter(f=>!all.includes(f));
  hooks.features.splice(0,Infinity,...all.filter(f=>!f.optional||hooks.isOn(f.id)),...own);
}
hooks.start.push(()=>{all=[...hooks.features];apply();});
hooks.open=id=>runFeature(id);
export function openExplore(){
  view||=kit.dialog({id:"explore",title:"Explore",icon:"sparkles",wide:true});
  view.body.innerHTML=grouped().map(([name,list])=>`<h3 class="section-title">${kit.escape(name)}</h3><div class="tiles">`+
    list.map(f=>`<button class="tile" type="button" data-feature="${kit.escape(f.id)}">${kit.icon(f.icon)}<span><b>${kit.escape(f.title)}</b><small>${kit.escape(f.text)}</small></span></button>`).join("")+"</div>").join("");
  view.body.onclick=e=>{const id=e.target.closest("[data-feature]")?.dataset.feature;if(id){view.close();runFeature(id);}};
  view.open();
}
export function runFeature(id){
  const f=hooks.features.find(f=>f.id===id);
  if(!f)return false;
  if(kit.busy())return kit.toast("Finish or stop the response first."),false;
  kit.closeNav();f.run();return true;
}
export function openPlus(anchor){
  const old=document.getElementById("plusMenu");
  if(old){old.remove();return;}
  const menu=document.createElement("div");menu.id="plusMenu";menu.className="pop plus-menu";menu.setAttribute("role","menu");
  menu.innerHTML=hooks.plus.map(p=>`<button type="button" role="menuitem" data-plus="${p.id}">${kit.icon(p.icon)}<span>${kit.escape(p.title)}${p.text?`<small>${kit.escape(p.text)}</small>`:""}</span></button>`).join("");
  anchor.parentElement.append(menu);
  const close=e=>{if(e?.type==="keydown"&&e.key!=="Escape")return;if(e?.type==="pointerdown"&&(menu.contains(e.target)||anchor.contains(e.target)))return;if(menu.contains(document.activeElement))anchor.focus({preventScroll:true});menu.remove();removeEventListener("pointerdown",close,true);removeEventListener("keydown",close,true);};
  addEventListener("pointerdown",close,true);addEventListener("keydown",close,true);
  menu.onclick=e=>{const id=e.target.closest("[data-plus]")?.dataset.plus;if(!id)return;close();hooks.plus.find(p=>p.id===id).run();};
  // Never taller than the room beside the message box, and on the side with the most room when it is tight
  const box=menu.parentElement.closest(".composer").getBoundingClientRect(),here=menu.getBoundingClientRect(),up=here.top<box.top,above=box.top-18,below=innerHeight-box.bottom-18;
  if((up?above:below)<menu.offsetHeight){
    if(above>below)Object.assign(menu.style,{top:"auto",bottom:"calc(100% + 10px)",transformOrigin:"20px 100%"});
    menu.style.maxHeight=Math.min(560,above>below?above:up?above:below)+"px";
  }
  menu.querySelector("button")?.focus();
}
