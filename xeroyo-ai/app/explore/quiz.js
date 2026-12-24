// The quiz player used by Study and Trivia, and the check that AI questions are usable.
import {kit} from "../kit.js";
import {esc,md,shuffle,words,beep} from "./ui.js";
// {q,a,wrong:[…],why} from the AI, or null when a question is broken.
export function question(raw){
  const q=words(raw?.q??raw?.question,500),a=words(raw?.a??raw?.answer,300),why=words(raw?.why??raw?.explanation,500);
  const wrong=[...new Set((Array.isArray(raw?.wrong)?raw.wrong:[]).map(w=>words(w,300)).filter(w=>w&&w.toLowerCase()!==a.toLowerCase()))].slice(0,3);
  return q&&a&&wrong.length>=1?{q,a,wrong,why}:null;
}
export const FORMAT=`{"title":"short title","cards":[{"q":"question","a":"the one correct answer, as short as possible","wrong":["three","plausible","wrong answers"],"why":"one sentence that explains the answer"}]}. Every question has exactly one correct answer that you are certain of. Wrong answers are clearly wrong, of the same kind and similar length. No "all of the above". Don't give the answer away in the question. Formulas go between $ signs.`;
// Plays a round inside host. again: wrong ones come back until they are right. state can be saved and given back.
export function play(host,state,{again=false,onAnswer=()=>{},onSave=()=>{},onDone}){
  // state: {items:[{…question,order}],queue:[index],right,first:{index:bool}}
  let open=false,gone=false;
  const total=state.items.length;
  const next=()=>{
    if(!state.queue.length)return finish();
    open=true;const i=state.queue[0],item=state.items[i],answered=Object.keys(state.first).length,repeat=i in state.first;
    item.order||=shuffle([item.a,...item.wrong]);
    host.innerHTML=`<div class="x-progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${answered}"><i style="transform:scaleX(${(total-new Set(state.queue).size)/total})"></i></div>
      <p class="x-step">${repeat?"Once more":"Question "+(answered+1)+" of "+total}<span>${state.right} right</span></p>
      <div class="x-question md">${md(item.q)}</div><div class="x-options">${item.order.map((o,n)=>`<button type="button" class="x-option" data-n="${n}"><b>${"ABCD"[n]}</b><span class="md">${md(o)}</span></button>`).join("")}</div>
      <div class="x-after" aria-live="polite"></div>`;
    host.querySelector(".x-options").onclick=e=>{const b=e.target.closest(".x-option");if(b)pick(+b.dataset.n);};
  };
  const pick=n=>{
    if(!open)return;
    open=false;
    const i=state.queue.shift(),item=state.items[i],good=item.order[n]===item.a,buttons=[...host.querySelectorAll(".x-option")];
    buttons.forEach((b,at)=>{b.disabled=true;if(item.order[at]===item.a)b.classList.add("good");else if(at===n)b.classList.add("bad");});
    if(!(i in state.first)){state.first[i]=good;if(good)state.right++;onAnswer(item,good);}
    if(!good&&again)state.queue.push(i);
    beep(good?[660,880]:[300,240],.11,.1);onSave();
    host.querySelector(".x-after").innerHTML=`<p class="${good?"x-good":"x-bad"}">${kit.icon(good?"check":"x")}${good?"Correct":"The answer is "+esc(item.a.replace(/\$/g,""))}</p>${item.why?`<div class="md x-why">${md(item.why)}</div>`:""}
      <button type="button" class="btn btn-primary">${state.queue.length?"Next":"See result"}</button>`;
    const b=host.querySelector(".x-after button");b.onclick=next;b.focus({preventScroll:true});b.scrollIntoView({block:"nearest"});
  };
  const keys=e=>{
    if(gone||!host.isConnected||!host.querySelector(".x-options")){removeEventListener("keydown",keys);return;}
    const n=/^[1-4]$/.test(e.key)?+e.key-1:/^[a-d]$/i.test(e.key)?"abcd".indexOf(e.key.toLowerCase()):-1;
    if(open&&n>=0&&n<state.items[state.queue[0]].order.length&&!e.target.matches("input,textarea"))pick(n);
  };
  const finish=()=>{gone=true;removeEventListener("keydown",keys);const missed=state.items.filter((_,i)=>state.first[i]===false);onDone({right:state.right,total,missed});};
  addEventListener("keydown",keys);next();
}
export const round=questions=>{const items=questions.map(({q,a,wrong,why,from})=>({q,a,wrong,why,from}));return {items,queue:items.map((_,i)=>i),right:0,first:{}};};
export function result(host,{right,total,missed},title,buttons){
  const share=right/total,line=share===1?"Perfect round!":share>=.8?"Great work.":share>=.5?"Good start. A second round will help.":"This one is new to you. Go through it once more.";
  host.innerHTML=`<div class="x-score"><strong>${right}<small> of ${total}</small></strong><p>${line}</p></div>
    ${missed.length?`<h3 class="section-title">Worth another look</h3><ul class="x-missed">${missed.map(m=>`<li><div class="md">${md(m.q)}</div><div class="md x-answer">${md(m.a)}</div></li>`).join("")}</ul>`:""}<div class="x-buttons">${buttons}</div>`;
}
