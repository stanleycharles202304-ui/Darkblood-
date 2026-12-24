// Quick help for new people: five steps, offered once on the home screen and always in Explore.
import {kit,hooks} from "../kit.js";
import {esc} from "./ui.js";
const STEPS=[
  ["start-ideas.webp","Just type what you want","There are no modes to choose. Ask a question, chat, get help with homework or say what you need, in your own language."],
  ["start-picture.webp","Pictures and files","Say “make a picture of…” to get one. Use the + button to send your own photos and files and ask about them."],
  ["start-code.webp","It builds things","Ask for a game, an app or a website. Xeroyo writes it and tests it, and you open it with the Run button above the code."],
  ["sunset.webp","Talk to it","The microphone types what you say. The button with the sound waves starts a real conversation by voice."],
  ["lake.webp","More in Explore","Quizzes, chess, reminders, recipes, a daily briefing and your own tools are in Explore, in the sidebar. On a phone, the button at the top left opens it."]
];
let view,at=0;
const data=()=>kit.data("home",{city:"",tipClosed:"",briefing:null});
export const tourWaiting=()=>data().tour==="wait"&&kit.chats().filter(c=>c.messages.length).length<3;
export function tourDone(){if(data().tour!=="done"){data().tour="done";kit.persist();}}
hooks.start.unshift(()=>{data().tour||=kit.chats().some(c=>c.messages.length)?"done":"wait";});
function draw(){
  const [picture,title,text]=STEPS[at],last=at===STEPS.length-1;
  view.body.innerHTML=`<div class="x-tour"><img src="icons/${picture}" alt=""><p class="x-step">Step ${at+1} of ${STEPS.length}</p><h3 tabindex="-1">${esc(title)}</h3><p>${esc(text)}</p>
    <div class="x-dots" aria-hidden="true">${STEPS.map((_,i)=>`<i class="${i===at?"on":""}"></i>`).join("")}</div>
    <div class="x-buttons">${at?'<button type="button" class="btn btn-ghost" data-go="-1">Back</button>':'<button type="button" class="btn btn-ghost" data-go="skip">Skip</button>'}<span class="grow"></span><button type="button" class="btn btn-primary" data-go="1">${last?"Start":"Next"}</button></div></div>`;
  view.body.querySelector("h3").focus({preventScroll:true});
}
export function openTour(){
  view||=kit.dialog({id:"tour",title:"How Xeroyo works"});
  view.body.onclick=e=>{
    const go=e.target.closest("[data-go]")?.dataset.go;if(!go)return;
    if(go==="skip"||go==="1"&&at===STEPS.length-1){view.close();if(!matchMedia("(pointer: coarse)").matches)kit.$("input").focus();return;}
    at+=+go;draw();
  };
  at=0;tourDone();view.open();draw();
}
hooks.features.push({id:"tour",group:"Yours",icon:"compass",title:"Quick tour",text:"How Xeroyo works, in five short steps",run:openTour});
