// Study: flashcards and quizzes from a topic, notes or a file. What was wrong comes back sooner (Leitner boxes).
import {kit,hooks} from "../kit.js";
import {esc,md,words,id,button,clicks,working,askJSON,cards,showCard,schema,say,list,unpack} from "./ui.js";
import {question,play,round,result,FORMAT} from "./quiz.js";
const DAY=864e5,WAIT=[0,1,3,7,14,30],LIMIT=40000;
const decks=()=>kit.data("decks",[]);
const due=deck=>deck.cards.filter(c=>c.due<=Date.now());
export function saveDeck(data){
  const list=(Array.isArray(data?.cards)?data.cards:Array.isArray(data)?data:[]).map(question).filter(Boolean).slice(0,40);
  if(!list.length)return null;
  const deck={id:id(),title:words(data.title,80)||"New deck",made:Date.now(),cards:list.map(c=>({...c,box:0,due:0}))};
  decks().unshift(deck);kit.persist();return deck;
}
const find=deckId=>decks().find(d=>d.id===deckId);
// Looked up each time: another device may have changed the deck meanwhile.
function mark(deckId,q,good){
  const card=find(deckId)?.cards.find(c=>c.q===q);
  if(!card)return;
  card.box=good?Math.min(card.box+1,WAIT.length-1):0;card.due=good?Date.now()+WAIT[card.box]*DAY-36e5*4:0;
  kit.persist();
}
let view,screen,job,file=null;
function frame(){
  if(view)return;
  view=kit.dialog({id:"study",title:"Study",wide:true,html:'<div class="x-screen"></div>'});
  screen=view.body.firstElementChild;
  view.el.addEventListener("close",()=>job?.stop());
  clicks(view.el,{
    home,make,
    quiz:v=>startQuiz(v),cards:v=>flash(v),
    file:()=>kit.$("studyFile").click(),
    async remove(v){const deck=decks().find(d=>d.id===v);if(!deck||!await kit.ask("Delete “"+deck.title+"”?","The cards and your progress in them are removed.","Delete"))return;const at=decks().findIndex(d=>d.id===v);if(at>=0)decks().splice(at,1);kit.persist();home();}
  });
}
function home(){
  frame();file=null;
  const all=decks();
  screen.innerHTML=`<label class="field-label" for="studyText">What do you want to learn?</label>
    <textarea id="studyText" rows="4" maxlength="${LIMIT}" placeholder="A topic such as “the French Revolution”, or paste your notes"></textarea>
    <input type="file" id="studyFile" hidden accept="${esc(".txt,.md,.csv,"+hooks.files.map(f=>f.accept).filter(Boolean).join(","))}">
    <div class="x-fields"><label>Questions<select id="studyCount"><option>5</option><option selected>10</option><option>15</option><option>20</option></select></label>
      <label>Level<select id="studyLevel"><option value="easy">Easy</option><option value="medium" selected>Medium</option><option value="hard">Hard</option></select></label></div>
    <div class="x-buttons">${button("make","Make my deck",{main:true,icon:"sparkles"})}${button("file","Use a file",{icon:"paperclip"})}<span class="x-file" id="studyName"></span></div>
    <div id="studyBusy" hidden></div>
    ${all.length?`<h3 class="section-title">Your decks</h3><div class="x-list">${all.map(row).join("")}</div>`:""}`;
  kit.$("studyFile").onchange=readFile;
}
const row=d=>{const n=due(d).length;return `<article class="x-row"><div><b data-raw>${esc(d.title)}</b><small>${d.cards.length} cards · ${n?n+" to practise now":"all known for now"}${d.best!=null?" · best "+esc(d.best)+"%":""}</small></div>
  <div class="x-buttons">${button("quiz","Quiz",{data:d.id})}${button("cards","Flashcards",{data:d.id})}<button type="button" class="icon-btn" data-do="remove" data-value="${esc(d.id)}" aria-label="Delete ${esc(d.title)}" title="Delete">${kit.icon("trash-2")}</button></div></article>`;};
