// Games corner: chess, trivia and a quick arcade game. Every game is kept, so it can be resumed later.
import {kit,hooks} from "../kit.js";
import {esc,words,button,clicks,working,askJSON,shuffle,beep} from "./ui.js";
import {game,code,from,to,promotion,name,best} from "./chess.js";
import {question,play,round,result,FORMAT} from "./quiz.js";
import {questions,CATEGORIES} from "./trivia-set.js";

// ---------------------------------------------------------------- chess
const FOOT='<path d="M13 41c0-3 2-4.500 4-5h14c2 .5 4 2 4 5z"/>';
const SHAPES=[,
  '<path d="M18.500 36c0-7 3.500-9 3.500-13h4c0 4 3.500 6 3.500 13z"/><path d="M18 23.500h12"/><circle cx="24" cy="16.500" r="6"/>',
  '<path d="M16 36c-1-8 8-10.500 8-16.500-2.500 3-6 3-8.500 5l-3.500-4 7-9.500.5-4.500 4.500 3c8.500 1 11 11 9.500 26.500z"/><circle cx="21" cy="14.500" r="1.200" class="eye"/>',
  '<path d="M24 11c6 4.500 8.500 10 8.500 14.500 0 5-3.500 7.500-3.500 10.500H19c0-3-3.500-5.500-3.500-10.500C15.500 21 18 15.500 24 11z"/><circle cx="24" cy="8.500" r="2.600"/><path d="M24 18v8m-4-4h8"/>',
  '<path d="M14 9h5v4h3V9h4v4h3V9h5v8l-4 3v12l3 4H15l3-4V20l-4-3z"/><path d="M18 20h12"/>',
  '<path d="M9.500 15l5 21h19l5-21-7.500 9-7-13-7 13z"/><circle cx="9.500" cy="13" r="2.400"/><circle cx="24" cy="8.800" r="2.600"/><circle cx="38.500" cy="13" r="2.400"/>',
  '<path d="M24 19c-2.500-6-14-5-13 4 .5 5 5 7 5.500 13h15c.5-6 5-8 5.500-13 1-9-10.500-10-13-4z"/><path d="M24 18V6m-4 4h8"/>'];
