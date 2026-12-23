// Theme, accent colour, text size and sounds in Settings, the loading screen, message entrances and the preview divider.
import {kit,hooks} from "./kit.js";
import {sound} from "./sounds.js";
const $=kit.$,look=window.xeroyoLook,now=look.get();
const ACCENTS={coral:"Coral",amber:"Amber",sage:"Sage",sky:"Sky",lilac:"Lilac",rose:"Rose"};
Object.assign(kit.settings,{...now,sounds:false});
Object.assign(kit.choices,{theme:["dark","light","device"],accent:Object.keys(ACCENTS),text:["normal","large","huge"]});

// ---------------------------------------------------------------- settings
const choice=(name,list,cls)=>`<div class="${cls}" role="radiogroup" aria-labelledby="look-${name}">`+list.map(([v,t,inner])=>`<label title="${t}"><input type="radio" name="look-${name}" value="${v}" aria-label="${t}"><span${cls==="swatches"?` data-swatch="${v}"`:""}>${inner??t}</span></label>`).join("")+"</div>";
$("lookGroup").innerHTML=
  `<div class="row stack"><span id="look-theme">Theme</span>${choice("theme",[["dark","Dark",kit.icon("moon")+"Dark"],["light","Light",kit.icon("sun")+"Light"],["device","Same as this device",kit.icon("smartphone")+"Device"]],"seg")}</div>`+
  `<div class="row"><span id="look-accent">Colour</span>${choice("accent",Object.entries(ACCENTS).map(([v,t])=>[v,t,""]),"swatches")}</div>`+
  `<div class="row stack"><span id="look-text">Text size</span>${choice("text",[["normal","Normal"],["large","Large"],["huge","Very large"]],"seg")}</div>`+
  `<div class="row"><label for="set-sounds">Sounds<small>Soft sounds when you send, when an answer is ready and in calls.</small></label><input class="switch" type="checkbox" id="set-sounds"></div>`;
$("lookGroup").onchange=e=>{
  if(e.target.id==="set-sounds"){kit.settings.sounds=e.target.checked;sound("ready");}
  else{const key=e.target.name.slice(5);kit.settings[key]=e.target.value;look.set({[key]:e.target.value});}
  kit.persist();
};
kit.fills.push(()=>{
  for(const key of ["theme","accent","text"]){const box=document.querySelector(`[name=look-${key}][value=${kit.settings[key]}]`);if(box)box.checked=true;}
  $("set-sounds").checked=kit.settings.sounds;
});
hooks.start.push(()=>look.set({theme:kit.settings.theme,accent:kit.settings.accent,text:kit.settings.text}));

// ---------------------------------------------------------------- loading screen
const opening=$("opening"),splash=$("splash");
function opened(){
  if(!opening.hidden||!splash.isConnected)return;
  watch.disconnect();splash.classList.add("gone");
  setTimeout(()=>splash.remove(),420);
}
const watch=new MutationObserver(opened);
watch.observe(opening,{attributes:true,attributeFilter:["hidden"]});opened();

// ---------------------------------------------------------------- new messages rise into place, redrawn ones stay still
hooks.message.push((el,m)=>{if(Date.now()-m.time<500&&(m.role==="user"||!m.content&&!m.image))el.classList.add("enter");});

// ---------------------------------------------------------------- drag the line between chat and preview
const preview=$("preview"),grip=document.createElement("div");
grip.className="preview-grip";grip.tabIndex=0;grip.setAttribute("role","separator");grip.setAttribute("aria-orientation","vertical");grip.setAttribute("aria-label","Width of the preview");
preview.prepend(grip);
const widen=px=>{const all=preview.parentElement.clientWidth,share=Math.min(75,Math.max(30,px/all*100));preview.style.setProperty("--split",share.toFixed(1)+"%");grip.setAttribute("aria-valuenow",Math.round(share));};
grip.onpointerdown=e=>{grip.setPointerCapture(e.pointerId);preview.classList.add("sizing");};
grip.onpointermove=e=>{if(grip.hasPointerCapture(e.pointerId))widen(preview.getBoundingClientRect().right-e.clientX);};
grip.onlostpointercapture=()=>preview.classList.remove("sizing");
grip.onkeydown=e=>{const by={ArrowLeft:40,ArrowRight:-40}[e.key];if(by){e.preventDefault();widen(preview.offsetWidth+by);}};
