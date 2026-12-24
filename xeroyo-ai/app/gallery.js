// Pictures: every picture made or attached in the chats, and the big view with swipe, download and "make another".
import {kit,hooks} from "./kit.js";
const real=src=>/^data:image\/(jpeg|png|webp);base64,/.test(src);
const all=()=>[...kit.chats()].sort((a,b)=>b.updated-a.updated).flatMap(c=>c.messages.flatMap(m=>[
  ...(m.image&&real(m.image.url)?[{src:m.image.url,text:String(m.image.prompt||""),made:true,chat:c.id}]:[]),
  ...(Array.isArray(m.images)?m.images:[]).filter(real).map(src=>({src,text:String(m.content||""),made:false,chat:c.id}))]).reverse());

// ---------------------------------------------------------------- big view
let view,strip,list=[],at=0;
function build(){
  view=document.createElement("dialog");view.className="lightbox dark";view.setAttribute("aria-label","Picture");
  view.innerHTML=`<div class="big-bar"><span id="bigCount"></span><div class="grow"></div><button type="button" class="icon-btn" data-big="close" aria-label="Close">${kit.icon("x")}</button></div>
    <div class="big-strip" tabindex="-1"></div>
    <button type="button" class="icon-btn big-step back" data-big="back" aria-label="Previous picture">${kit.icon("chevron-left")}</button><button type="button" class="icon-btn big-step next" data-big="next" aria-label="Next picture">${kit.icon("chevron-right")}</button>
    <div class="big-foot"><p id="bigText"></p><div class="big-acts"><button type="button" class="btn" data-big="save">${kit.icon("download")}Download</button><button type="button" class="btn btn-primary" data-big="again">${kit.icon("wand-sparkles")}Make another like this</button><button type="button" class="btn" data-big="chat">${kit.icon("message-square")}Open chat</button></div></div>`;
  document.body.append(view);strip=view.querySelector(".big-strip");
  let wait;
  strip.onscroll=()=>{clearTimeout(wait);wait=setTimeout(()=>{const i=Math.round(strip.scrollLeft/strip.clientWidth);if(i!==at&&list[i]){at=i;label();}},60);};
  view.addEventListener("close",()=>{strip.replaceChildren();list=[];});
  view.addEventListener("keydown",e=>{if(e.key==="ArrowLeft")go(at-1);if(e.key==="ArrowRight")go(at+1);});
  view.addEventListener("click",e=>{
    const act=e.target.closest("[data-big]")?.dataset.big;
    if(!act){if(e.target.closest(".big-strip")&&e.target.tagName!=="IMG")view.close();return;}
    if(act==="close")view.close();
    if(act==="back")go(at-1);
    if(act==="next")go(at+1);
    if(act==="save")save(list[at]);
    if(act==="again")again(list[at]);
    if(act==="chat"){const id=list[at].chat;if(kit.busy())return kit.toast("Finish or stop the response first.");view.close();gallery?.close();kit.openChat(id);}
  });
}
function label(){
  const p=list[at];
  view.querySelector("#bigCount").textContent=list.length>1?at+1+" of "+list.length:"";
  view.querySelector("#bigText").textContent=p.text||"";
  view.querySelector("[data-big=chat]").hidden=!p.chat;
  view.querySelector(".back").disabled=!at;view.querySelector(".next").disabled=at===list.length-1;
  // Only the picture on screen and its neighbours are decoded.
  [...strip.children].forEach((cell,i)=>{const img=cell.firstChild,near=Math.abs(i-at)<2;if(near&&!img.src)img.src=list[i].src;else if(!near)img.removeAttribute("src");});
}
function go(i,smooth=true){
  if(!list[i])return;
  at=i;label();strip.scrollTo({left:i*strip.clientWidth,behavior:smooth&&!matchMedia("(prefers-reduced-motion:reduce)").matches?"smooth":"instant"});
}
export function openPicture(src,from,index){
  if(!view)build();
  list=from||all();at=index??list.findIndex(p=>p.src===src);
  if(at<0){list=[{src,text:""}];at=0;}
  strip.innerHTML=list.map(()=>`<div class="big-cell"><img alt=""></div>`).join("");
  if(!view.open)view.showModal();
  go(at,false);
}
async function save(p){
  const type=/^data:(image\/\w+)/.exec(p.src)[1],bytes=Uint8Array.from(atob(p.src.split(",")[1]),c=>c.charCodeAt(0));
  const name=(p.made&&p.text||"picture").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,40).replace(/^-|-$/g,"")||"picture";
  await kit.saveBlob(new Blob([bytes],{type}),"xeroyo-"+name+"."+type.slice(6).replace("jpeg","jpg"));
}
function again(p){
  if(kit.busy())return kit.toast("Finish or stop the response first.");
  view.close();gallery?.close();
  if(p.chat!==kit.current()?.id)kit.newChat();
  if(p.made&&p.text)kit.send("Make another picture of "+p.text.replace(/^(?:an?|the|another)?\s*(?:picture|image|photo)\s+of\s+/i,""),{aside:true});
  else kit.send("Make a new picture like this one, with the same style and subject.",{images:[p.src]});
}

// ---------------------------------------------------------------- the Pictures screen
let gallery,filter="all";
export function openGallery(){
  if(!gallery){
    gallery=kit.dialog({id:"gallery",title:"Pictures",icon:"images",wide:true,html:`<div class="tabs" role="group" aria-label="Which pictures">${[["all","All"],["made","Made by Xeroyo"],["mine","Attached by you"]].map(([v,t])=>`<button type="button" data-show="${v}">${t}</button>`).join("")}</div><div class="shots"></div>`});
    gallery.body.onclick=e=>{
      const show=e.target.closest("[data-show]")?.dataset.show,shot=e.target.closest(".shot");
      if(show){filter=show;fill();}
      if(shot)openPicture(rows[+shot.dataset.at].src,rows,+shot.dataset.at);
      if(e.target.closest("[data-first]")){gallery.close();kit.fillPrompt("Make a picture of ");}
    };
    gallery.el.addEventListener("close",()=>{gallery.body.querySelector(".shots").replaceChildren();rows=[];});
  }
  fill();gallery.open();
}
let rows=[];
function fill(){
  rows=all().filter(p=>filter==="all"||p.made===(filter==="made"));
  gallery.body.querySelectorAll("[data-show]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.show===filter));
  const box=gallery.body.querySelector(".shots");
  box.classList.toggle("none",!rows.length);
  if(!rows.length){box.innerHTML=`<div class="nothing"><span class="logo"></span><b>No pictures yet</b><small>${filter==="mine"?"Pictures you attach to a message appear here.":"Ask for one in any chat and it will be kept here."}</small>${filter==="mine"?"":`<button type="button" class="btn btn-primary" data-first>Make a picture</button>`}</div>`;return;}
  box.innerHTML=rows.map((p,i)=>`<button type="button" class="shot" data-at="${i}" aria-label="${kit.escape(p.text.slice(0,120)||"Attached picture")}"><img loading="lazy" decoding="async" alt=""></button>`).join("");
  box.querySelectorAll("img").forEach((img,i)=>{img.onload=()=>img.classList.add("in");img.src=rows[i].src;});
}
hooks.features.push({id:"pictures",group:"Pictures",icon:"images",title:"Your pictures",text:"Every picture made or attached, to look at, save or make again",run:openGallery});
document.getElementById("picturesBtn").onclick=()=>{kit.closeNav();openGallery();};