async function readFile(e){
  const f=e.target.files[0],name=kit.$("studyName");e.target.value="";if(!f)return;
  name.textContent="Reading "+f.name+"…";
  try{
    const reader=hooks.files.find(h=>h.match(f));let text;
    if(reader)text=(await reader.read(f,{progress:t=>{name.textContent=t;}})).text;
    else if(/\.(txt|md|csv)$/i.test(f.name)&&f.size<2e6)text=await f.text();
    else throw Error("Choose a text file or another file that Xeroyo can read.");
    if(!text?.trim())throw Error("There is no text in this file.");
    file={name:f.name,text:text.slice(0,LIMIT)};
    name.textContent=f.name+(text.length>LIMIT?" (the first "+kit.number(LIMIT)+" characters)":"");
  }catch(err){file=null;name.textContent=err.message;}
}
async function make(_,b){
  const text=kit.$("studyText").value.trim(),count=+kit.$("studyCount").value,level=kit.$("studyLevel").value,notes=file||text.length>200;
  if(!text&&!file)return kit.$("studyText").focus(),kit.toast("Write a topic, paste notes or choose a file first.");
  b.disabled=true;const busy=kit.$("studyBusy");job=working(busy,"Writing "+count+" questions");
  try{
    const deck=await askJSON(`Make ${count} study questions, level ${level}, in the language of the material. ${notes?"Use only facts that are in the material.":"The material is the topic."} Cover the most important points and don't repeat yourself. Format: ${FORMAT}`,
      (file?"File "+file.name+":\n"+file.text+"\n\n":"")+text,data=>saveDeck(data),{signal:job.signal});
    job.done();if(!view.el.open)return;if(busy.isConnected)ready(deck);else kit.toast(kit.t("“{title}” is ready in your decks.",{title:deck.title}));
  }catch(e){job.fail(e);b.disabled=false;}
}
function ready(deck){
  frame();
  screen.innerHTML=`<div class="x-score"><h3 data-raw>${esc(deck.title)}</h3><p>${deck.cards.length} cards, saved in your decks.</p></div>
    <div class="x-buttons center">${button("quiz","Start quiz",{main:true,data:deck.id})}${button("cards","Flashcards",{data:deck.id})}${button("home","All decks")}</div>`;
}
const pick=(deck,only)=>{const ready=only||due(deck),list=ready.length?ready:deck.cards;return [...list].sort((a,b)=>a.box-b.box||Math.random()-.5).slice(0,20);};
function startQuiz(deckId,only){
  const deck=decks().find(d=>d.id===deckId);if(!deck)return home();
  screen.innerHTML='<div class="x-play"></div>';view.el.scrollTop=0;
  play(screen.firstElementChild,round(pick(deck,only)),{again:true,onAnswer:(item,good)=>mark(deckId,item.q,good),onDone(r){
    const percent=Math.round(100*r.right/r.total);const now=find(deckId);if(now)now.best=Math.max(now.best||0,percent);kit.persist();
    result(screen,r,deck.title,(r.missed.length?button("missed","Practise the missed ones",{main:true}):button("quiz","Another round",{main:true,data:deck.id}))+button("home","All decks"));
    const b=screen.querySelector("[data-do=missed]");if(b)b.onclick=()=>startQuiz(deck.id,deck.cards.filter(c=>r.missed.some(m=>m.q===c.q)));
  }});
}
function flash(deckId){
  const deck=decks().find(d=>d.id===deckId);if(!deck)return home();
  const queue=pick(deck),total=queue.length,seen=new Set();let known=0;
  const next=()=>{
    const card=queue[0];
    if(!card){
      screen.innerHTML=`<div class="x-score"><strong>${known}<small> of ${total}</small></strong><p>known at the first try. The others came back until you knew them.</p></div><div class="x-buttons center">${button("quiz","Now the quiz",{main:true,data:deck.id})}${button("home","All decks")}</div>`;return;
    }
    screen.innerHTML=`<p class="x-step"><b data-raw>${esc(deck.title)}</b><span>${queue.length} left</span></p>
      <button type="button" class="x-flip" aria-label="Turn the card"><span class="x-face"><span class="md">${md(card.q)}</span><small>Tap to turn</small></span><span class="x-face back" aria-hidden="true"><span class="md">${md(card.a)}</span>${card.why?`<span class="md x-why">${md(card.why)}</span>`:""}</span></button>
      <div class="x-buttons center" hidden><button type="button" class="btn">Not yet</button><button type="button" class="btn btn-primary">I knew it</button></div>`;
    const flip=screen.querySelector(".x-flip"),bar=screen.querySelector(".x-buttons"),[no,yes]=bar.children;
    flip.onclick=()=>{const on=flip.classList.toggle("on");bar.hidden=false;flip.children[0].setAttribute("aria-hidden",on);flip.children[1].setAttribute("aria-hidden",!on);};
    const answer=good=>{queue.shift();if(!seen.has(card)){seen.add(card);mark(deckId,card.q,good);if(good)known++;}if(!good)queue.push(card);next();};
    no.onclick=()=>answer(false);yes.onclick=()=>answer(true);
  };
  next();
}
hooks.features.push({id:"study",group:"Write and learn",icon:"graduation-cap",title:"Study",text:"Quizzes and flashcards from a topic, notes or a file",optional:true,run(){home();view.open();}});

// In the chat: the AI writes the questions and the message gets buttons to start.
cards.deck=(box,card)=>{
  const deck=decks().find(d=>d.id===card.id);
  box.innerHTML=deck?`<div class="x-card-head">${kit.icon("graduation-cap")}<div><b data-raw>${esc(deck.title)}</b><small>${deck.cards.length} questions, saved in Study</small></div></div><div class="x-buttons">${button("quiz","Start quiz",{main:true})}${button("cards","Flashcards")}</div>`:`<small>${esc(card.title)} was deleted.</small>`;
  clicks(box,{quiz(){frame();view.open();startQuiz(deck.id);},cards(){frame();view.open();flash(deck.id);}});
};
hooks.tools.push(({chat,userMsg})=>userMsg.code||!hooks.isOn("study")?[]:[{
  name:"make_quiz",last:true,description:"Make an interactive quiz with flashcards that the user can play. Use it whenever they want to be quizzed or tested, practise, revise or get flashcards. Write the questions yourself, 10 unless they say another number, with one answer that is certainly right and no wrong answer that could also be right.",
  parameters:schema({title:say("Short title"),cards:list(schema({q:say("Question"),a:say("The one correct answer, short"),wrong:list(say("A plausible wrong answer"),"Three wrong answers"),why:say("One sentence that explains it")}),"The questions")}),
  run(data){
    const deck=saveDeck(unpack(data));
    if(!deck)return "Error: every card needs q, a and three wrong answers.";
    showCard(chat,{kind:"deck",id:deck.id,title:deck.title});
    return "The quiz with "+deck.cards.length+" questions is on the user's screen with a Start button, and saved in Study. Reply with one short sentence. Don't repeat the questions or answers.";
  }}]);
