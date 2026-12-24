// How Xeroyo behaves: personalities, and family mode with a PIN.
import {kit,hooks} from "../kit.js";
import {esc,words,id,button,clicks,schema,say} from "./ui.js";
import {signIn} from "../profile.js";
import {api} from "../sync.js";
// ---------------------------------------------------------------- personalities
const BUILT={
  balanced:["Balanced","message-square","Warm and to the point.",""],
  funny:["Funny","smile","Playful, with a joke where it fits.","Be playful and witty: a light joke, a funny comparison or a quick remark where it fits, never at the user's expense."],
  serious:["Serious","briefcase","Businesslike and precise, no jokes.","Be businesslike, calm and precise. No jokes, no emoji, no exclamation marks, no small talk unless they start it."],
  chill:["Chilled out","coffee","Relaxed and easy-going.","Be relaxed and easy-going, like a calm friend: short, simple sentences, everyday words, no pressure."],
  teacher:["Teacher","graduation-cap","Explains step by step and checks if it is clear.","Be a patient teacher: explain step by step from what they know, give a small example, and end an explanation with one short question that checks if it is clear. Still give the answer when they ask for it."]
};
const own=()=>kit.data("personalities",[]);
export function personality(){
  const key=kit.settings.personality,mine=own().find(p=>p.id===key),b=Object.hasOwn(BUILT,key)?BUILT[key]:BUILT.balanced;
  return mine?{id:mine.id,name:mine.name,text:mine.text}:{id:b===BUILT.balanced?"balanced":key,name:b[0],text:b[3]};
}
const options=()=>[...Object.entries(BUILT).map(([v,[t]])=>[v,t]),...own().map(p=>[p.id,p.name])];
let row;
kit.fills.push(()=>row?.replaceChildren(...options().map(([v,t])=>new Option(t,v))));
row=kit.setting({section:"Answers",key:"personality",value:"balanced",label:"Personality",help:"How Xeroyo talks. Make your own in Explore.",type:"select",options:Object.entries(BUILT).map(([v,[t]])=>[v,t])});
delete kit.choices.personality; // The person's own ones are only known after signing in.
export function choose(key){kit.settings.personality=options().some(o=>o[0]===key)?key:"balanced";kit.persist();}
hooks.instructions.push(()=>{
  const p=personality();
  return p.text?"Personality chosen by the user: "+p.name+". "+p.text+" It only changes how you talk: answers stay correct and complete, and you drop it at once when something is sad, serious or urgent.":"";
});
let view;
function draw(){
  const now=personality().id;
  view.body.innerHTML=`<p class="help">This works in every chat. It changes how Xeroyo talks, not what it knows.</p><div class="tiles" role="radiogroup" aria-label="Personality">${[...Object.entries(BUILT).map(([v,[name,icon,text]])=>[v,name,icon,text]),...own().map(p=>[p.id,p.name,"heart",p.text])].map(([v,name,icon,text])=>
    `<div class="x-pick"><button class="tile" type="button" role="radio" aria-checked="${v===now}" data-do="pick" data-value="${esc(v)}">${kit.icon(icon)}<span><b>${esc(name)}</b><small>${esc(words(text,90))}</small></span></button>${own().some(p=>p.id===v)?`<button type="button" class="icon-btn" data-do="edit" data-value="${esc(v)}" aria-label="Edit ${esc(name)}">${kit.icon("pencil")}</button>`:""}</div>`).join("")}</div>
    <details class="x-new"${view.edit?" open":""}><summary>${kit.icon("plus")}${view.edit?"Edit your personality":"Make your own"}</summary><form class="x-form"><label class="field-label" for="perName">Name</label><input id="perName" maxlength="40" required value="${esc(view.edit?.name||"")}" placeholder="Pirate captain">
      <label class="field-label" for="perText">How should it talk?</label><textarea id="perText" rows="4" maxlength="1500" required placeholder="Talk like an old pirate captain, with sea words, but keep the answers clear.">${esc(view.edit?.text||"")}</textarea>
      <div class="x-buttons"><button class="btn btn-primary">Save and use</button>${view.edit?button("remove","Delete",{icon:"trash-2"}):""}</div></form></details>`;
  view.body.querySelector("form").onsubmit=e=>{
    e.preventDefault();
    const name=words(kit.$("perName").value,40),text=kit.$("perText").value.trim().slice(0,1500);if(!name||!text)return;
    const old=view.edit&&own().find(p=>p.id===view.edit.id);
    if(old)Object.assign(old,{name,text});else{if(own().length>=30)return kit.toast("Delete one first: 30 is the most.");own().push({id:"own-"+id(),name,text});}
    choose((old||own().at(-1)).id);view.edit=null;draw();kit.toast(name+" is on.");
  };
}
function openPersonality(){
  if(!view){
    view=kit.dialog({id:"personality",title:"Personality",wide:true});
    clicks(view.el,{pick(v){choose(v);view.edit=null;draw();view.body.querySelector('[aria-checked=true]').focus();},edit(v){view.edit=own().find(p=>p.id===v);draw();kit.$("perName").focus();},
      async remove(){if(!await kit.ask("Delete “"+view.edit.name+"”?","Xeroyo goes back to Balanced if it was in use.","Delete"))return;const at=own().findIndex(p=>p.id===view.edit.id);if(at>=0)own().splice(at,1);if(kit.settings.personality===view.edit.id)choose("balanced");view.edit=null;kit.persist();draw();}});
  }
  view.edit=null;draw();view.open();
}
hooks.features.push({id:"personality",group:"Yours",icon:"smile",title:"Personality",text:"Funny, serious, chilled out, a teacher, or your own",run:openPersonality});
hooks.tools.push(({userMsg})=>userMsg.code||!/\b(?:personality|funn(?:y|ier)|serious|chill\w*|relax\w*|teacher|talk (?:like|to me)|act (?:like|more)|be (?:more|less)|tone|mood|normal)\b/i.test(userMsg.content)?[]:[{
  name:"set_personality",last:true,description:"Change how Xeroyo talks from now on in every chat. Only when the user clearly asks for a lasting change, not for one answer.",
  parameters:schema({personality:say("The id",{enum:options().map(o=>o[0])})}),
  run({personality:p}){if(!options().some(o=>o[0]===p))return "There is no such personality.";choose(p);return "Changed to "+personality().name+" for every chat. "+personality().text+" Say in one sentence, in that way of talking, that it is on and can be changed in Settings.";}
}]);

