// Everything under a message: copy, read, rate, try again, and the menu with explain, translate, compare and more.
import {kit,hooks} from "./kit.js";
import {menu,askText} from "./menu.js";
import {splitNext} from "./markdown.js";
import {askSmart,condense} from "./brain.js";
const esc=kit.escape,icon=kit.icon,t=text=>kit.t?.(text)??text; // In the language of the app, for text that is sent or kept.
const button=(act,name,title,on)=>`<button type="button" class="icon-btn${on?" on":""}" data-act="${act}" title="${title}" aria-label="${title}"${on===undefined?"":` aria-pressed="${!!on}"`}>${icon(name)}</button>`;
const edits=new WeakMap(); // The conversation as it was before a message was edited, until the app is closed.
export function actionRow(m){
  if(m.role==="user")return `<div class="msg-actions">${edits.has(m)?button("undo-edit","undo-2","Undo edit"):""}${button("copy-msg","copy","Copy")}${button("edit","pen-line","Edit message")}</div>`;
  const text=m.image?button("download-img","download","Download picture"):button("copy-msg","copy","Copy")+button("speak","volume-2","Read aloud");
  return `<div class="msg-actions">${text}${m.failed||m.care?"":button("good","thumbs-up","Good answer",m.rating==="good")+button("bad","thumbs-down","Bad answer",m.rating==="bad")}${button("regen","refresh-cw","Try again")}${button("more","more","More")}</div>`;
}

hooks.instructions.push(({code,spoken,userMsg})=>code||spoken||userMsg?.spoken?"":"When a process, a plan or who-talks-to-whom is clearer as a picture, you can add one small diagram in a ```mermaid block (only flowchart or sequenceDiagram, short labels).");

// ---------------------------------------------------------------- next questions
hooks.instructions.push(({userMsg,code,spoken})=>code||spoken||!userMsg||userMsg.danger||userMsg.spoken?"":
  "Finish every answer that explains, advises, tells or lists something, also when it is short or simple, with one extra last line: <next>first|second|third</next>. It holds three short things the user may want to ask or tell you next, in the user's language and in their words, each under 60 characters. The app turns that line into buttons, so never mention it. Only after greetings, thanks and small talk, leave it out.");