const piece=p=>`<svg viewBox="0 0 48 48" class="man ${p>0?"white":"black"}" aria-hidden="true">${SHAPES[Math.abs(p)]}${FOOT}</svg>`;
const NAMES=["","pawn","knight","bishop","rook","queen","king"],LEVELS={easy:"Easy",medium:"Medium",hard:"Hard"};
let thinker,asked=0;
// The next move, from a worker when the device has one.
function think(moves,level){
  const ms=1100,here=()=>new Promise(done=>setTimeout(()=>done(best(moves,level,500)),60));
  if(thinker===undefined)try{thinker=new Worker(new URL("chess-worker.js",import.meta.url),{type:"module"});}catch{thinker=null;}
  if(!thinker)return here();
  const mine=++asked;
  return new Promise(done=>{
    const end=async move=>{clearTimeout(timer);thinker?.removeEventListener("message",hear);thinker?.removeEventListener("error",broken);done(move??await here());};
    const hear=e=>{if(e.data.id===mine)end(e.data.move);},broken=()=>{thinker?.terminate();thinker=null;end();};
    const timer=setTimeout(broken,9000);
    thinker.addEventListener("message",hear);thinker.addEventListener("error",broken);thinker.postMessage({id:mine,moves,level,ms});
  });
}
let board,chosen=-1,turnOf=0;
const match=()=>kit.data("chess",{moves:[],side:1,level:"medium"});
function openChess(){
  if(!board){
    board=kit.dialog({id:"chess",title:"Chess",wide:true,html:`<div class="x-chess"><div class="x-board" role="group" aria-label="Chess board"></div>
      <div class="x-side"><p class="x-status" role="status"></p>
        <div class="x-fields"><label>Opponent<select id="chessLevel">${Object.entries(LEVELS).map(([v,t])=>`<option value="${v}">${t}</option>`).join("")}</select></label><label>You play<select id="chessSide"><option value="1">White</option><option value="-1">Black</option></select></label></div>
        <ol class="x-moves" data-raw aria-label="Moves"></ol>
        <div class="x-buttons">${button("undo","Take back",{icon:"undo-2"})}${button("fresh","New game",{icon:"rotate-ccw"})}</div>
        <p class="help">The opponent runs on this device, also without a connection. Your game is kept when you close this.</p></div></div>`});
    const el=board.el;
    el.querySelector(".x-board").onclick=e=>{const b=e.target.closest("[data-s]");if(b)tap(+b.dataset.s);};
    kit.$("chessLevel").onchange=e=>{match().level=e.target.value;kit.persist();};
    kit.$("chessSide").onchange=async e=>{
      const side=+e.target.value,m=match();
      if(m.moves.length>1&&!game(m.moves)?.over&&!await kit.ask("Start a new game?","Changing sides starts again from the first move.","New game")){e.target.value=m.side;return;}
      m.side=side;fresh();
    };
    clicks(el,{undo,async fresh(){const m=match();if(m.moves.length>1&&!game(m.moves)?.over&&!await kit.ask("Start a new game?","This game ends here.","New game"))return;fresh();}});
    // Arrow keys walk over the board.
    el.querySelector(".x-board").addEventListener("keydown",e=>{
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-8,ArrowDown:8}[e.key],all=[...e.currentTarget.children],at=all.indexOf(e.target);
      if(step&&at>=0&&all[at+step]){e.preventDefault();all[at+step].focus();}
    });
  }
  const m=match();if(!game(m.moves))m.moves=[];
  kit.$("chessLevel").value=m.level;kit.$("chessSide").value=m.side;chosen=-1;
  draw();board.open();reply();
}
function fresh(){const m=match();m.moves=[];chosen=-1;turnOf++;kit.persist();draw();reply();}
function undo(){
  const m=match(),own=(m.moves.length%2?-1:1)===m.side;
  if(m.moves.length<(own?2:1)||m.side<0&&own&&m.moves.length<3)return;
  m.moves.splice(own?-2:-1);chosen=-1;turnOf++;kit.persist();draw();reply();
}
const ENDS={stalemate:"Stalemate: a draw.",material:"A draw: nobody has enough pieces left to win.",fifty:"A draw: fifty moves without a capture or pawn move.",repetition:"A draw: the same position came up three times."};
function draw(slide){
  const m=match(),g=game(m.moves),{p}=g,el=board.el.querySelector(".x-board"),focus=document.activeElement?.dataset?.s,own=p.turn===m.side;
  const last=m.moves.at(-1),targets=chosen>=0?g.legal.filter(x=>from(x)===chosen).map(to):[],cells=[];
  for(let row=0;row<8;row++)for(let col=0;col<8;col++){
    const s=m.side>0?(7-row)*16+col:row*16+7-col,q=p.b[s],n=name(s);
    const marks=[(s>>4)+(s&7)&1?"light":"dark",s===chosen&&"chosen",last&&(last.slice(0,2)===n||last.slice(2,4)===n)&&"last",targets.includes(s)&&(q?"take":"goal"),g.check&&q===6*p.turn&&"check"].filter(Boolean).join(" ");
    cells.push(`<button type="button" class="${marks}" data-s="${s}" aria-label="${n}${q?", "+(q>0?"white ":"black ")+NAMES[Math.abs(q)]:""}${targets.includes(s)?", possible move":""}">${q?piece(q):""}${col===0?`<i class="rank">${n[1]}</i>`:""}${row===7?`<i class="file">${n[0]}</i>`:""}</button>`);
  }
  el.innerHTML=cells.join("");
  if(focus)el.querySelector(`[data-s="${focus}"]`)?.focus({preventScroll:true});
  if(slide&&last&&!matchMedia("(prefers-reduced-motion:reduce)").matches){
    const cell=n=>el.querySelector(`[data-s="${"abcdefgh".indexOf(n[0])+16*(n[1]-1)}"]`),a=cell(last.slice(0,2)),b=cell(last.slice(2,4)),man=b?.querySelector(".man");
    man?.animate([{transform:`translate(${a.offsetLeft-b.offsetLeft}px,${a.offsetTop-b.offsetTop}px)`},{transform:"none"}],{duration:200,easing:"cubic-bezier(.2,.7,.2,1)"});
  }
  board.el.querySelector(".x-status").textContent=g.over==="checkmate"?(own?"Checkmate. "+LEVELS[m.level]+" wins this one.":"Checkmate. You win!"):g.over?ENDS[g.over]:own?(g.check?"You are in check.":"Your move."):"Thinking…";
  const list=board.el.querySelector(".x-moves");
  list.innerHTML=g.notes.reduce((rows,n,i)=>{if(i%2)rows[rows.length-1]+=" "+n;else rows.push(n);return rows;},[]).map(r=>`<li>${esc(r)}</li>`).join("");list.scrollTop=list.scrollHeight;
  board.el.querySelector("[data-do=undo]").disabled=m.moves.length<(m.side>0?1:2);
  return g;
}
async function tap(s){
  const m=match(),g=game(m.moves);
  if(g.over||g.p.turn!==m.side)return;
  let found=g.legal.filter(x=>from(x)===chosen&&to(x)===s);
  if(found.length){
    if(found.length>1){
      const mine=turnOf,q=await promote(m.side);
      if(!q||mine!==turnOf)return;
      found=found.filter(x=>promotion(x)===q);
    }
    move(code(found[0]));return reply();
  }
  chosen=g.p.b[s]*m.side>0&&s!==chosen?s:-1;draw();
}
function move(c){const m=match();m.moves.push(c);chosen=-1;const g=draw(true);kit.persist();beep(g.over==="checkmate"?[520,660,880]:g.check?[740]:[330],.09,.08);return g;}
function promote(side){
  return new Promise(done=>{
    const box=document.createElement("div");box.className="x-promote";box.setAttribute("role","group");box.setAttribute("aria-label","Choose a piece");
    box.innerHTML=[5,4,3,2].map(p=>`<button type="button" data-p="${p}" aria-label="${NAMES[p]}">${piece(p*side)}</button>`).join("");
    board.el.querySelector(".x-chess").append(box);box.firstElementChild.focus();
    const end=p=>{box.remove();document.removeEventListener("pointerdown",out,true);board.el.removeEventListener("close",shut);done(p);};
    const out=e=>{if(!box.contains(e.target))end(0);},shut=()=>end(0);
    box.onclick=e=>{const b=e.target.closest("[data-p]");if(b)end(+b.dataset.p);};
    document.addEventListener("pointerdown",out,true);board.el.addEventListener("close",shut);
  });
}
async function reply(){
  const m=match(),g=game(m.moves);
  if(g.over||g.p.turn===m.side)return;
  const mine=++turnOf,began=Date.now(),c=await think([...m.moves],m.level);
  await new Promise(done=>setTimeout(done,Math.max(0,450-(Date.now()-began))));
  if(mine===turnOf&&c)move(c);
}

