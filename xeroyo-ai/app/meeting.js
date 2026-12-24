// Meeting notes: records with the microphone or takes a recording, writes down what is said while it goes on,
// and then has the chat turn it into a summary, decisions and tasks.
import {kit,hooks} from "./kit.js";
import {liveBar} from "./screen.js";
import {hear,RATE} from "./media.js";
const clock=s=>{s=Math.floor(s);return (s>=3600?Math.floor(s/3600)+":":"")+String(Math.floor(s%3600/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");};
const ASK="Make meeting notes from this. Start with a summary in a few sentences. Then the decisions, the tasks as a table (what, who, by when) and the open questions. Only write what was really said, and mark what is unclear.";
const PIECE=40;
let run=null;
const saved=()=>kit.data("meeting",{});
// Sound from the microphone in 20 ms parts, made smaller to 16 kHz.
class Reducer{
  constructor(rate){this.step=rate/RATE;this.at=0;this.sum=0;this.n=0;}
  add(part){
    const out=[];
    for(const v of part){this.sum+=v;this.n++;this.at++;if(this.at>=this.step){out.push(this.sum/this.n);this.at-=this.step;this.sum=this.n=0;}}
    return out;
  }
}
async function begin(){
  const audio=new AudioContext();audio.resume().catch(()=>{}); // needs the tap that got us here
  let stream;
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw new DOMException("","NotFoundError");
    // The voices of the others come from further away, so nothing is filtered out as echo.
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:true,autoGainControl:true,channelCount:1}});
    await audio.audioWorklet.addModule(new URL("call-mic.js",import.meta.url).href);
  }catch(e){
    stream?.getTracks().forEach(t=>t.stop());audio.close().catch(()=>{});
    return kit.toast({NotAllowedError:kit.ios?"Xeroyo can’t use the microphone. Allow it in iPhone Settings, under Xeroyo.":"Xeroyo can’t use the microphone. Allow it in Windows Settings, Privacy & security, Microphone.",NotFoundError:"No microphone was found.",NotReadableError:"Another app is using the microphone."}[e.name]||"The microphone couldn’t start.",7000);
  }
  const r=run={audio,stream,stop:new AbortController(),lines:[],part:[],length:0,at:0,quiet:0,level:0,paused:false,queue:Promise.resolve(),waiting:0,failed:0,began:Date.now()};
  const reduce=new Reducer(audio.sampleRate),node=new AudioWorkletNode(audio,"xeroyo-mic"),source=audio.createMediaStreamSource(stream);
  source.connect(node);node.connect(audio.destination);
  r.bar=liveBar("meetingBar",{icon:"mic",label:"Recording"});r.bar.el.classList.add("recording");
  r.pause=r.bar.button("Pause",()=>{if(held(r))return audio.resume().catch(()=>{});r.paused=!r.paused;stream.getAudioTracks().forEach(t=>t.enabled=!r.paused);if(r.paused)cut(r);r.bar.el.classList.toggle("paused",r.paused);show(r);});
  r.bar.button("Finish",()=>finish(r),"btn-primary");
  r.bar.button("Discard",async()=>{if(await kit.ask("Discard this recording?","What was written down so far is deleted.","Discard")){end(r);forget();}},"btn-ghost");
  node.port.onmessage=e=>{
    if(run!==r||r.paused||r.finishing)return;
    let sum=0;for(const v of e.data)sum+=v*v;
    const level=Math.sqrt(sum/e.data.length);r.level=Math.max(level,r.level*.9);
    r.quiet=level<.012?r.quiet+1:0;
    const small=reduce.add(e.data);r.part.push(small);r.length+=small.length;
    // Cut in a pause of speech, or at the latest after a minute.
    if(r.length>PIECE*RATE&&r.quiet>15||r.length>60*RATE)cut(r);
  };
  stream.getAudioTracks()[0].onended=()=>{if(run===r&&!r.finishing){kit.toast("The microphone was disconnected. Xeroyo wrote down what it heard until then.",7000);finish(r);}};
  r.timer=setInterval(()=>show(r),500);
  r.wake=()=>{if(document.visibilityState==="visible")navigator.wakeLock?.request("screen").then(l=>{r.lock?.release().catch(()=>{});if(run===r)r.lock=l;else l.release();}).catch(()=>{});if(audio.state!=="running")audio.resume().catch(()=>{});};
  document.addEventListener("visibilitychange",r.wake);r.wake();show(r);
}
const seconds=r=>r.at+r.length/RATE;
// The device took the microphone away for a moment, for example for a phone call.
const held=r=>!r.paused&&!r.finishing&&r.audio.state!=="running";
function show(r){
  r.bar.title((r.finishing?"Writing it down ":r.paused?"Paused ":"Recording ")+clock(seconds(r)));
  r.bar.el.style.setProperty("--level",Math.min(1,r.level*6).toFixed(2));
  const last=r.lines.findLast(l=>l.text),go=r.paused||held(r)?"Continue":"Pause";
  if(r.pause.textContent!==go)r.pause.textContent=go;
  r.bar.say(r.failed?"The voice service is busy. Xeroyo keeps trying, nothing is lost.":held(r)?"The device paused the microphone. Tap Continue or keep Xeroyo open.":last?"… "+last.text.slice(-90):r.waiting?"Writing down the first part…":"Keep Xeroyo open. The words appear here after a while.");
}
function cut(r){
  if(!r.length)return;
  const data=new Float32Array(r.length);let at=0;for(const p of r.part){data.set(p,at);at+=p.length;}
  const line={at:r.at,text:""};
  r.lines.push(line);r.at+=r.length/RATE;r.part=[];r.length=0;r.waiting++;
  r.queue=r.queue.then(async()=>{
    for(let late=0;;){
      try{line.text=await hear(data,r.stop.signal,3);r.failed=0;break;}
      catch(e){
        if(r.stop.signal.aborted)return;
        r.failed++;
        // While the meeting runs there is time to wait. At the end people want their notes.
        if(r.finishing&&late++>=2||r.waiting>60){line.text="[this part could not be turned into text]";break;}
        await new Promise(ok=>setTimeout(ok,r.finishing?4000:15000));
        if(r.stop.signal.aborted)return;
      }
    }
    r.waiting--;keep(r);
  });
}
const text=r=>r.lines.filter(l=>l.text).map(l=>"["+clock(l.at)+"] "+l.text).join("\n");
// Written down with the account after every part, so a crash or an empty battery costs at most a minute.
function keep(r){Object.assign(saved(),{text:text(r),length:seconds(r),began:r.began});kit.persist();}
function forget(){const s=saved();for(const k of Object.keys(s))delete s[k];kit.persist();}
function end(r){
  r.stop.abort();clearInterval(r.timer);r.stream.getTracks().forEach(t=>t.stop());r.audio.close().catch(()=>{});
  document.removeEventListener("visibilitychange",r.wake);r.lock?.release().catch(()=>{});r.bar.close();if(run===r)run=null;
}
const fileOf=(words,length,began)=>({name:"Meeting "+new Date(began).toLocaleString("sv").slice(0,16).replace(":",".")+".txt",kind:"Sound",icon:"mic",detail:clock(length),size:words.length,
  text:"Written down automatically from a recording of "+clock(length)+". Names can be wrong and speakers are not told apart.\n\n"+words});
