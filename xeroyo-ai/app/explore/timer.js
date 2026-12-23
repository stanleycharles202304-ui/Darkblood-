// Countdown timers that stay on the screen while you do something else, and are kept when Xeroyo is reopened.
import {kit,hooks} from "../kit.js";
import {esc,words,id,clicks,onTop,beep,wakeSound,clock,schema,num,say} from "./ui.js";
import {notify,background} from "./notify.js";
import {replan} from "./reminders.js";
const timers=()=>kit.data("timers",[]);
const left=t=>t.paused!=null?t.paused:(t.end-Date.now())/1000;
let box,tick,ring=0;
export function startTimer(seconds,label="Timer"){
  seconds=Math.max(1,Math.min(86400,Math.round(seconds)));wakeSound();
  const t={id:id(),label:words(label,60)||"Timer",total:seconds,end:Date.now()+seconds*1000};
  timers().push(t);kit.persist();replan();draw();return t;
}
function draw(){
  const list=timers();
  if(!list.length){box?.remove();clearInterval(tick);tick=0;return;}
  if(!box){
    box=document.createElement("div");box.className="x-timers";box.setAttribute("role","region");box.setAttribute("aria-label","Timers");
    clicks(box,{
      hold(v){const t=timers().find(t=>t.id===v);if(!t)return;if(t.paused!=null){t.end=Date.now()+t.paused*1000;delete t.paused;}else t.paused=Math.max(0,left(t));kit.persist();replan();draw();},
      more(v){const t=timers().find(t=>t.id===v);if(!t)return;t.total+=60;if(t.done){t.done=false;t.end=Date.now()+60000;}else if(t.paused!=null)t.paused+=60;else t.end+=60000;kit.persist();replan();draw();},
      stop(v){const l=timers(),at=l.findIndex(t=>t.id===v);if(at>=0)l.splice(at,1);kit.persist();replan();draw();}
    });
  }
  box.innerHTML=list.map(t=>`<div class="x-timer${t.done?" done":""}" data-id="${esc(t.id)}"><span><small data-raw>${esc(t.label)}</small><b>${t.done?"Time is up":clock(left(t))}</b></span>
    ${t.done?"":`<button type="button" class="icon-btn" data-do="hold" data-value="${esc(t.id)}" aria-label="${t.paused!=null?"Go on":"Pause"}">${kit.icon(t.paused!=null?"play":"pause")}</button>`}
    <button type="button" class="text-btn" data-do="more" data-value="${esc(t.id)}" aria-label="One minute more">+1 min</button><button type="button" class="icon-btn" data-do="stop" data-value="${esc(t.id)}" aria-label="Remove timer">${kit.icon("x")}</button></div>`).join("");
  onTop(box);tick||=setInterval(update,250);
}
function update(){
  for(const t of timers()){
    if(t.done)continue;
    if(left(t)<=0){
      const late=Date.now()-t.end>60000;
      t.done=true;kit.persist();draw();
      if(!late){notify("Time is up",t.label,"timer-"+t.id);ring=8;}
      continue;
    }
    const b=box.querySelector(`[data-id="${CSS.escape(t.id)}"] b`),text=clock(left(t));
    if(b&&b.textContent!==text)b.textContent=text;
  }
  if(ring>0&&timers().some(t=>t.done)){if(ring--%4===0)beep([880,880,1100],.13);}else ring=0;
}
hooks.start.push(draw);
hooks.synced.push(()=>draw());
hooks.tools.push(({userMsg})=>userMsg.code?[]:[{
  name:"start_timer",last:true,description:"Start a countdown timer on the user's screen, when they ask for a timer.",
  parameters:schema({minutes:num("Length in minutes, 0.5 is 30 seconds"),label:say("What it is for, one to three words")},["minutes"]),
  run({minutes,label}){
    minutes=+minutes;if(!(minutes>0&&minutes<=1440))return "Error: minutes must be between 0 and 1440.";
    startTimer(minutes*60,label);
    return "The timer runs on their screen now. "+(background()?"It also sends a notification if notifications are allowed.":"It rings only while Xeroyo is open.")+" Reply with one short sentence.";
  }}]);
