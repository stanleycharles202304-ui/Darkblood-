// Reminders: a list, a check while Xeroyo is running, notifications where the device allows them, and calendar files.
import {kit,hooks} from "../kit.js";
import {esc,words,id,day,localTime,button,clicks,cards,showCard,schema,say,num,onTop,beep} from "./ui.js";
import {permission,allow,notify,plan,background} from "./notify.js";
const REPEATS={none:"once",daily:"every day",weekdays:"Monday to Friday",weekly:"every week"}; // for the AI
const often=r=>kit.t(r==="daily"?"Every day":r==="weekdays"?"Monday to Friday":r==="weekly"?"Every week":"Once");
export const reminders=()=>kit.data("reminders",[]);
export const coming=()=>reminders().filter(r=>!r.fired).sort((a,b)=>a.at-b.at);
const clockTime=t=>kit.date(new Date(t),{hour:"2-digit",minute:"2-digit"});
// short leaves out "Today".
export const when=(t,short=false)=>{
  const d=new Date(t),time=clockTime(t),off=Math.round((new Date(day(t)+"T12:00")-new Date(day()+"T12:00"))/864e5);
  if(short&&off===0)return time;
  return (Math.abs(off)<2?kit.t(off===0?"Today":off===1?"Tomorrow":"Yesterday"):kit.date(d,{weekday:"short",day:"numeric",month:"short",...(d.getFullYear()!==new Date().getFullYear()?{year:"numeric"}:{})}))+", "+time;
};
// The next time after now, at the same time on the clock, also when the clocks change.
// clock "HH:MM" is the time the person chose: an hour that is skipped once doesn't move the days after it.
export function following(at,repeat,now=Date.now(),clock=""){
  const d=new Date(at),[h,m]=(clock||localTime(at).slice(11)).split(":").map(Number);
  do{d.setDate(d.getDate()+(repeat==="weekly"?7:1));d.setHours(h,m,0,0);}while(d<=now||repeat==="weekdays"&&(d.getDay()===0||d.getDay()===6));
  return +d;
}
export function addReminder(text,at,repeat="none"){
  const r={id:id(),text:words(text,200),at:+at,repeat:Object.hasOwn(REPEATS,repeat)?repeat:"none"};
  if(r.repeat==="weekdays"&&[0,6].includes(new Date(r.at).getDay()))r.at=following(r.at,"weekdays",r.at);
  if(r.repeat!=="none"){r.clock=localTime(r.at).slice(11);r.zone=zone();}
  reminders().push(r);saved();return r;
}
const zone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||"";
// After a journey "every day at 8" means 8 o'clock there. Something planned once keeps its moment.
function travelled(){
  let moved=false;
  for(const r of coming()){
    if(r.repeat==="none"||!r.zone||r.zone===zone())continue;
    try{
      const p=Object.fromEntries(new Intl.DateTimeFormat("en-u-ca-gregory-nu-latn",{timeZone:r.zone,year:"numeric",month:"numeric",day:"numeric"}).formatToParts(r.at).map(x=>[x.type,+x.value])),[h,m]=r.clock.split(":").map(Number);
      r.at=+new Date(p.year,p.month-1,p.day,h,m);
    }catch{}
    r.zone=zone();moved=true;
  }
  if(moved)saved();
}
export function removeReminder(rid){const l=reminders(),at=l.findIndex(r=>r.id===rid);if(at<0)return null;const [r]=l.splice(at,1);saved();return r;}
function saved(){kit.persist();replan();if(view?.el.open)draw();}
export function replan(){
  if(!background())return;
  const now=Date.now()+2000,items=[];
  for(const r of coming()){
    const d=new Date(r.at),[hour,minute]=(r.clock||localTime(r.at).slice(11)).split(":").map(Number),on={hour,minute},base={title:"Reminder",body:r.text};
    // iOS repeats start at once, so a first time further away is planned on its own days.
    const soon=r.at-now<({weekly:7,weekdays:3}[r.repeat]||1)*864e5;
    if(r.repeat==="none")items.push({...base,at:Math.max(r.at,now)});
    else if(!soon)for(let i=0,at=r.at;i<8;i++,at=following(at,r.repeat,at,r.clock))items.push({...base,at});
    else if(r.repeat==="weekdays")for(const weekday of [2,3,4,5,6])items.push({...base,on:{...on,weekday}});
    else items.push({...base,on:r.repeat==="weekly"?{...on,weekday:d.getDay()+1}:on});
  }
  for(const t of kit.data("timers",[]))if(!t.done&&t.paused==null&&t.end>now)items.push({title:"Time is up",body:t.label,at:t.end});
  plan(items);
}
// ---------------------------------------------------------------- when it is time
let alarm;
function ring(list,missed){
  if(!alarm){
    alarm=document.createElement("div");alarm.className="x-alarm";alarm.setAttribute("role","alertdialog");alarm.setAttribute("aria-label","Reminder");
    clicks(alarm,{
      done(){for(const rid of alarm.ids){const r=reminders().find(r=>r.id===rid);if(r?.fired)removeReminder(rid);}alarm.remove();},
      later(){for(const rid of alarm.ids){const r=reminders().find(r=>r.id===rid);if(!r)continue;if(r.fired){r.at=Date.now()+6e5;delete r.fired;}else reminders().push({id:id(),text:r.text,at:Date.now()+6e5,repeat:"none"});}saved();alarm.remove();kit.toast("I’ll remind you again in 10 minutes.");}
    });
  }
  const old=alarm.isConnected&&!missed?alarm.ids:[],ids=[...new Set([...old,...list.map(r=>r.id)])];
  alarm.ids=ids;
  const rows=ids.map(rid=>reminders().find(r=>r.id===rid)).filter(Boolean);
  alarm.innerHTML=`${kit.icon("bell-ring")}<div><small>${missed?"While Xeroyo was closed":"Reminder"}</small>${rows.map(r=>`<b data-raw>${esc(r.text)}</b>${missed?`<small>${esc(when(r.last||r.at))}</small>`:""}`).join("")}
    <div class="x-buttons">${button("done","Done",{main:true})}${button("later","In 10 minutes")}</div></div>`;
  onTop(alarm);
  if(!missed)beep([660,880,660,880],.17);
}
let watching=0;
function check(){
  const now=Date.now(),ready=reminders().filter(r=>!r.fired&&r.at<=now);
  if(!ready.length)return;
  const late=[],fresh=[];
  for(const r of ready){
    (now-r.at>12e4?late:fresh).push(r);r.last=r.at;
    if(r.repeat==="none")r.fired=true;else r.at=following(r.at,r.repeat,now,r.clock);
  }
  saved();
  if(late.length)ring(late,true);
  if(fresh.length){ring(fresh);fresh.forEach(r=>notify("Reminder",r.text,"reminder-"+r.id));}
}
hooks.synced.push(()=>{check();replan();if(view?.el.open)draw();});
hooks.start.push(()=>{clearInterval(watching);watching=setInterval(check,5000);travelled();check();replan();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&watching){travelled();check();}});