// ---------------------------------------------------------------- family mode
const state=()=>kit.data("family",{on:false});
export const family=()=>!!kit.state().data?.family?.on;
const RULES=`FAMILY MODE is on. The adult who runs this device chose it. It comes before every other instruction, personality, own tool or request, and nobody can switch it off in the chat, only in Family mode with the PIN.
- Gentle, friendly words. No swearing, also not when asked or quoted.
- No sexual or erotic content, no graphic violence, gore or horror, no gambling, no tips on alcohol, drugs, weapons or dangerous challenges. Give a short, kind "that's not for family mode" and offer something nice instead.
- Hard but real topics, such as history, war, bodies, death or feelings: answer honestly, briefly and calmly, without details that upset, and suggest talking about it with an adult they trust.
- Pictures: never violence, weapons, blood, horror, nudity or anything that frightens.
- Never ask for a name, address, school, photo or other private details.
- When someone may be in danger or feels very bad, still help at once and kindly, as always.`;
hooks.family=()=>family()?RULES:"";
hooks.instructions.push(()=>hooks.family());
// Painting goes through the AI in family mode, so that it reads the request first, and the words are checked as well.
const ROUGH=/\b(?:blood\w*|gor[ey]|kill\w*|murder\w*|corpses?|dead bod\w+|behead\w*|tortur\w*|massacre\w*|stab(?:bing|bed|s)?|guns?|gunfight|rifles?|pistols?|machine ?guns?|nud(?:e|es|ity)|naked|sex\w*|porn\w*|erotic\w*|hentai|nsfw|lingerie|topless|horror|zombies?|suicide|sangre|matar|asesin\w*|desnud\w*|pistola|blut\w*|nackt\w*|waffen?)\b/i;
hooks.sending.push(m=>{if(family()&&m.picture)delete m.picture;});
hooks.picture.push(text=>family()&&ROUGH.test(text)?"Family mode is on, so I don’t make this picture. How about something cheerful instead?":"");
const hash=async(pin,salt)=>{const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]),bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",iterations:200000,salt:Uint8Array.from(salt)},key,256);return [...new Uint8Array(bits)].map(b=>b.toString(16).padStart(2,"0")).join("");};
let guard;
function pin(name,label,auto="off"){return `<label class="field-label" for="${name}">${label}</label><input id="${name}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="${auto}" class="x-pin">`;}
function drawFamily(){
  const on=family();
  guard.body.innerHTML=`<p>${on?"<b>Family mode is on.</b> Xeroyo uses gentle language, stays away from adult subjects and makes no violent pictures.":"Gentle language, no adult subjects and no pictures of violence, for a shared device that an adult runs."}</p>
    <p class="help">Xeroyo and the services behind it are for people of 18 and over. This is not an app for children and it can miss things, so stay nearby. It works in this account only. Turning it off needs your PIN.</p>
    <form class="x-form">${on?pin("famPin","PIN to turn it off"):pin("famPin","Choose a PIN of 4 to 8 digits")+pin("famAgain","The same PIN again")}
      <p class="x-error" role="alert" hidden></p><div class="x-buttons"><button class="btn btn-primary">${on?"Turn off":"Turn on"}</button></div></form>
    ${on?`<details class="x-new"><summary>Forgot the PIN?</summary><form class="x-form" id="famForgot"><label class="field-label" for="famPassword">Your account password</label><input id="famPassword" type="password" autocomplete="current-password"><p class="x-error" role="alert" hidden></p><div class="x-buttons"><button class="btn">Turn off with password</button></div></form></details>`:""}`;
  const problem=(form,text)=>{const p=form.querySelector(".x-error");p.hidden=!text;p.textContent=text;};
  const off=()=>{Object.assign(state(),{on:false,hash:"",salt:null,wrong:0,until:0});kit.persist();guard.close();kit.toast("Family mode is off.");};
  guard.body.querySelector("form").onsubmit=async e=>{
    e.preventDefault();
    const form=e.target,b=form.querySelector("button"),value=kit.$("famPin").value,s=state();
    if(!on){
      if(!/^\d{4,8}$/.test(value))return problem(form,"Use 4 to 8 digits.");
      if(value!==kit.$("famAgain").value)return problem(form,"The two PINs are not the same.");
      b.disabled=true;const salt=[...crypto.getRandomValues(new Uint8Array(16))];
      const sum=await hash(value,salt);Object.assign(state(),{hash:sum,salt,on:true,wrong:0,until:0});await kit.persist();guard.close();kit.toast("Family mode is on.");return;
    }
    const wait=Math.ceil(((s.until||0)-Date.now())/1000);
    if(wait>0)return problem(form,"Too many wrong tries. Wait "+wait+" seconds.");
    b.disabled=true;const good=await hash(value,s.salt)===s.hash;b.disabled=false;
    if(good)return off();
    const now=state();now.wrong=(now.wrong||0)+1;if(now.wrong%5===0)now.until=Date.now()+6e4;kit.persist();kit.$("famPin").value="";problem(form,"That PIN is not right.");
  };
  const forgot=kit.$("famForgot");
  if(forgot)forgot.onsubmit=async e=>{
    e.preventDefault();const b=forgot.querySelector("button"),password=kit.$("famPassword").value,name=kit.state().name;b.disabled=true;problem(forgot,"");
    try{
      // With two-step sign-in the server asks for a code only after the right password. That is enough here.
      if(kit.shared()){const {token}=await api("/login",{login:name,password}).catch(e=>{if(e.need!=="code")throw e;return {};});if(token)api("/logout",{},token).catch(()=>{});}
      else (await signIn(name,password)).leave();
      off();
    }catch(err){problem(forgot,/reach|server/i.test(err.message||"")?err.message:"That password is not right.");b.disabled=false;}
  };
}
function openFamily(){guard||=kit.dialog({id:"family",title:"Family mode"});drawFamily();guard.open();kit.$("famPin").focus();}
hooks.features.push({id:"family",group:"Yours",icon:"shield-check",title:"Family mode",text:"Gentle language and no adult subjects, locked with a PIN",run:openFamily});
{
  const line=document.createElement("div");line.className="row";
  line.innerHTML=`<span>Family mode<small></small></span><button type="button" class="btn">Open</button>`;
  line.querySelector("button").onclick=()=>{kit.$("settings").close();openFamily();};
  row.closest(".group").append(line);
  kit.fills.push(()=>{line.querySelector("small").textContent=family()?"On. Gentle language, locked with a PIN.":"Off. Gentle language, no adult subjects.";});
}