hooks.finishing.push((reply,{userMsg})=>{
  if(!reply.content)return;
  const {text,next}=splitNext(reply.content);
  reply.content=text;
  if(reply.partial)reply.partial=splitNext(reply.partial).text;
  if(reply.failed||reply.care||userMsg.spoken)return;
  if(next.length&&text.length>30)reply.next=next;
  else if(userMsg.code&&/```/.test(text))reply.next=["Explain how it works","Make it look even better","Add something new to it"].map(t);
});
hooks.message.push((el,m,index)=>{
  if(m.role!=="assistant"||!m.next?.length||m.care||index!==kit.current()?.messages.length-1)return;
  const row=document.createElement("div");row.className="next";
  for(const q of m.next.slice(0,3)){
    const b=document.createElement("button");b.type="button";b.dataset.act="next";b.dir="auto";b.dataset.raw="";b.textContent=String(q);row.append(b);
  }
  el.querySelector(".body").append(row);
});
hooks.acts.next=(m,{button})=>kit.send(button.textContent,{aside:true});

// ---------------------------------------------------------------- the menu
const about=(m,text,extra={})=>{
  if(kit.busy())return kit.toast("Finish or stop the response first.");
  kit.send(text,{aside:true,about:m.time,picture:false,...extra});
};
hooks.instructions.push(({chat,userMsg})=>{
  const at=userMsg?.about?chat.messages.findIndex(m=>m.role==="assistant"&&m.time===userMsg.about):-1;
  if(at<0||chat.messages[at+1]===userMsg)return "";
  return "The user's last message is about this earlier answer of yours, not about the latest one:\n"+(chat.messages[at].content||"").slice(0,8000);
});
const LANGUAGES=["English","Spanish","French","German","Italian","Portuguese","Dutch","Arabic","Hindi","Chinese","Japanese","Korean","Turkish","Polish","Russian","Ukrainian","Haitian Creole"];
function translate(m,at){
  const last=kit.state().data?.translate,go=name=>{kit.data("translate","");kit.state().data.translate=name;about(m,"Translate your answer to "+name+".",{code:false});};
  menu(at,[...new Set([last,...LANGUAGES].filter(Boolean))].map(name=>({icon:"languages",title:name,on:name===last,run:()=>go(name)})).concat(
    {icon:"plus",title:"Another language",run:async()=>{const name=await askText({title:"Translate",label:"Which language?",yes:"Translate",max:40});if(name)go(name);}}),{label:"Translate to"});
}
hooks.acts.more=(m,{button:at,chat,index})=>{
  const text=m.content&&!m.image,items=[];
  if(text)items.push({id:"simple",icon:"baby",title:"Explain like I’m five",run:()=>about(m,t("Explain that like I’m five."),{code:false})},
    {id:"translate",icon:"languages",title:"Translate",run:()=>translate(m,at)},
    {id:"shorter",icon:"minimize-2",title:"Make it shorter",run:()=>about(m,t("Make that answer shorter."))},
    {id:"longer",icon:"maximize-2",title:"Make it longer",run:()=>about(m,t("Make that answer longer, with more detail."))},
    {id:"summary",icon:"text-quote",title:"Summarise",run:()=>about(m,t("Summarise that in a few short points."),{code:false})},"line");
  if(text&&!m.failed&&!m.care&&!m.calculated&&chat.messages[index-1]?.role==="user")items.push({id:"compare",icon:"columns-2",title:"Compare with a second answer",run:()=>compare(chat,m,index)});
  items.push({id:"branch",icon:"git-branch",title:"Continue in a new chat",run:()=>branch(chat,index)},
    {id:"share",icon:"share-2",title:"Share",run:()=>kit.shareChat(chat.id,index)});
  menu(at,items,{label:"More for this answer"});
};
function branch(chat,index){
  if(kit.busy())return kit.toast("Finish or stop the response first.");
  const copy={...structuredClone({...chat,messages:chat.messages.slice(0,index+1)}),id:kit.uid(),title:("Branch · "+chat.title.replace(/^Branch · /,"")).slice(0,70),updated:Date.now()};
  delete copy.pinned;kit.addChat(copy);kit.toast("This is a copy. The first chat stays as it is.");
}

// ---------------------------------------------------------------- edit an earlier message
let editing=null;
hooks.sending.push(async m=>{if(editing){edits.set(m,editing);editing=null;}});
hooks.acts.edit=(m,{el,chat,index})=>{
  if(kit.busy())return kit.toast("Stop the response first.");
  const bubble=el.querySelector(".bubble"),actions=el.querySelector(".msg-actions"),form=document.createElement("form");
  form.className="edit";form.innerHTML='<textarea aria-label="Edit your message" maxlength="1000000"></textarea><div><button type="button" class="btn">Cancel</button><button class="btn btn-primary">Send</button></div>';
  const box=form.firstChild,grow=()=>{box.style.height="auto";box.style.height=Math.min(box.scrollHeight+2,360)+"px";};
  const cancel=()=>{form.replaceWith(bubble);actions.hidden=false;};
  box.value=m.content;box.oninput=grow;bubble.replaceWith(form);actions.hidden=true;grow();box.focus();box.setSelectionRange(box.value.length,box.value.length);
  form.querySelector("[type=button]").onclick=cancel;
  box.onkeydown=e=>{
    if(e.key==="Escape"){e.stopPropagation();cancel();}
    if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&!matchMedia("(pointer: coarse)").matches){e.preventDefault();form.requestSubmit();}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const text=box.value.trim();
    if(!text||text===m.content.trim())return cancel();
    if(kit.busy()||kit.current()!==chat||chat.messages[index]!==m)return cancel();
    const {role,content,time,code,picture,spoken,about,danger,memorized,copy,build,change,...keep}=m,old={chat:chat.id,title:chat.title,index,tail:chat.messages.splice(index)};
    editing=old;
    const sent=kit.send(text,{...keep,aside:true});old.sent=sent;
    if(old.tail.length>1)kit.toast("Edited. The answers after it were replaced.",9000,{label:"Undo",run:()=>undo(old)});
    await sent;
    if(editing===old){editing=null;chat.messages.push(...old.tail);kit.renderAll();} // It was not sent.
  };
};
async function undo(old){
  if(kit.busy()){kit.stop();await old.sent;}
  const chat=kit.chats().find(c=>c.id===old.chat);
  if(!chat||kit.busy())return;
  const title=chat.title,gone=chat.messages.splice(old.index,Infinity,...old.tail);
  const show=()=>{chat.updated=Date.now();kit.saveChats();kit.renderAll();};
  chat.title=old.title;show();
  // What was written after the edit is not lost by a tap.
  kit.toast("Your first message is back.",9000,gone.length>2?{label:"Undo",run(){
    if(kit.busy()||!kit.chats().includes(chat)||chat.messages[old.index]!==old.tail[0])return;
    chat.messages.splice(old.index,Infinity,...gone);chat.title=title;show();
  }}:undefined);
}
hooks.acts["undo-edit"]=m=>undo(edits.get(m));

// ---------------------------------------------------------------- good and bad answers
// What people say about answers becomes a short list of wishes that goes along with every message.
const taste=()=>kit.data("taste",[]);
const count=text=>kit.plainText(text).split(/\s+/).length;
const CHIPS={
  bad:[["length","Too long","Keep answers shorter: say what matters and stop."],["length","Too short","Give more detail and examples."],["words","Hard to understand","Use simple words and explain every difficult term."],
    ["aim","Not what I asked","Do exactly what was asked, nothing else."],["facts","Something was wrong","Check facts, names and numbers twice, and say so when you are not sure."],["tone","Wrong tone","Sound more natural and friendly, less like a textbook."]],
  good:[["length","Good length",m=>"About "+Math.max(10,Math.round(count(m.content)/10)*10)+" words was a good length for a question like “"+m.asked+"”."],["words","Easy to understand","Keep explaining in clear, simple words."],
    ["layout","Nice layout",m=>/^\s*(?:[-*]|\d+\.) /m.test(m.content)?"Keep using headings and lists to order longer answers.":"Keep writing in short paragraphs without many lists."],["examples","Good examples","Keep giving concrete examples."],["tone","Nice tone","Keep the tone of the answers I liked: natural and friendly."]]
};
function learn(key,text,good){
  const list=taste(),at=list.findIndex(t=>t.key===key);
  if(at>=0)list.splice(at,1);
  list.unshift({key,text:text.slice(0,300),good,time:Date.now()});
  // Only the newest examples of liked and disliked answers count.
  for(const kind of [true,false])list.filter(t=>t.key.startsWith("answer:")&&t.good===kind).slice(3).forEach(t=>list.splice(list.indexOf(t),1));
  list.splice(20);kit.persist();
}
const forget=key=>{const list=taste(),at=list.findIndex(t=>t.key===key);if(at>=0){list.splice(at,1);kit.persist();}};
function rate(kind,m,{el,chat,index}){
  const key="answer:"+m.time,asked=(chat.messages[index-1]?.content||"").replace(/\s+/g," ").trim().replace(/[.!?]+$/,"").slice(0,60);
  el.querySelector(".rate")?.remove();
  if(m.rating===kind){delete m.rating;forget(key);}
  else{
    m.rating=kind;
    const words=count(m.content||""),shape=/```/.test(m.content)?"with code":/^\s*(?:[-*]|\d+\.) /m.test(m.content)?"with a list":"in plain paragraphs";
    if(m.image)forget(key);else learn(key,`${kind==="good"?"Liked":"Did not like"} an answer of about ${words} words ${shape} to “${asked}”.`,kind==="good");
    if(!m.image){
      const box=document.createElement("div");box.className="rate";
      box.innerHTML=`<p>${kind==="good"?"Thanks! What was good about it?":"Thanks. What should be better?"}</p><div>${CHIPS[kind].map((c,i)=>`<button type="button" class="chip" data-n="${i}" aria-pressed="false">${c[1]}</button>`).join("")}</div><form><input maxlength="200" aria-label="In your own words" placeholder="Or say it in your own words"><button class="btn">Save</button></form>`;
      box.onclick=e=>{
        const b=e.target.closest("[data-n]");if(!b)return;
        const [k,,text]=CHIPS[kind][+b.dataset.n],on=b.getAttribute("aria-pressed")!=="true";
        for(const other of box.querySelectorAll("[data-n]"))if(CHIPS[kind][+other.dataset.n][0]===k)other.setAttribute("aria-pressed","false");
        b.setAttribute("aria-pressed",String(on));
        if(on)learn(k,typeof text==="function"?text({content:m.content,asked}):text,kind==="good");else forget(k);
      };
      box.querySelector("form").onsubmit=e=>{
        e.preventDefault();const text=box.querySelector("input").value.trim();
        if(text)learn("own:"+Date.now(),text,kind==="good");
        box.remove();kit.toast("Saved. Xeroyo uses this from now on. You can change it in Settings.");
      };
      el.querySelector(".msg-actions").after(box);
      box.scrollIntoView({block:"nearest",behavior:"smooth"});
    }
  }
  for(const k of ["good","bad"]){const b=el.querySelector(`[data-act="${k}"]`);b.classList.toggle("on",m.rating===k);b.setAttribute("aria-pressed",String(m.rating===k));}
  kit.persist();
}
hooks.acts.good=(m,at)=>rate("good",m,at);hooks.acts.bad=(m,at)=>rate("bad",m,at);
hooks.instructions.push(()=>{
  const list=(kit.state().data?.taste||[]).filter(t=>typeof t?.text==="string").slice(0,20);
  return list.length?"What the user said about your earlier answers. Let it shape how you answer, unless this message asks for something else:\n"+list.map(t=>"- "+t.text).join("\n"):"";
});
{
  const box=document.createElement("div");box.className="group taste";
  const title=document.createElement("h3");title.className="section-title";title.textContent="Learned from your ratings";
  const fill=()=>{
    const list=taste();
    box.innerHTML=list.length?list.map((t,i)=>`<div class="row"><span dir="auto">${esc(t.text)}</span><button type="button" class="icon-btn" data-n="${i}" aria-label="Remove: ${esc(t.text)}">${icon("x")}</button></div>`).join(""):'<p class="help">Tap the thumbs under an answer. What you say there appears here, and Xeroyo follows it.</p>';
  };
  box.onclick=e=>{const b=e.target.closest("[data-n]");if(b){taste().splice(+b.dataset.n,1);kit.persist();fill();}};
  document.querySelector("#settings .group").after(title,box);kit.fills.push(fill);
}

// ---------------------------------------------------------------- two answers side by side
let view=null;
function compare(chat,m,index){
  if(kit.busy())return kit.toast("Finish or stop the response first.");
  view?.el.remove();
  const stop=new AbortController(),asked=chat.messages[index-1];
  const d=view=kit.dialog({id:"compare",title:"Which answer is better?",icon:"columns-2",wide:true,html:'<div class="versus">'+["First","Second"].map((n,i)=>`<section aria-label="${n} answer"><div class="md" dir="auto" tabindex="0"></div><button type="button" class="btn" data-keep="${i}"${i?" disabled":""}>Keep the ${n.toLowerCase()} answer</button></section>`).join("")+"</div>"});
  const [one,two]=d.body.querySelectorAll(".md");let text="",frame=0;
  const show=(el,t)=>{el.innerHTML=kit.renderMarkdown(t);el.querySelectorAll(".code-head button").forEach(b=>b.remove());};
  const draw=()=>{frame=0;show(two,text);};
  show(one,m.content);two.innerHTML='<span class="typing"><i></i><i></i><i></i></span>';
  d.el.addEventListener("close",()=>stop.abort(),{once:true});d.open();
  const keep=d.body.querySelector('[data-keep="1"]');
  (async()=>{
    try{
      const talk=kit.prepare(chat,asked,chat.messages.slice(0,index));
      talk[0].content+="\n\nThe user already has the answer below and wants to compare it with a second one. Write an answer that is just as correct but clearly different: another angle, order, length or style. Don't mention the first one.\n---\n"+m.content.slice(0,m.sources?.length?12000:4000)+(m.sources?.length?"\n---\nThe facts in it were looked up on the web and are newer than what you know, so rely on them.":"");
      await condense(talk.at(-1),{ask:asked.content,signal:stop.signal,step:()=>()=>{}});
      for await(const piece of askSmart(talk,{signal:stop.signal,code:!!asked.code,vision:talk.some(t=>Array.isArray(t.content)),onRestart(){text="";}})){text+=piece;frame||=setTimeout(draw,text.length>8000?250:60);}
      text=splitNext(text).text;clearTimeout(frame);draw();keep.disabled=!text;
    }catch(e){clearTimeout(frame);if(!stop.signal.aborted)two.textContent=e.message||"That didn’t work. Close this and try again.";}
  })();
  d.body.onclick=e=>{
    const b=e.target.closest("[data-keep]");if(!b)return;
    const second=b.dataset.keep==="1",a=count(m.content),z=count(text);
    if(text&&!keep.disabled&&(a>z*1.6||z>a*1.6))learn("length",(second?z:a)<(second?a:z)?"Of two answers I picked the shorter one.":"Of two answers I picked the longer, more complete one.",true);
    if(second){
      const old={content:m.content,sources:m.sources,next:m.next};
      m.content=text;delete m.sources;delete m.rating;chat.updated=Date.now();kit.saveChats();kit.renderThread();
      kit.toast("The second answer is in the chat now.",9000,{label:"Undo",run(){Object.assign(m,old);for(const k of ["sources","next"])if(!m[k])delete m[k];kit.saveChats();kit.renderThread();}});
    }
    d.close();
  };
}

// ---------------------------------------------------------------- code blocks
const thread=kit.$("thread");
kit.setting({section:"Answers",key:"wrapCode",value:false,label:"Wrap long lines of code",help:"Or use the button above any code.",changed:on=>thread.classList.toggle("wrap-code",on)});
hooks.acts.wrap=()=>{kit.settings.wrapCode=!kit.settings.wrapCode;thread.classList.toggle("wrap-code",kit.settings.wrapCode);kit.persist();};
hooks.acts.source=(m,{button})=>button.closest(".code-block").classList.toggle("show-source");
hooks.start.push(()=>thread.classList.toggle("wrap-code",kit.settings.wrapCode));