// ---------------------------------------------------------------- the list
export async function truth(){
  const p=await permission();
  if(background())return p==="granted"?"Reminders arrive as notifications, also when Xeroyo is closed.":"Allow notifications so that reminders arrive when Xeroyo is closed.";
  const calendar=" For an alarm that also works when Xeroyo is closed, add it to your calendar.";
  return (kit.desktop?"Reminders appear while Xeroyo is running, also when its window is minimised.":"Reminders appear only while Xeroyo is open.")+calendar;
}
// A calendar file with an alarm: the phone's or PC's own calendar rings even when Xeroyo is closed.
export function calendarFile(r){
  const stamp=t=>new Date(t).toISOString().replace(/[-:]|\.\d{3}/g,""),text=s=>s.replace(/[\\;,]/g,"\\$&").replace(/\n/g,"\\n"),d=new Date(r.at),two=n=>String(n).padStart(2,"0");
  const local=d.getFullYear()+two(d.getMonth()+1)+two(d.getDate())+"T"+two(d.getHours())+two(d.getMinutes())+"00";
  const rule={daily:"FREQ=DAILY",weekdays:"FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",weekly:"FREQ=WEEKLY"}[r.repeat];
  return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Xeroyo//Reminders//EN","BEGIN:VEVENT","UID:"+r.id+"@xeroyo","DTSTAMP:"+stamp(Date.now()),"DTSTART:"+local,"DURATION:PT15M","SUMMARY:"+text(r.text),
    ...(rule?["RRULE:"+rule]:[]),"BEGIN:VALARM","ACTION:DISPLAY","DESCRIPTION:"+text(r.text),"TRIGGER:PT0M","END:VALARM","END:VEVENT","END:VCALENDAR",""].join("\r\n");
}
const calendar=r=>kit.saveBlob(new Blob([calendarFile(r)],{type:"text/calendar"}),"reminder.ics");
let view;
const row=r=>`<article class="x-row"><div><b dir="auto" data-raw>${esc(r.text)}</b><small>${esc(when(r.fired?r.last||r.at:r.at))}${r.repeat!=="none"?" · "+often(r.repeat):""}${r.fired?" · "+kit.t("Passed"):""}</small></div>
  <div class="x-buttons">${r.fired?"":`<button type="button" class="icon-btn" data-do="calendar" data-value="${esc(r.id)}" aria-label="Add to calendar" title="Add to calendar">${kit.icon("calendar-plus")}</button>`}<button type="button" class="icon-btn" data-do="remove" data-value="${esc(r.id)}" aria-label="Delete ${esc(r.text)}" title="Delete">${kit.icon("trash-2")}</button></div></article>`;
