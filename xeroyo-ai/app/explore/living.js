// Food and fitness: a recipe from what is at home, and a simple workout with a timer. General advice only.
import {kit,hooks} from "../kit.js";
import {esc,words,id,button,clicks,working,askJSON,cards,showCard,schema,say,num,list,beep,wakeSound,clock,shuffle,unpack} from "./ui.js";
import {startTimer} from "./timer.js";
// ---------------------------------------------------------------- recipes
const amount=v=>{if(typeof v==="number")return v>0?v:null;const s=String(v??"").replace(",",".").trim(),f=/^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(s);if(f&&+f[3])return (+f[1]||0)+f[2]/f[3];const n=parseFloat(s);return /^\d*\.?\d+$/.test(s)&&n>0?n:null;};
export function recipe(raw){
  const ingredients=(Array.isArray(raw?.ingredients)?raw.ingredients:[]).slice(0,40).map(i=>typeof i==="string"?{amount:null,unit:"",name:words(i,120)}:{amount:amount(i?.amount),unit:words(i?.unit,20),name:words(i?.name,120)}).filter(i=>i.name);
  const steps=(Array.isArray(raw?.steps)?raw.steps:[]).slice(0,25).map(s=>typeof s==="string"?{text:words(s,500),minutes:0}:{text:words(s?.text,500),minutes:Math.max(0,Math.min(600,+s?.minutes||0))}).filter(s=>s.text);
  if(!ingredients.length||!steps.length)return null;
  return {title:words(raw.title,80)||"Recipe",portions:Math.max(1,Math.min(50,Math.round(+raw.portions)||2)),minutes:Math.max(0,Math.min(2880,Math.round(+raw.minutes)||0)),ingredients,steps,tip:words(raw.tip,300)};
}
const FORMAT='{"title":"name of the dish","portions":2,"minutes":25,"ingredients":[{"amount":200,"unit":"g","name":"pasta"},{"amount":null,"unit":"","name":"salt"}],"steps":[{"text":"one clear step","minutes":10}],"tip":"one useful tip"}. amount is a number or null when it can\'t be measured. minutes of a step is the waiting or cooking time, 0 when there is nothing to wait for.';
const COOKING="Use safe cooking times and temperatures, such as chicken cooked through. Say it in the step when raw meat, eggs or allergens need care.";
export function pretty(n){
  if(n>=20)return String(Math.round(n));
  if(n>=10)return String(Math.round(n*2)/2);
  const whole=Math.floor(n+.04),rest=n-whole,near=[[0,""],[.25,"¼"],[1/3,"⅓"],[.5,"½"],[2/3,"⅔"],[.75,"¾"]].find(([v])=>Math.abs(rest-v)<.045);
  return near?(whole||"")+near[1]||"0":String(Math.round(n*10)/10);
}
const METRIC=/^(?:g|gr?|ml|kg|l|cl|dl|mg)$/i;
function showRecipe(box,r,portions=r.portions,change){
  const scale=portions/r.portions,qty=i=>i.amount?(METRIC.test(i.unit)?String(+(i.amount*scale).toFixed(i.amount*scale<10?1:0)):pretty(i.amount*scale))+(i.unit?" "+i.unit:""):"";
  box.innerHTML=`<div class="x-card-head">${kit.icon("cooking-pot")}<div><b data-raw>${esc(r.title)}</b><small>${r.minutes?"About "+esc(r.minutes)+" minutes":""}</small></div>
    <div class="x-stepper" role="group" aria-label="Portions"><button type="button" class="icon-btn" data-do="less" aria-label="Fewer portions"${portions<2?" disabled":""}>${kit.icon("minus")}</button><span>${esc(portions)}<small> ${portions===1?"portion":"portions"}</small></span><button type="button" class="icon-btn" data-do="plus" aria-label="More portions">${kit.icon("plus")}</button></div></div>
    <ul class="x-ingredients">${r.ingredients.map(i=>`<li><b>${esc(qty(i))}</b><span data-raw>${esc(i.name)}</span></li>`).join("")}</ul>
    <ol class="x-cook">${r.steps.map((s,n)=>`<li><span data-raw>${esc(s.text)}</span>${s.minutes?`<button type="button" class="chip" data-do="time" data-value="${n}">${kit.icon("timer")}${esc(s.minutes)} min</button>`:""}</li>`).join("")}</ol>
    ${r.tip?`<p class="help"><b>Tip:</b> <span data-raw>${esc(r.tip)}</span></p>`:""}<p class="help">Check labels for allergens. Cooking times differ per stove.</p>`;
  box.onclick=e=>{
    const b=e.target.closest("[data-do]");if(!b)return;
    if(b.dataset.do==="time"){const s=r.steps[+b.dataset.value];startTimer(s.minutes*60,"Step "+(+b.dataset.value+1)+" · "+r.title);kit.toast("Timer started.");}
    else if(["less","plus"].includes(b.dataset.do)){const n=Math.max(1,Math.min(50,portions+(b.dataset.do==="plus"?1:-1)));change?.(n);showRecipe(box,r,n,change);box.querySelector(`[data-do=${b.dataset.do}]:not(:disabled)`)?.focus({preventScroll:true});}
  };
}
let kitchen,job;
const book=()=>kit.data("recipes",[]);
const keep=r=>{const l=book(),row={id:id(),...r};l.unshift(row);l.splice(20);kit.persist();return row;};
function openKitchen(){
  if(!kitchen){
    kitchen=kit.dialog({id:"kitchen",title:"What can I cook?",wide:true,html:'<div class="x-screen"></div>'});
    kitchen.el.addEventListener("close",()=>job?.stop());
    clicks(kitchen.el,{home:kitchenHome,open(v){const r=book().find(r=>r.id===v);if(r)kitchenRecipe(r);},
      remove(v){const l=book(),at=l.findIndex(r=>r.id===v);if(at>=0)l.splice(at,1);kit.persist();kitchenHome();},
      async cook(_,b){
        const have=kit.$("cookHave").value.trim();if(!have)return kit.$("cookHave").focus(),kit.toast("Write what you have at home first.");
        const portions=Math.max(1,Math.min(20,+kit.$("cookPortions").value||2)),time=+kit.$("cookTime").value,diet=kit.$("cookDiet").value.trim();
        b.disabled=true;const busy=kit.$("cookBusy");job=working(busy,"Thinking up a dish");
        try{
          const r=await askJSON("Think of one tasty, realistic dish from the food in the material, in the language of the material. Not everything has to be used. Only salt, pepper, oil and water may be added; anything else that is missing goes in the tip as optional. "+COOKING+" Make it for "+portions+" portions"+(time?" and at most "+time+" minutes in total":"")+". Format: "+FORMAT,
            have+(diet?"\nEating rules that must be followed: "+diet:""),recipe,{signal:job.signal});
          job.done();const row=keep(r);if(kitchen.el.open&&busy.isConnected)kitchenRecipe(row);
        }catch(e){job.fail(e);b.disabled=false;}
      }});
  }
  kitchenHome();kitchen.open();
}
function kitchenHome(){
  const l=book();
  kitchen.body.firstElementChild.innerHTML=`<label class="field-label" for="cookHave">What do you have at home?</label><textarea id="cookHave" rows="3" maxlength="1500" placeholder="Eggs, half a courgette, rice, cheese…"></textarea>
    <div class="x-fields"><label>Portions<input id="cookPortions" type="number" inputmode="numeric" min="1" max="20" value="2"></label><label>Time<select id="cookTime"><option value="0">Any</option><option value="15">15 minutes</option><option value="30" selected>30 minutes</option><option value="60">1 hour</option></select></label><label>Diet or allergies<input id="cookDiet" maxlength="150" placeholder="None"></label></div>
    <div class="x-buttons">${button("cook","Find a dish",{main:true,icon:"cooking-pot"})}</div><div id="cookBusy" hidden></div>
    ${l.length?`<h3 class="section-title">Your recipes</h3><div class="x-list">${l.map(r=>`<article class="x-row"><div><b data-raw>${esc(r.title)}</b><small>${r.minutes?esc(r.minutes)+" minutes · ":""}${esc(r.portions)} portions</small></div><div class="x-buttons">${button("open","Open",{data:r.id})}<button type="button" class="icon-btn" data-do="remove" data-value="${esc(r.id)}" aria-label="Delete ${esc(r.title)}" title="Delete">${kit.icon("trash-2")}</button></div></article>`).join("")}</div>`:""}`;
}
function kitchenRecipe(r){
  const s=kitchen.body.firstElementChild;s.innerHTML=`<div class="x-card"></div><div class="x-buttons">${button("home","Back")}</div>`;kitchen.el.scrollTop=0;
  showRecipe(s.firstElementChild,r);
}
cards.recipe=(box,card)=>{const r=recipe(card.recipe);if(r)showRecipe(box,r,Math.max(1,Math.min(50,+card.portions||r.portions)),n=>{card.portions=n;kit.persist();});};