// ---------------------------------------------------------------- trivia
let quiz,screen,job;
const saved=()=>kit.data("trivia",{best:0,rounds:0,round:null,seen:[]});
function openTrivia(){
  if(!quiz){
    quiz=kit.dialog({id:"trivia",title:"Trivia",wide:true,html:'<div class="x-screen"></div>'});screen=quiz.body.firstElementChild;
    quiz.el.addEventListener("close",()=>job?.stop());
    clicks(quiz.el,{menu:triviaMenu,resume:()=>runTrivia(saved().round),offline:v=>startOffline(v),
      async ai(_,b){
        const topic=kit.$("triviaTopic").value.trim();
        if(!topic)return kit.$("triviaTopic").focus(),kit.toast("Write a topic first.");
        b.disabled=true;const busy=kit.$("triviaBusy");job=working(busy,"Writing 10 questions");
        try{
          const made=await askJSON(`Make 10 fun trivia questions about the topic in the material, from easy to hard, in the language of the topic. Format: ${FORMAT}`,topic,data=>{const l=(data?.cards||[]).map(question).filter(Boolean);return l.length>3?l.slice(0,10):null;},{signal:job.signal});
          job.done();if(quiz.el.open&&busy.isConnected)runTrivia({...round(made),title:words(topic,60)});
        }catch(e){job.fail(e);b.disabled=false;}
      }});
  }
  triviaMenu();quiz.open();
}
function triviaMenu(){
  const s=saved(),r=s.round;
  screen.innerHTML=`${r?.queue?.length?`<div class="x-row"><div><b data-raw>${esc(r.title)}</b><small>${Object.keys(r.first).length} of ${r.items.length} answered</small></div>${button("resume","Resume",{main:true,icon:"play"})}</div>`:""}
    <h3 class="section-title">Ready to play, no connection needed</h3>
    <div class="x-chips">${["Mixed",...CATEGORIES].map(c=>button("offline",c,{data:c})).join("")}</div>
    <h3 class="section-title">Questions about anything</h3>
    <div class="x-inline"><input id="triviaTopic" maxlength="120" placeholder="A film, a sport, your home town…" aria-label="Topic">${button("ai","Play",{main:true})}</div><div id="triviaBusy" hidden></div>
    <p class="help">${s.rounds?`Best round: ${esc(s.best)} of 10. Rounds played: ${esc(s.rounds)}. `:""}Questions about your own topic are written by the AI, so one can be wrong now and then.</p>`;
  kit.$("triviaTopic").onkeydown=e=>{if(e.key==="Enter")screen.querySelector("[data-do=ai]").click();};
}
function startOffline(from){
  const s=saved(),all=questions.filter(q=>from==="Mixed"||q.from===from),fresh=all.filter(q=>!s.seen.includes(q.q));
  const list=[...shuffle(fresh),...shuffle(all.filter(q=>s.seen.includes(q.q)))].slice(0,10);
  s.seen=[...s.seen.filter(q=>!list.some(l=>l.q===q)),...list.map(l=>l.q)].slice(-50);
  runTrivia({...round(shuffle(list)),title:from});
}
function runTrivia(state){
  saved().round=state;kit.persist();
  screen.innerHTML="<div></div>";
  play(screen.firstElementChild,state,{onSave(){saved().round=state;kit.persist();},onDone(r){const s=saved();
    const score=Math.round(10*r.right/r.total);s.round=null;s.rounds++;s.best=Math.max(s.best,score);kit.persist();
    result(screen,r,state.title,button("menu","Play again",{main:true}));
  }});
}
const on={optional:true,group:"Games"};
hooks.features.push({id:"chess",icon:"crown",title:"Chess",text:"Three strengths, plays on your device, resume any time",run:openChess,...on},
  {id:"trivia",icon:"dices",title:"Trivia",text:"Ready-made rounds, or questions about any topic",run:openTrivia,...on},
  {id:"bricks",icon:"gamepad-2",title:"Bricks at dusk",text:"A quick arcade game",run:()=>import("./bricks.js").then(m=>m.openBricks()),...on});
