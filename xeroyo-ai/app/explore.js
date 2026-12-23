// Explore: one screen with everything Xeroyo can do. People never need it, asking in the chat works too.
import {kit,hooks} from "./kit.js";
let view;
export function openExplore(){
  view||=kit.dialog({id:"explore",title:"Explore",icon:"sparkles",wide:true});
  const groups=Map.groupBy?Map.groupBy(hooks.features,f=>f.group):hooks.features.reduce((m,f)=>m.set(f.group,[...(m.get(f.group)||[]),f]),new Map());
  view.body.innerHTML=[...groups].map(([name,list])=>`<h3 class="section-title">${kit.escape(name)}</h3><div class="tiles">`+
    list.map(f=>`<button class="tile" type="button" data-feature="${f.id}">${kit.icon(f.icon)}<span><b>${kit.escape(f.title)}</b><small>${kit.escape(f.text)}</small></span></button>`).join("")+"</div>").join("");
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
  const close=e=>{if(e?.type==="keydown"&&e.key!=="Escape")return;if(e?.type==="pointerdown"&&(menu.contains(e.target)||anchor.contains(e.target)))return;menu.remove();removeEventListener("pointerdown",close,true);removeEventListener("keydown",close,true);};
  addEventListener("pointerdown",close,true);addEventListener("keydown",close,true);
  menu.onclick=e=>{const id=e.target.closest("[data-plus]")?.dataset.plus;if(!id)return;close();hooks.plus.find(p=>p.id===id).run();};
  menu.querySelector("button")?.focus();
}