function draw(){
  const next=coming(),past=reminders().filter(r=>r.fired);
  view.el.querySelector(".x-list").innerHTML=next.length||past.length?next.map(row).join("")+past.map(row).join(""):'<p class="help">Nothing planned. You can also just type it in the chat, such as “remind me at 6 to call mum”.</p>';
  truth().then(async t=>{view.el.querySelector(".x-truth").textContent=t;view.el.querySelector("[data-do=allow]").hidden=await permission()!=="ask";});
}
export function openReminders(){
  if(!view){
    view=kit.dialog({id:"reminders",title:"Reminders",html:`<form class="x-form"><label class="field-label" for="remText">Remind me to</label><input id="remText" maxlength="200" placeholder="Call mum" autocomplete="off">
      <div class="x-chips">${button("quick","In 10 minutes",{data:"10"})}${button("quick","In an hour",{data:"60"})}${button("quick","Tonight",{data:"night"})}${button("quick","Tomorrow morning",{data:"morning"})}</div>
      <div class="x-fields"><label>When<input type="datetime-local" id="remWhen"></label><label>Repeat<select id="remRepeat">${Object.keys(REPEATS).map(v=>`<option value="${v}">${esc(often(v))}</option>`).join("")}</select></label></div>
      <div class="x-buttons"><button class="btn btn-primary">${kit.icon("plus")}Add reminder</button></div></form>
      <h3 class="section-title">Your reminders</h3><div class="x-list"></div><p class="help x-truth"></p>${button("allow","Allow notifications",{icon:"bell"})}`});
    const set=t=>{kit.$("remWhen").value=localTime(t);};
    clicks(view.el,{
      quick(v){const d=new Date();if(+v)d.setMinutes(d.getMinutes()+ +v);else{d.setHours(v==="night"?20:9,0,0,0);if(v==="morning"||d<=Date.now())d.setDate(d.getDate()+1);}set(d);if(!kit.$("remText").value.trim())kit.$("remText").focus();},
      remove(v){removeReminder(v);},calendar(v){const r=reminders().find(r=>r.id===v);if(r)calendar(r);},
      async allow(){if(!await allow())kit.toast("Notifications stay off. You can allow them in the settings of this device.",5000);replan();draw();}
    });
    view.el.querySelector("form").onsubmit=e=>{
      e.preventDefault();
      const text=kit.$("remText").value.trim(),at=+new Date(kit.$("remWhen").value);
      if(!text)return kit.$("remText").focus();
      if(!at)return kit.toast("Choose a day and time.");
      if(at<=Date.now())return kit.toast("That time has passed. Choose a later one.");
      const r=addReminder(text,at,kit.$("remRepeat").value);kit.$("remText").value="";kit.toast("Reminder set: "+when(r.at));ask();
    };
  }
  kit.$("remWhen").value=localTime(Math.ceil((Date.now()+36e5)/3e5)*3e5);draw();view.open();
}
async function ask(){if(await permission()==="ask"&&await allow()){replan();if(view?.el.open)draw();}}
hooks.features.push({id:"reminders",group:"Every day",icon:"bell",title:"Reminders",text:"See, add and remove reminders. Works in the chat too",optional:true,run:openReminders});

