// Usage: what was really done with Xeroyo on this account, counted here and sent nowhere.
import {kit,hooks} from "../kit.js";
import {esc,day} from "./ui.js";
const EMPTY={messages:0,answers:0,pictures:0,searches:0,call:0,tested:0,found:0,fixed:0};
// Saved data can come from a backup, so only numbers are taken from it.
const store=()=>{
  const s=kit.data("usage",{since:Date.now(),days:{}});
  for(const row of Object.values(s.days))for(const k in row)if(!Number.isFinite(row[k]))row[k]=0;
  return s;
};
function add(changes){
  const s=store(),row=s.days[day()]||={};
  for(const [k,n] of Object.entries(changes))if(n)row[k]=(row[k]||0)+n;
  const old=Object.keys(s.days).sort();while(old.length>800)delete s.days[old.shift()];
}
hooks.sending.push(()=>{add({messages:1});});
hooks.answered.push(reply=>{
  const steps=reply.steps||[],count=re=>steps.filter(t=>re.test(t)).length;
  add({answers:1,pictures:reply.image?1:0,searches:count(/^(?:Searched the web|Found nothing) for/),tested:count(/^Tested the code|^Found an error/)?1:0,found:count(/^Found an error/),fixed:count(/^Fixed it/)});
  kit.persist();
});
// The length of a call is what its own clock showed.
const time=kit.$("callTime"),call=kit.$("callView");let shown=0;
if(time&&call){
  new MutationObserver(()=>{const p=time.textContent.split(":").map(Number);if(p.length>1&&p.every(n=>n>=0))shown=p.reduce((n,x)=>n*60+x,0);}).observe(time,{childList:true,characterData:true,subtree:true});
  call.addEventListener("close",()=>{if(shown){add({call:shown});shown=0;kit.persist();}});
}
const spoken=s=>s<60?s+" s":Math.round(s/60)+" min";
let view,span=14;
function draw(){
  const s=store(),days=[];
  for(let i=span-1;i>=0;i--){const d=new Date();d.setHours(12);d.setDate(d.getDate()-i);days.push({date:d,...EMPTY,...s.days[day(d)]});}
  const sum={...EMPTY};for(const r of Object.values(s.days))for(const k in sum)sum[k]+=r[k]||0;
  const top=Math.max(1,...days.map(d=>d.answers)),step=top<=4?1:top<=10?2:Math.ceil(top/4/5)*5,max=Math.ceil(top/step)*step,label=d=>d.toLocaleDateString([],{day:"numeric",month:"short"});
  const tile=(n,t)=>`<div class="x-stat"><strong>${esc(String(n))}</strong><span>${t}</span></div>`;
  const lines=[];for(let v=0;v<=max;v+=step)lines.push(`<i style="bottom:${v/max*100}%"><span>${v}</span></i>`);
  view.body.innerHTML=`<div class="x-stats">${tile(sum.messages.toLocaleString(),"Messages sent")}${tile(sum.answers.toLocaleString(),"Answers")}${tile(sum.pictures.toLocaleString(),"Pictures made")}${tile(sum.searches.toLocaleString(),"Web searches")}${tile(spoken(sum.call),"In voice calls")}</div>
    <div class="x-head"><h3>Answers per day</h3><div class="x-chips">${[14,30].map(n=>`<button type="button" class="chip" data-span="${n}" aria-pressed="${n===span}">${n} days</button>`).join("")}</div></div>
    <div class="x-chart" role="img" aria-label="Answers per day in the last ${span} days, ${days.reduce((n,d)=>n+d.answers,0)} in total"><div class="x-grid">${lines.join("")}</div><div class="x-bars">${days.map((d,i)=>`<button type="button" tabindex="-1" data-i="${i}"><i style="height:${d.answers/max*100}%"></i></button>`).join("")}</div><div class="x-tipbox" hidden></div></div>
    <div class="x-axis"><span>${esc(label(days[0].date))}</span><span>Today</span></div>
    <h3 class="section-title">Code</h3><div class="x-stats">${tile(sum.tested,"Programs tested")}${tile(sum.found,"Errors found")}${tile(sum.fixed,"Errors fixed by itself")}</div>
    <details class="x-table"><summary>Show as a table</summary><table><thead><tr><th>Day</th><th>Messages</th><th>Answers</th><th>Pictures</th><th>Searches</th><th>Calls</th></tr></thead><tbody>${[...days].reverse().filter(d=>d.messages||d.answers||d.call).map(d=>`<tr><td>${esc(label(d.date))}</td><td>${d.messages}</td><td>${d.answers}</td><td>${d.pictures}</td><td>${d.searches}</td><td>${spoken(d.call)}</td></tr>`).join("")||'<tr><td colspan="6">Nothing yet.</td></tr>'}</tbody></table></details>
    <p class="help">Counted since ${esc(new Date(s.since).toLocaleDateString([],{day:"numeric",month:"long",year:"numeric"}))}, only in your own account. Nothing is sent anywhere. Chats from before that day are not included.</p>`;
  const tip=view.body.querySelector(".x-tipbox"),bars=view.body.querySelector(".x-bars");
  const show=e=>{const b=e.target.closest("[data-i]");if(!b)return;const d=days[+b.dataset.i];tip.hidden=false;tip.textContent=label(d.date)+": "+d.answers+(d.answers===1?" answer":" answers");const x=b.offsetLeft+b.offsetWidth/2,w=bars.offsetWidth;tip.style.transform=`translateX(${Math.max(0,Math.min(w-tip.offsetWidth,x-tip.offsetWidth/2))}px)`;};
  bars.onpointerover=bars.onclick=show;bars.onpointerleave=()=>{tip.hidden=true;};
  view.body.onclick=e=>{const b=e.target.closest("[data-span]");if(b){span=+b.dataset.span;draw();}};
}
hooks.start.push(store);
hooks.features.push({id:"usage",group:"Yours",icon:"chart-column",title:"Usage",text:"Your messages, pictures, searches, calls and tested code",run(){view||=kit.dialog({id:"usage",title:"Usage",wide:true});draw();view.open();}});