function hand(words,length,began){
  forget();
  if(!words.trim())return kit.toast("Nobody was heard in this recording.",6000);
  const f=fileOf(words,length,began);
  if(kit.busy()){kit.tray.file(f);kit.fillPrompt(ASK);kit.toast("Your meeting is ready above the message box.");}
  else kit.send(ASK,{files:[f]});
}
async function finish(r){
  if(r.finishing)return;
  cut(r);r.finishing=true;r.stream.getTracks().forEach(t=>t.stop());
  r.bar.el.querySelectorAll(".live-buttons .btn").forEach((b,i)=>{b.hidden=i<2;});show(r);
  await r.queue;
  if(run!==r)return;
  const words=text(r),length=seconds(r);end(r);hand(words,length,r.began);
}
export function openMeeting(){
  if(run)return kit.toast("A recording is already running.");
  const old=saved().text;
  const view=kit.dialog({id:"meeting",title:"Meeting notes",icon:"mic",html:`
    ${old?`<div class="meeting-old"><b>An earlier recording wasn’t finished (${clock(saved().length||0)}).</b><span><button type="button" class="btn btn-primary" data-old>Make notes from it</button><button type="button" class="btn btn-ghost" data-drop>Delete</button></span></div>`:""}
    <p>Xeroyo writes down what is said and then gives you a summary, the decisions and the tasks.</p>
    <label class="check"><input type="checkbox"><span>Everyone here knows about the recording and agrees. Recording people without asking is not allowed in many places.</span></label>
    <p class="help">The sound is sent to Kilo and NVIDIA to turn it into text, and they may keep it. Leave private matters out. Xeroyo keeps the text, not the sound. Keep the app open and the screen on while it records.</p>`});
  view.actions.hidden=false;view.actions.innerHTML=`<button type="button" class="btn" data-file>Use a recording</button><span class="grow"></span><button type="button" class="btn btn-primary" data-go disabled>Start recording</button>`;
  const go=view.actions.querySelector("[data-go]"),box=view.body.querySelector("input");
  box.onchange=()=>{go.disabled=!box.checked;};
  go.onclick=()=>{view.close();begin();};
  view.actions.querySelector("[data-file]").onclick=()=>{view.close();kit.fillPrompt(ASK);kit.choose("audio/*,video/*,.m4a,.mp3,.wav,.ogg,.opus,.flac,.aac");};
  if(old){
    view.body.querySelector("[data-old]").onclick=()=>{const s={...saved()};view.close();hand(s.text,s.length||0,s.began||Date.now());};
    view.body.querySelector("[data-drop]").onclick=e=>{forget();e.target.closest(".meeting-old").remove();};
  }
  view.el.addEventListener("close",()=>view.el.remove());view.open();
}
hooks.stop.push(()=>{if(run)end(run);});
// A browser asks before it closes. The Windows app would just refuse to close, and the text is saved anyway.
addEventListener("beforeunload",e=>{if(run&&!kit.desktop)e.preventDefault();});
const entry={id:"meeting",icon:"mic",title:"Meeting notes",text:"Record or use a recording: summary, decisions, tasks",run:openMeeting};
hooks.plus.push(entry);hooks.features.push({...entry,group:"Files and links"});
