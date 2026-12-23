// Reads answers aloud with the voices of the device, with a stop button that is always in sight.
import {kit,hooks} from "./kit.js";
let now=null,bar=null;
const can="speechSynthesis" in globalThis;
export const readingText=()=>now?.text;
function paint(){
  document.querySelectorAll('[data-act="speak"].on').forEach(b=>{b.classList.remove("on");b.innerHTML=kit.icon("volume-2");b.title="Read aloud";b.setAttribute("aria-label","Read aloud");});
  const b=now?.button?.isConnected?now.button:null;
  if(b){b.classList.add("on");b.innerHTML=kit.icon("circle-stop");b.title="Stop reading";b.setAttribute("aria-label","Stop reading");}
  if(!bar){
    if(!now)return;
    bar=document.createElement("button");bar.type="button";bar.className="reading";bar.id="stopReading";
    bar.innerHTML='<span class="bars" aria-hidden="true"><i></i><i></i><i></i></span>Stop reading';bar.onclick=stopReading;
    document.getElementById("composeWrap").prepend(bar);
  }
  bar.hidden=!now;
}
export function stopReading(){
  if(!now)return;
  now=null;speechSynthesis.cancel();paint();
}
// Some voices stop after about 15 seconds, so long texts go sentence by sentence.
export function sentences(text){
  const out=[];
  for(const line of text.split(/\n+/)){
    for(const s of line.match(/[^.!?。！？…]+[.!?。！？…]*["”’)\]]*\s*|[.!?…]+/g)||[]){
      if(out.length&&out.at(-1).length+s.length<150&&!out.at(-1).endsWith("\n"))out[out.length-1]+=s;
      else for(let rest=s;rest;){
        let at=rest.length>220?rest.lastIndexOf(" ",220):-1;if(at<60)at=Math.min(rest.length,220);
        out.push(rest.slice(0,at));rest=rest.slice(at);
      }
    }
    if(out.length)out[out.length-1]=out.at(-1).trimEnd()+"\n";
  }
  return out.map(s=>s.trim()).filter(s=>/[\p{L}\p{N}]/u.test(s));
}
export function readAloud(text,button=null){
  if(!can){kit.toast("Read aloud isn’t supported here.");return false;}
  stopReading();speechSynthesis.cancel();
  const parts=sentences(kit.plainText(text)),mine={text,button};
  if(!parts.length)return false;
  now=mine;paint();
  const voice=kit.pickVoice?.(text)||!kit.tuneVoice&&speechSynthesis.getVoices().find(v=>v.voiceURI===kit.settings.voice)||null;
  const next=()=>{
    if(now!==mine)return;
    const part=parts.shift();
    if(!part){now=null;paint();return;}
    const u=new SpeechSynthesisUtterance(part);
    u.lang=voice?.lang||navigator.language||"en-US";if(voice)u.voice=voice;
    kit.tuneVoice?.(u,text);
    mine.u=u; // Without a reference, Chrome may drop it and never report the end.
    u.onend=next;
    u.onerror=e=>{
      if(now!==mine)return;
      if(e.error==="not-allowed")kit.toast("Tap Read aloud under the answer: this device only speaks after a tap.",5000);
      now=null;paint();
    };
    speechSynthesis.speak(u);
  };
  next();return true;
}
Object.assign(kit,{readAloud,stopReading});
// The message was drawn again while it is being read: its button must still say stop.
hooks.message.push((el,m)=>{
  if(!now||m.role!=="assistant"||now.text!==m.content)return;
  now.button=el.querySelector('[data-act="speak"]');queueMicrotask(paint);
});

if(can){
  kit.setting({section:"Pictures and voice",key:"readReplies",value:false,label:"Read replies aloud",help:"Speaks every answer as soon as it is ready.",changed:on=>on||stopReading()});
  // iPhone only lets an app speak after a tap, so the first tap opens the way without a sound.
  let ready=false;
  addEventListener("click",()=>{
    if(ready||!kit.settings.readReplies||speechSynthesis.speaking)return;
    ready=true;const u=new SpeechSynthesisUtterance(" ");u.volume=0;speechSynthesis.speak(u);
  },true);
  hooks.answered.push((reply,{userMsg})=>{
    if(!kit.settings.readReplies||userMsg.spoken||!reply.content||kit.listening?.()||document.getElementById("callView")?.open)return;
    readAloud(reply.content,[...document.querySelectorAll('.assistant [data-act="speak"]')].at(-1));
  });
  hooks.sending.push(async()=>stopReading());
  hooks.stop.push(stopReading);
  addEventListener("pagehide",stopReading);
}