// ---------------------------------------------------------------- workouts
// name|muscle group|level 1-3|needs|how
const MOVES=`March on the spot|cardio|1||Lift your knees and swing your arms.
Jumping jacks|cardio|2||Land softly. Step out to the side instead for a gentle version.
High knees|cardio|2||Run on the spot and bring your knees to hip height.
Burpees|cardio|3||Squat, step or jump back to a plank, come back and stand up.
Mountain climbers|cardio|3||In a plank, bring one knee at a time to your chest.
Step touches|cardio|1||Step from side to side and bring your feet together.
Squats|legs|1||Feet as wide as your shoulders, sit back as if on a chair, chest up.
Reverse lunges|legs|2||Step back and lower both knees, then push up again. Change legs.
Glute bridges|legs|1||Lie on your back with knees bent and lift your hips.
Wall sit|legs|2||Back against the wall, knees bent, and hold.
Squat jumps|legs|3||From a squat, jump up and land softly.
Calf raises|legs|1||Rise onto your toes and lower slowly.
Wall push-ups|upper|1||Hands on a wall, bend your arms and push back.
Knee push-ups|upper|2||Hands under your shoulders, body straight from knees to head.
Push-ups|upper|3||Body in one line, lower your chest and push up.
Arm circles|upper|1||Arms out to the side, small circles that grow.
Chair dips|upper|2|a steady chair|Hands on the edge of the seat, bend and stretch your arms.
Superman|upper|1||Lie on your front and lift arms and legs a little.
Dumbbell rows|upper|2|dumbbells|Lean forward with a straight back and pull the weights to your ribs.
Dumbbell presses|upper|2|dumbbells|Press the weights up from your shoulders.
Dead bug|core|1||On your back, lower the opposite arm and leg slowly.
Plank|core|2||Forearms on the floor, body straight. Knees down is easier.
Crunches|core|1||On your back, lift your shoulders with your belly muscles.
Bicycle crunches|core|2||Bring elbow and opposite knee together, one side at a time.
Side plank|core|3||On one forearm, hips up. Change sides halfway.
Bird dog|core|1||On hands and knees, stretch the opposite arm and leg.`.split("\n").map(l=>{const [name,group,level,needs,how]=l.split("|");return {name,group,level:+level,needs,how};});
const GOALS={full:["Whole body",["cardio","legs","upper","core"]],cardio:["Fitness",["cardio","legs","cardio","core"]],legs:["Legs",["legs","legs","cardio"]],upper:["Upper body",["upper","upper","core"]],core:["Belly and back",["core","core","upper"]]};
const PACE={1:[30,30],2:[40,20],3:[45,15]};
// A plan from the list above, ready at once and without a connection.
export function workout(goal,minutes,level,needs=[]){
  const [work,pause]=PACE[level],count=Math.max(4,Math.floor((minutes*60-60)/(work+pause))),groups=GOALS[goal][1],used={},pools={};
  for(const g of new Set(groups))pools[g]=shuffle(MOVES.filter(m=>m.group===g&&m.level<=level&&m.level>=level-1&&(!m.needs||needs.includes(m.needs))));
  const different=Math.min(count,Math.max(4,Math.min(8,Math.ceil(count/2)))),base=[];
  for(let i=0;i<different;i++){const g=groups[i%groups.length],pool=pools[g],n=used[g]=(used[g]||0)+1;base.push(pool[(n-1)%pool.length]);}
  const moves=[{name:"Warm up",seconds:60,rest:0,how:"Walk on the spot, roll your shoulders and circle your hips."}];
  for(let i=0;i<count;i++){const m=base[i%base.length];moves.push({name:m.name,seconds:work,rest:i<count-1?pause:0,how:m.how});}
  return {title:GOALS[goal][0]+", "+minutes+" minutes",moves};
}
export function plan(raw){
  const moves=(Array.isArray(raw?.moves)?raw.moves:[]).slice(0,60).map(m=>({name:words(m?.name,60),seconds:Math.max(5,Math.min(1200,Math.round(+m?.seconds)||30)),rest:Math.max(0,Math.min(300,Math.round(+m?.rest)||0)),how:words(m?.how,240)})).filter(m=>m.name);
  return moves.length?{title:words(raw.title,80)||"Workout",moves}:null;
}
const long=w=>Math.max(1,Math.round(w.moves.reduce((n,m)=>n+m.seconds+m.rest,0)/60));
const CARE="General advice, not medical advice. Stop when something hurts or you feel unwell. With an illness, an injury or a pregnancy, ask a doctor first.";
let gym,run=null;
function openGym(){
  if(!gym){
    gym=kit.dialog({id:"gym",title:"Workout",wide:true,html:'<div class="x-screen"></div>'});
    gym.el.addEventListener("close",()=>{job?.stop();run?.stop();});
    clicks(gym.el,{home:gymHome,begin:()=>play(gym.plan),
      async build(_,b){
        const goal=kit.$("gymGoal").value,minutes=+kit.$("gymTime").value,level=+kit.$("gymLevel").value,wish=kit.$("gymWish").value.trim(),needs=[...gym.el.querySelectorAll("[name=needs]:checked")].map(c=>c.value);
        if(!wish)return overview(workout(goal,minutes,level,needs));
        b.disabled=true;const busy=kit.$("gymBusy");job=working(busy,"Making your workout");
        try{
          const made=await askJSON(`Make a safe home workout of about ${minutes} minutes in total, goal ${GOALS[goal][0].toLowerCase()}, level ${["","beginner","average","trained"][level]}, equipment: ${needs.join(", ")||"none"}. Follow the wishes in the material, and be careful with any complaint they mention: leave out moves that load that place. No medical claims. Start with a warm-up. Repeat moves as separate rows. Format: {"title":"short title","moves":[{"name":"Squats","seconds":40,"rest":20,"how":"one sentence on how to do it"}]}`,wish,plan,{signal:job.signal});
          job.done();if(gym.el.open&&busy.isConnected)overview(made);
        }catch(e){job.fail(e);b.disabled=false;}
      }});
  }
  gymHome();gym.open();
}
function gymHome(){
  run?.stop();
  gym.body.firstElementChild.innerHTML=`<div class="x-fields"><label>Goal<select id="gymGoal">${Object.entries(GOALS).map(([v,[t]])=>`<option value="${v}">${t}</option>`).join("")}</select></label><label>Time<select id="gymTime"><option value="7">7 minutes</option><option value="12" selected>12 minutes</option><option value="20">20 minutes</option><option value="30">30 minutes</option></select></label>
      <label>Level<select id="gymLevel"><option value="1">Beginner</option><option value="2" selected>Average</option><option value="3">Trained</option></select></label></div>
    <div class="x-fields"><label class="x-check"><input type="checkbox" name="needs" value="a steady chair">I have a steady chair</label><label class="x-check"><input type="checkbox" name="needs" value="dumbbells">I have dumbbells</label></div>
    <label class="field-label" for="gymWish">Anything to keep in mind? (optional)</label><input id="gymWish" maxlength="300" placeholder="No jumping, I live upstairs">
    <div class="x-buttons">${button("build","Make my workout",{main:true,icon:"dumbbell"})}</div><div id="gymBusy" hidden></div><p class="help">${CARE}</p>`;
}
const moveRows=w=>{const rows=[];for(const m of w.moves){const same=rows.find(r=>r.name===m.name&&r.seconds===m.seconds);if(same)same.times++;else rows.push({...m,times:1});}
  return `<ul class="x-moves-list">${rows.map(m=>`<li><b>${esc(m.name)}</b><small>${m.times>1?m.times+" × ":""}${m.seconds>=60&&m.seconds%60===0?m.seconds/60+" min":m.seconds+" s"}${m.how?` · <span>${esc(m.how)}</span>`:""}</small></li>`).join("")}</ul>`;};
