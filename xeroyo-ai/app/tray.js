// The files and pictures waiting above the message box, however they got there: + menu, drop, paste or a tool.
import {kit,hooks} from "./kit.js";
import {size} from "./attachments.js";
import {isPicture} from "./files.js";
const FILES=12,PICTURES=8;
const holder=()=>document.getElementById("attachments");
// Signs that turn the writing direction could make "x.exe" look like "exe.x".
const cut=full=>{const name=full.replace(/[\u202a-\u202e\u2066-\u2069\u0000-\u001f]/g,"");return name.length>100?name.slice(0,60)+"…"+name.slice(-39):name;};
export const iconFor=f=>f.icon||(/^(?:Video)$/.test(f.kind)?"film":f.kind==="Sound"?"audio-lines":f.code?"file-code":"file-text");
export const about=f=>[f.kind,f.detail,f.size?size(f.size):"",f.note].filter(Boolean).join(" · ");
// What Xeroyo got out of a file, so nobody has to guess whether it was read.
export function showFile(f){
  const view=kit.dialog({id:"fileView",title:f.name,icon:iconFor(f),wide:true,html:`<p class="help">${kit.escape(about(f))}</p><div class="file-pictures"></div><pre class="file-text" data-raw tabindex="0"></pre>`});
  view.el.querySelector("h2").dataset.raw="";
  for(const url of f.images||[]){const img=new Image();img.src=url;img.alt="";view.body.querySelector(".file-pictures").append(img);}
  const text=f.text||"";
  view.body.querySelector("pre").textContent=text.length>200000?text.slice(0,200000)+"\n\n… "+kit.number(text.length-200000)+" more characters":text;
  view.el.addEventListener("close",()=>view.el.remove());view.open();
}
export function fileChip(f,{remove,open=()=>showFile(f)}={}){
  const el=document.createElement("div");el.className="file-chip attached"+(f.reading?" reading":"");
  el.innerHTML=`<button type="button" class="file-open">${f.reading?'<span class="spinner"></span>':kit.icon(iconFor(f))}<span><b data-raw></b><small></small></span></button>`+
    (remove?`<button type="button" class="file-remove">${kit.icon("x")}</button>`:"");
  el.querySelector("b").textContent=f.name;
  el.querySelector("small").textContent=f.reading?f.status||"Reading…":about(f);
  const main=el.querySelector(".file-open");main.disabled=!!f.reading;main.title=f.reading?"":"Show what Xeroyo read";main.onclick=open;
  if(remove){const b=el.querySelector(".file-remove");b.title="Remove attachment";b.setAttribute("aria-label","Remove "+f.name);b.onclick=remove;}
  return el;
}
const load=url=>new Promise((ok,bad)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>bad(new Error("Couldn’t open that picture."));i.src=url;});
// A photo as the AI gets it. Screens keep more detail, because their text is small.
export async function photo(blob,most=1280){
  const url=URL.createObjectURL(blob);
  try{
    const img=await load(url),s=Math.min(1,most/Math.max(img.width,img.height)),c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(img.width*s));c.height=Math.max(1,Math.round(img.height*s));
    const pen=c.getContext("2d");pen.fillStyle="#fff";pen.fillRect(0,0,c.width,c.height);pen.drawImage(img,0,0,c.width,c.height); // JPEG has no transparency
    return c.toDataURL("image/jpeg",.85);
  }finally{URL.revokeObjectURL(url);}
}
export const tray={
  files:[],pictures:[],changed:()=>{},epoch:0,loading:0,
  get empty(){return !tray.files.length&&!tray.pictures.length;},
  get busy(){return tray.files.find(f=>f.reading)||(tray.loading?{name:"the picture"}:null);},
  clear(){tray.epoch++;tray.loading=0;tray.files.forEach(f=>f.stop?.abort());tray.files=[];tray.pictures=[];tray.draw();},
  // Hands everything over to a message.
  take(){
    const files=tray.files.map(({stop,reading,status,...f})=>f),pictures=tray.pictures;
    tray.epoch++;tray.files=[];tray.pictures=[];tray.draw();return {files,pictures};
  },
  file(f){if(tray.files.length>=FILES){kit.toast("Attach up to "+FILES+" files at a time.");return false;}tray.files.push(f);tray.draw();return true;},
  picture(url){if(tray.pictures.length>=PICTURES){kit.toast("Attach up to "+PICTURES+" pictures.");return false;}tray.pictures.push(url);tray.draw();return true;},
  add(list){
    const files=[...list];
    if(files.filter(isPicture).length>PICTURES-tray.pictures.length)kit.toast("Attach up to "+PICTURES+" pictures.");
    for(const f of files)if(isPicture(f))tray.photo(f);else tray.read(f);
  },
  async photo(f){
    const epoch=tray.epoch;
    if(tray.pictures.length+tray.loading>=PICTURES)return;
    if(f.size>40e6)return kit.toast("Choose a picture under 40 MB.");
    tray.loading++;tray.draw();
    try{const url=await photo(f);if(epoch===tray.epoch)tray.pictures.push(url);}
    catch{if(epoch===tray.epoch)kit.toast(/\.hei[cf]$/i.test(f.name)||/hei[cf]/.test(f.type)?"This device can’t open HEIC photos. Save it as JPEG, or attach it on your iPhone.":"Couldn’t open that picture.",6000);}
    finally{if(epoch===tray.epoch){tray.loading--;tray.draw();}}
  },
  async read(f){
    const reader=hooks.files.find(h=>h.match(f)),stop=new AbortController();
    if(!reader)return kit.toast("Xeroyo can’t read this kind of file yet.");
    const mine={name:cut(f.name),size:f.size,reading:true,status:"Reading…",text:"",stop};
    if(!tray.file(mine))return;
    try{
      const out=await reader.read(f,{signal:stop.signal,progress(text){mine.status=text;const el=tray.chip(mine);if(el)el.textContent=text;}});
      if(!tray.files.includes(mine))return;
      Object.assign(mine,out,{name:cut(out.name||f.name),reading:false});
      for(const key of ["code","images","note","detail","total"])if(!mine[key]||!mine[key].length&&key==="images")delete mine[key];
    }catch(e){
      if(!tray.files.includes(mine))return;
      tray.files=tray.files.filter(x=>x!==mine);kit.toast(e.message||"Couldn’t read this file.",7000);
    }
    tray.draw();
  },
  chip(f){return holder().querySelector(`[data-file="${tray.files.indexOf(f)}"] small`);},
  draw(){
    const box=holder();box.replaceChildren();
    tray.files.forEach((f,i)=>{
      const el=fileChip(f,{remove(){f.stop?.abort();tray.files=tray.files.filter(x=>x!==f);tray.draw();}});
      el.dataset.file=i;box.append(el);
    });
    tray.pictures.forEach((src,i)=>{
      const d=document.createElement("div");d.className="thumb";
      d.innerHTML=`<button type="button" class="thumb-open" title="Edit this picture" aria-label="Edit this picture"><img alt="Attached picture"></button><button type="button" class="thumb-remove" aria-label="Remove picture">${kit.icon("x")}</button>`;
      d.querySelector("img").src=src;
      d.querySelector(".thumb-open").onclick=()=>kit.editPicture?.(src,url=>{const at=tray.pictures.indexOf(src);if(at>=0){tray.pictures[at]=url;tray.draw();}});
      d.querySelector(".thumb-remove").onclick=()=>{tray.pictures.splice(i,1);tray.draw();};
      box.append(d);
    });
    if(tray.loading){const d=document.createElement("div");d.className="thumb skeleton";box.append(d);}
    tray.changed();
  }
};
