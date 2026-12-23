// The live "what I'm doing" block above an answer: each step as it happens, a running clock, and
// "Worked for 12s" once it is done.
export const spent=ms=>{
  const s=Math.max(1,Math.round(ms/1000));
  return s<60?s+"s":s<3600?Math.floor(s/60)+"m "+s%60+"s":Math.floor(s/3600)+"h "+Math.floor(s%3600/60)+"m";
};
function block(){
  const el=document.createElement("details");
  el.className="work";
  el.innerHTML='<summary><span class="work-dot"></span><span class="work-now"></span><span class="work-time"></span></summary><ol class="work-steps"></ol>';
  return el;
}
export function finishedWork(m){
  if(!m.took||m.calculated)return null;
  const el=block(),steps=Array.isArray(m.steps)?m.steps:[];
  el.classList.add("finished");
  el.querySelector(".work-now").textContent=(m.stopped?"Stopped after ":"Worked for ")+spent(m.took);
  for(const step of steps){const li=document.createElement("li");li.className="done";li.textContent=String(step);el.lastElementChild.append(li);}
  if(!steps.length)el.classList.add("plain");
  return el;
}
export function startWork(before){
  const el=block(),began=Date.now(),steps=[],list=el.lastElementChild,now=el.querySelector(".work-now"),time=el.querySelector(".work-time");
  el.open=true;before.before(el);
  const tick=()=>{time.textContent=spent(Date.now()-began);};
  const clock=setInterval(tick,1000);tick();
  let doing="Thinking";now.textContent=doing+"…";
  const running=()=>{const last=steps.findLast(s=>!s.done);now.textContent=(last?last.text:doing)+"…";};
  return {
    // Names what is happening now without adding a step to the list.
    say(text){if(text!==doing){doing=text;running();}},
    // Adds a step. Call the returned function when it is finished, with its final wording.
    step(text){
      const row={text,done:false},li=document.createElement("li");
      li.className="now";li.textContent=text;list.append(li);steps.push(row);running();
      const done=(final=row.text)=>{row.text=final;row.done=true;li.className="done";li.textContent=final;running();};
      done.update=words=>{row.text=words;li.textContent=words;running();};
      return done;
    },
    stop(m,stopped){
      clearInterval(clock);
      m.took=Date.now()-began;m.steps=steps.map(s=>s.text).slice(0,40);
      if(stopped)m.stopped=true;
      const finished=finishedWork(m);
      if(finished)el.replaceWith(finished);else el.remove();
    }
  };
}
