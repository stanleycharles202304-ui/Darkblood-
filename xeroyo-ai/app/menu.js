// A small menu next to a button or the pointer. On phones it comes up from the bottom of the screen.
import {kit} from "./kit.js";
let shut=()=>{};
// at: an element or {x,y}. items: {id,icon,title,text,color,danger,on,run()} or "line" for a divider.
export function menu(at,items,{label="Menu"}={}){
  shut();
  const back=document.createElement("div"),el=document.createElement("div"),from=document.activeElement;
  back.className="menu-back";el.className="menu";el.setAttribute("role","menu");el.setAttribute("aria-label",label);
  el.innerHTML=items.map((m,i)=>m==="line"?"<hr>":`<button type="button" role="menuitem" data-n="${i}"${m.id?` data-do="${kit.escape(m.id)}"`:""}${m.danger?' class="danger"':""}>${m.color?`<i class="spot" data-color="${kit.escape(m.color)}"></i>`:kit.icon(m.icon)}<span${m.color||m.raw?" data-raw":""}>${kit.escape(m.title)}${m.text?`<small>${kit.escape(m.text)}</small>`:""}</span>${m.on?kit.icon("check"):""}</button>`).join("");
  (document.querySelector("dialog[open]:modal")||document.body).append(back,el);
  if(!matchMedia("(max-width:600px)").matches){
    const box=at.getBoundingClientRect?.()||{left:at.x,right:at.x,top:at.y,bottom:at.y},w=el.offsetWidth,h=el.offsetHeight;
    const below=box.bottom+6+h<innerHeight-8;
    el.style.left=Math.max(8,Math.min(box.left,innerWidth-w-8))+"px";
    el.style.top=Math.max(8,below?box.bottom+6:Math.min(box.top-h-6,innerHeight-h-8))+"px";
    el.style.transformOrigin=(box.left+w>innerWidth?"right ":"left ")+(below?"top":"bottom");
  }
  const buttons=[...el.querySelectorAll("button")];
  shut=(refocus=true)=>{
    shut=()=>{};back.remove();el.remove();removeEventListener("keydown",keys,true);
    if(refocus&&from?.isConnected)from.focus({preventScroll:true});
  };
  const keys=e=>{
    const now=buttons.indexOf(document.activeElement),go={ArrowDown:now+1,ArrowUp:now<0?-1:now-1,Home:0,End:-1}[e.key];
    if(e.key==="Escape"||e.key==="Tab")shut();
    else if(go!==undefined)buttons.at(go%buttons.length).focus();
    else return;
    e.preventDefault();e.stopPropagation();
  };
  addEventListener("keydown",keys,true);
  // After a long press the finger is still down: letting go must not close the menu or choose anything.
  let armed=false;
  back.onpointerdown=el.onpointerdown=()=>{armed=true;};
  back.onclick=e=>{if(armed||!e.detail)shut();};
  back.oncontextmenu=el.oncontextmenu=e=>e.preventDefault();
  el.onclick=e=>{const b=e.target.closest("[data-n]");if(b&&(armed||!e.detail)){shut();items[+b.dataset.n].run();}};
  buttons[0]?.focus({preventScroll:true});
  return shut;
}
kit.menu=menu;
// Asks for one line of text. Resolves to the text, or null.
export function askText({title,label,value="",yes="Save",max=80,icon}){
  return new Promise(done=>{
    const d=kit.dialog({id:"askText",title,icon,html:`<form><label class="field-label" for="askTextValue">${kit.escape(label)}</label><input id="askTextValue" maxlength="${max}" autocomplete="off"><div class="modal-actions"><div class="grow"></div><button type="button" class="btn">Cancel</button><button class="btn btn-primary">${kit.escape(yes)}</button></div></form>`});
    const input=d.body.querySelector("input");let out=null;
    input.value=value;
    d.body.querySelector("form").onsubmit=e=>{e.preventDefault();if(!input.value.trim())return input.focus();out=input.value.trim();d.close();};
    d.body.querySelector("[type=button]").onclick=()=>d.close();
    d.el.addEventListener("close",()=>{d.el.remove();done(out);},{once:true});
    d.open();input.focus();input.select();
  });
}
