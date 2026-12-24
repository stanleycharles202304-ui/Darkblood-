// Choosing languages: the button on the sign-in page, the rows in Settings, and the offer to switch the app
// when somebody writes in another language.
import {kit,hooks} from "./kit.js";
import {languages,ownName,known,detect,isRtl,base,SPOKEN} from "./languages.js";
import {setLanguage,chosenLanguage,deviceLanguage,language,onLanguage,t} from "./i18n.js";
import {NAMED,preview,isOnline,voiceFor,fillVoiceSelect,pickVoice,speechLanguage} from "./voices.js";
import "./dictate.js";
import "./translate.js";

// A searchable list. Resolves to a code, "" for the first row, or null when it was closed.
let picker;
export function pickLanguage({title="Language",selected="",first="",only=null}){
  if(!picker){
    picker=kit.dialog({id:"languagePicker",title:"Language",icon:"globe",
      html:`<label class="filter lang-search">${kit.icon("search")}<input type="search" id="languageSearch" placeholder="Search languages" aria-label="Search languages" autocomplete="off" autocapitalize="none" spellcheck="false"></label><div class="lang-list" id="languageList" role="listbox" aria-label="Language"></div>`});
  }
  const list=picker.body.querySelector("#languageList"),input=picker.body.querySelector("#languageSearch"),plain=s=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  picker.el.querySelector("h2").lastChild.data=title;
  const all=languages().filter(l=>!only||only.includes(l.code));
  return new Promise(resolve=>{
    let answer=null;
    const draw=()=>{
      const q=plain(input.value.trim()),here=deviceLanguage();
      // The device's languages come first, then the most spoken ones, then the alphabet.
      const near=[selected,here,"en","es","pt","fr","de","zh","ar","hi"],rank=l=>{const i=near.indexOf(l.code);return i<0?99:i;};
      const rows=all.filter(l=>!q||plain(l.own+" "+l.english+" "+l.code).includes(q)).sort((a,b)=>q?plain(b.own).startsWith(q)-plain(a.own).startsWith(q):rank(a)-rank(b));
      list.innerHTML=(first&&!q?`<button type="button" class="lang-row" role="option" aria-selected="${selected===""}" data-code=""><span><b>${kit.escape(t(first))}</b></span>${selected===""?kit.icon("check"):""}</button>`:"")+
        rows.map(l=>`<button type="button" class="lang-row" role="option" aria-selected="${l.code===selected}" data-code="${l.code}" data-raw><span><b lang="${l.code}" dir="${isRtl(l.code)?"rtl":"ltr"}">${kit.escape(l.own)}</b>${l.own===l.english?"":`<small>${kit.escape(l.english)}</small>`}</span>${l.code===selected?kit.icon("check"):""}</button>`).join("")||`<p class="help">${kit.escape(t("No language found."))}</p>`;
    };
    input.value="";input.oninput=draw;draw();
    input.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();list.querySelector("[data-code]")?.click();}};
    list.onclick=e=>{const row=e.target.closest("[data-code]");if(row){answer=row.dataset.code;picker.close();}};
    picker.el.addEventListener("close",()=>resolve(answer),{once:true});
    picker.open();list.scrollTop=0;
    if(matchMedia("(pointer: coarse)").matches)picker.el.querySelector("[data-close]").focus();else input.focus();
  });
}

// ---------------------------------------------------------------- the language of the app
let note;
function progress(part){
  note||=Object.assign(document.createElement("div"),{className:"lang-progress",role:"status"});
  if(!note.isConnected){note.innerHTML=`<span>${kit.escape(t("Translating the app…"))}</span><i></i>`;document.body.append(note);}
  note.lastElementChild.style.transform="scaleX("+Math.max(.04,part)+")";
  // A dialog that is open covers the page, so the note moves into it.
  (document.querySelector("dialog[open]")||document.body).append(note);
  clearTimeout(note.timer);note.timer=setTimeout(()=>note.remove(),part>=1?700:45000);
}
export async function chooseLanguage(){
  const code=await pickLanguage({title:t("Language"),selected:chosenLanguage(),first:"Same as this device"});
  if(code!==null)await setLanguage(code,progress);
}
const pick=(id,label)=>{
  const b=document.createElement("button");
  b.type="button";b.id=id;b.className="btn lang-pick";b.setAttribute("aria-label",label);
  b.innerHTML=kit.icon("globe")+'<span data-raw></span>'+kit.icon("chevron-right");
  return b;
};
const onSignIn=pick("languageBtn","Language");
onSignIn.onclick=chooseLanguage;
document.querySelector(".access-right")?.append(onSignIn);

const settings=document.getElementById("settings"),head=document.createElement("h3"),group=document.createElement("div");
head.className="section-title";head.textContent="Language";group.className="group";group.id="languageGroup";
group.innerHTML=`<div class="row"><span>App language</span></div><div class="row"><span>I speak<small>Used for the microphone and calls.</small></span></div>`;
const own=pick("languageSetting","App language"),speech=pick("speechSetting","I speak");
group.children[0].append(own);group.children[1].append(speech);
own.onclick=chooseLanguage;
export async function pickSpeech(){
  const code=await pickLanguage({title:t("I speak"),selected:kit.settings.speech,first:"Same as the app",only:SPOKEN});
  if(code!==null){kit.settings.speech=code;labels();kit.persist?.();}
  return code;
}
speech.onclick=pickSpeech;
settings.querySelector(".section-title").before(head,group);