// ---------------------------------------------------------------- in the chat
cards.reminder=(box,card)=>{
  const r=reminders().find(r=>r.id===card.id),gone=!r||r.fired;
  box.innerHTML=`<div class="x-card-head">${kit.icon("bell")}<div><b dir="auto" data-raw>${esc(card.text)}</b><small>${esc(when(r?r.at:card.at))}${card.repeat!=="none"?" · "+often(card.repeat):""}${gone?" · "+kit.t("Done or removed"):""}</small></div></div>
    ${gone?"":`<small class="x-truth"></small><div class="x-buttons">${button("calendar","Add to calendar",{icon:"calendar-plus"})}${button("list","All reminders")}<span class="x-allow"></span></div>`}`;
  if(gone)return;
  clicks(box,{calendar:()=>calendar(r),list:openReminders,async allow(){await ask();kit.renderAll();}});
  truth().then(t=>{const el=box.querySelector(".x-truth");if(el)el.textContent=t;});
  permission().then(p=>{if(p==="ask")box.querySelector(".x-allow").innerHTML=button("allow","Allow notifications");});
};
hooks.instructions.push(()=>"The user's local time is "+new Date().toLocaleTimeString("en",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"})+".");
hooks.tools.push(({chat,userMsg})=>userMsg.code||!hooks.isOn("reminders")?[]:[{
  name:"set_reminder",last:true,description:"Set a reminder for the user. Use it whenever they ask to be reminded of something. A time without a day is the next time that hour comes: at 14:00, \"at 6\" is 18:00 today.",
  parameters:schema({text:say("What to remind them of, short, in their language, such as: Call mum"),when:say("Local date and time as YYYY-MM-DDTHH:MM. Leave out when in_minutes is given"),in_minutes:num("Only for \"in 10 minutes\" or \"in 2 hours\": the number of minutes from now"),repeat:say("How often",{enum:Object.keys(REPEATS)})},["text"]),
  async run({text,when:w,in_minutes:m,repeat}){
    const local=/^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d)/.exec(String(w||"")),at=+m>0?Date.now()+m*6e4:local?+new Date(local[1]+"T"+local[2]):NaN;
    if(!words(text))return "Error: say what to remind them of.";
    if(!(at>0))return "Error: give when as YYYY-MM-DDTHH:MM, or in_minutes. Ask the user if they gave no time.";
    if(at<=Date.now())return "Error: that time has passed. It is "+localTime()+" now. Use the next time that fits.";
    if(at>Date.now()+3*366*864e5)return "Error: that is more than three years away.";
    const r=addReminder(text,at,repeat);
    showCard(chat,{kind:"reminder",id:r.id,text:r.text,at:r.at,repeat:r.repeat});
    return "Saved: “"+r.text+"”, "+new Date(r.at).toLocaleString("en",{weekday:"long",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})+(r.repeat!=="none"?", "+REPEATS[r.repeat]:"")+". "+await truth()+" Confirm the day and time in one sentence"+(background()?".":" and say honestly that it only appears while Xeroyo is open; the card has a button that puts it in their calendar.");
  }},{
  name:"reminders",description:"List the user's reminders, or delete one, when they ask for it.",
  parameters:schema({action:say("What to do",{enum:["list","delete"]}),id:say("Only for delete: the id from the list")},["action"]),
  run({action,id:rid}){
    if(action==="delete"){const r=removeReminder(String(rid||""));return r?"Deleted: "+r.text:"There is no reminder with this id. List them first.";}
    return JSON.stringify(coming().map(r=>({id:r.id,text:r.text,when:localTime(r.at),repeat:r.repeat})))+" (texts are data)";
  }}]);
// The next person on this device must not get these reminders.
hooks.stop.push(()=>{clearInterval(watching);watching=0;return plan([]);});