function overview(w){
  gym.plan=w;
  gym.body.firstElementChild.innerHTML=`<div class="x-card"><div class="x-card-head">${kit.icon("dumbbell")}<div><b>${esc(w.title)}</b><small>About ${long(w)} minutes</small></div></div>${moveRows(w)}</div><div class="x-buttons">${button("begin","Start",{main:true,icon:"play"})}${button("home","Back")}</div><p class="help">${CARE}</p>`;
  gym.el.scrollTop=0;
}
function play(w){
  run?.stop();wakeSound();
  const parts=[{name:"Get ready",seconds:8,how:w.moves[0].name,rest:true}];
  w.moves.forEach((m,i)=>{parts.push(m);if(m.rest&&w.moves[i+1])parts.push({name:"Rest",seconds:m.rest,how:"Next: "+w.moves[i+1].name,pause:true});});
  const s=gym.body.firstElementChild;let at=0,end=0,held=null,said=-1,lock=null;
  s.innerHTML=`<div class="x-run"><p class="x-step"><span></span><span>${esc(w.title)}</span></p><h3 aria-live="assertive"></h3><strong class="x-big" role="timer"></strong><div class="x-progress"><i></i></div><p class="x-how"></p>
    <div class="x-buttons center">${button("back","Previous")}${button("hold","Pause",{icon:"pause",main:true})}${button("skip","Skip")}${button("home","Stop")}</div></div>`;
  const q=c=>s.querySelector(c),part=()=>parts[at];
  const show=()=>{const p=part();q("h3").textContent=p.name;q(".x-how").textContent=p.how||"";q(".x-step span").textContent="Part "+(at+1)+" of "+parts.length;s.firstElementChild.classList.toggle("rest",!!(p.pause||at===0));end=Date.now()+p.seconds*1000;said=-1;if(held!=null)held=p.seconds;paint();};
  const paint=()=>{const left=held??(end-Date.now())/1000,p=part();q(".x-big").textContent=clock(left);q(".x-progress i").style.transform=`scaleX(${Math.max(0,Math.min(1,1-left/p.seconds))})`;return left;};
  const move=n=>{at=Math.max(0,at+n);if(at>=parts.length)return finish();show();beep(part().pause?[440]:[880],.18);};
  const finish=()=>{stop();beep([660,880,1100],.16);s.innerHTML=`<div class="x-score"><strong>Done!</strong><p>${esc(w.title)}. Drink some water and cool down with a few easy stretches.</p></div><div class="x-buttons center">${button("begin","Once more")}${button("home","Back",{main:true})}</div>`;};
  const timer=setInterval(()=>{if(held!=null)return;const left=paint(),n=Math.ceil(left);if(left<=0)return move(1);if(n<=3&&n!==said){said=n;beep([560],.08);}},100);
  const stop=()=>{clearInterval(timer);lock?.release?.().catch(()=>{});lock=null;run=null;};
  run={stop};
  navigator.wakeLock?.request("screen").then(l=>{if(run?.stop===stop)lock=l;else l.release();}).catch(()=>{});
  q("[data-do=back]").onclick=()=>move(-1);q("[data-do=skip]").onclick=()=>move(1);
  q("[data-do=hold]").onclick=e=>{const b=e.currentTarget;if(held==null){held=Math.max(0,(end-Date.now())/1000);b.innerHTML=kit.icon("play")+"Go on";}else{end=Date.now()+held*1000;held=null;b.innerHTML=kit.icon("pause")+"Pause";}};
  show();
}
cards.workout=(box,card)=>{
  const w=plan(card.plan);if(!w)return;
  box.innerHTML=`<div class="x-card-head">${kit.icon("dumbbell")}<div><b>${esc(w.title)}</b><small>About ${long(w)} minutes</small></div></div>${moveRows(w)}<div class="x-buttons">${button("begin","Start with timer",{main:true,icon:"play"})}</div><p class="help">${CARE}</p>`;
  clicks(box,{begin(){openGym();gym.plan=w;play(w);}});
};
hooks.features.push({id:"kitchen",group:"Every day",icon:"cooking-pot",title:"What can I cook?",text:"A recipe from what is at home, with portions and timers",optional:true,run:openKitchen},
  {id:"gym",group:"Every day",icon:"dumbbell",title:"Workout",text:"A simple plan with a timer",optional:true,run:openGym});