// Anna and Alex under the list of voices: choose and hear them with one tap.
const voice=document.getElementById("voice"),pair=document.createElement("div");
pair.className="voice-pair";pair.setAttribute("role","group");pair.setAttribute("aria-label","Voice");
pair.innerHTML=Object.entries(NAMED).map(([id,name],i)=>`<button type="button" class="voice-card" data-voice="${id}"><span class="voice-face v${i}"><i></i><i></i><i></i></span><span><b data-raw>${name}</b><small>${id==="anna"?"Warm and clear":"Calm and deep"}</small></span>${kit.icon("play")}</button>`).join("");
voice.closest(".row").after(pair);
const online=document.createElement("p");online.className="help voice-note";online.textContent="These natural voices are spoken by Microsoft, so the text is sent there.";pair.after(online);
const mark=(playing="")=>pair.querySelectorAll("button").forEach(b=>{
  b.setAttribute("aria-pressed",String((voice.value||"anna")===b.dataset.voice));b.classList.toggle("playing",b.dataset.voice===playing);
  online.hidden=!isOnline(voiceFor("",{lang:speechLanguage(),setting:voice.value||"anna"}).voice);
});
pair.onclick=e=>{const b=e.target.closest("[data-voice]");if(!b)return;voice.value=b.dataset.voice;pickVoice(voice.value);preview(b.dataset.voice,mark);mark(b.classList.contains("playing")?b.dataset.voice:"");};
voice.addEventListener("change",()=>{pickVoice(voice.value);preview(voice.value,mark);mark();});
settings.addEventListener("close",()=>window.speechSynthesis?.cancel());
function labels(){
  onSignIn.children[1].textContent=own.children[1].textContent=ownName(language());
  speech.children[1].textContent=kit.settings.speech?ownName(kit.settings.speech):t("Same as the app");
}
kit.choices.speech=["",...SPOKEN];
kit.fills.push(()=>{labels();fillVoiceSelect(voice);mark();});
onLanguage(labels);labels();

// "Put the app in French": the AI can do it.
hooks.tools.push(({userMsg})=>/\b(?:language|idioma|langue|sprache|lingua|taal|język|dili?|app|xeroyo|switch|change|put)\b|لغة|भाषा|语言|語言|言語|язык|언어/i.test(userMsg?.content||"")?[{
  name:"change_language",description:"Changes the language of this app's buttons and menus. Only when the user asks for the app itself to be in another language, not when they ask for a translation or an answer in one.",
  parameters:{type:"object",properties:{language:{type:"string",description:"English name of the language, such as French"}},required:["language"]},
  async run({language:wish}){
    const w=String(wish||"").trim().toLowerCase(),all=languages(),found=all.find(l=>[l.english,l.own,l.code].some(n=>n.toLowerCase()===w))||all.find(l=>l.english.toLowerCase().startsWith(w));
    if(!w||!found)return "That language is not in the list. Settings, Language shows all of them.";
    setLanguage(found.code,progress);
    return "Done, the app is in "+found.english+" now. Say so in one short sentence in that language.";
  }}]:[]);

// ---------------------------------------------------------------- "Switch the app to Español?"
const ASKED="xeroyo.languageAsked",asked=()=>{try{return (localStorage.getItem(ASKED)||"").split(",");}catch{return [];}};
const wantsTranslation=/translat|traduc|traduz|tradui|übersetz|vertaal|przetłumacz|çevir|ترجم|अनुवाद|翻译|翻譯|翻訳|번역|перевед|перевод/i;
let last="";
export function noticeLanguage(text){
  if(text.length>1500||text.includes("```")||wantsTranslation.test(text)){last="";return "";}
  const {code,sure}=detect(text);
  if(!sure||!known(code)||base(code)===base(language())){if(code)last="";return "";}
  // One clear sentence, or two shorter messages in a row.
  const enough=text.trim().split(/\s+/).length>=6||/^(?:zh|ja|ko|th)/.test(code)&&text.length>=12||last===code;
  last=code;
  return enough&&!asked().includes(code)?code:"";
}
async function offer(code){
  document.getElementById("languageOffer")?.remove();
  const name=ownName(code),bar=document.createElement("div");
  // In both languages, because either could be the one that is understood.
  const {default:table,LANGS}=await import("./i18n-table.js"),at=LANGS.indexOf(code)+1;
  const say=(en,values={})=>{const row=at&&table.split("\n").find(l=>l.startsWith(en+"|"));return (row?row.split("|")[at]:t(en)===en||code==="en"?en:t(en)).replace("{1}",values[1]||"");};
  bar.id="languageOffer";bar.className="lang-offer";bar.dataset.raw="";bar.setAttribute("role","status");bar.dir=isRtl(code)?"rtl":"ltr";bar.lang=code;
  bar.innerHTML=`${kit.icon("globe")}<p><b>${kit.escape(say("Switch the app to {1}?",{1:name}))}</b><small>${kit.escape(say("You can change it any time in Settings, Language."))}</small></p><button type="button" class="btn btn-primary" data-yes>${kit.escape(say("Yes"))}</button><button type="button" class="btn" data-no>${kit.escape(say("No"))}</button>`;
  try{localStorage.setItem(ASKED,[...new Set([...asked(),code])].filter(Boolean).join());}catch{}
  bar.querySelector("[data-no]").onclick=()=>bar.remove();
  bar.querySelector("[data-yes]").onclick=()=>{bar.remove();setLanguage(code,progress);};
  document.getElementById("composeWrap").prepend(bar);
}
hooks.sending.push(message=>{
  if(message.spoken)return;
  const code=noticeLanguage(message.content||"");
  // After the message is on the screen, so that nothing jumps while it is sent.
  if(code)setTimeout(()=>offer(code).catch(()=>{}),900);
});
hooks.stop.push(()=>document.getElementById("languageOffer")?.remove());