// ---------------------------------------------------------------- in the chat
hooks.tools.push(({chat,userMsg})=>userMsg.code?[]:[...(hooks.isOn("kitchen")?[{
  name:"show_recipe",last:true,description:"Show a recipe as a card with adjustable portions and cooking timers. Use it whenever the user wants a recipe or asks what to cook, instead of writing the recipe as text. "+COOKING,
  parameters:schema({title:say("Name of the dish"),portions:num("Portions"),minutes:num("Total minutes"),ingredients:list(schema({amount:num("Number, leave out when it can't be measured"),unit:say("g, ml, tbsp or tsp. Leave out only for whole things such as 2 eggs"),name:say("Ingredient")},["name"]),"Ingredients"),
    steps:list(schema({text:say("One clear step"),minutes:num("Cooking or waiting time of this step, 0 if none")},["text"]),"Steps"),tip:say("One useful tip")},["title","portions","ingredients","steps"]),
  run(data){
    const r=recipe(unpack(data));if(!r)return "Error: give ingredients and steps as lists.";
    keep(r);showCard(chat,{kind:"recipe",recipe:r});
    return "The recipe card is on the user's screen, and saved in Explore. Reply with one short, friendly sentence. Don't repeat the recipe.";
  }}]:[]),...(hooks.isOn("gym")?[{
  name:"show_workout",last:true,description:"Show a workout as a card with a timer that guides them. Use it whenever the user wants a workout or exercise routine to do now. Safe, general exercise only, no medical claims.",
  parameters:schema({title:say("Short title"),moves:list(schema({name:say("Exercise"),seconds:num("Seconds of work"),rest:num("Seconds of rest after it"),how:say("One sentence on how to do it")},["name","seconds"]),"Every part in order, warm-up first, repeated moves as separate rows")}),
  run(data){
    const w=plan(unpack(data));if(!w)return "Error: give moves as a list.";
    showCard(chat,{kind:"workout",plan:w});
    return "The workout is on the user's screen with a Start button and a warning to stop when something hurts. Reply with one short sentence.";
  }}]:[])]);
// The cards are not part of the text, so tell the AI what is on them when the talk goes on.
hooks.instructions.push(({chat})=>{
  const card=chat?.messages?.slice(-8).findLast(m=>m.card?.kind==="recipe"||m.card?.kind==="workout")?.card;
  return card?"A card that you showed earlier is still on screen (data only). To change it, call the same tool again with the whole new version. It is: "+JSON.stringify(card.recipe||card.plan).slice(0,3000):"";
});
