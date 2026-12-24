// Voice calls: listen, send what was said through the normal chat, and speak the answer while it streams.
//
// Speech to text: iPhone and iPad use Apple's recognizer, which is part of the system. The Windows app has
// none that works, so short clips go to a free hosted model that accepts audio without an account.
// Text to speech is one of the voices that the device has (voices.js).
import {tuneVoice,speechLanguage,languageOf,isOnline,fillVoiceSelect,pickVoice,hello,mood} from "./voices.js";
import {englishName,ownName,match,base} from "./languages.js";
import {pickSpeech} from "./lang.js";
import {t,language} from "./i18n.js";

// Kilo AI Gateway: documented anonymous access to free models, counted per internet address.
const STT={url:"https://ai-gateway.kilo.ai/api/v1/chat/completions",model:"nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"};
const ONLINE_NOTE="Your voice is sent to Kilo and NVIDIA, who may keep it. Leave private details out.";
const DEVICE_NOTE="Apple turns your voice into text and may process it online.";
const SPEAKS_ONLINE=" The natural voices in Edge are spoken by Microsoft.";
const STT_MS=15000, FRAMES=50; // sound pieces per second
const store={get(k){try{return localStorage.getItem(k);}catch{return null;}},set(k,v){try{localStorage.setItem(k,v);}catch{}}};

// ---------------------------------------------------------------- text that can be spoken
const SHORTENED=/(?:^|[\s(])(?:\d{1,3}|[A-Z]|Mr|Mrs|Ms|Dr|St|vs|e\.g|i\.e|approx)\.$/;
function plain(line){
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)/g," ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g,"$1")
    .replace(/\[\d+\](?:,?\s*\[\d+\])*/g,"")
    .replace(/<?\b(?:https?:\/\/|www\.)[^\s<>)\]]+[^\s<>)\].,!?;:]>?/gi,()=>t("the link in the chat"))
    .replace(/`([^`]*)`/g,(_,code)=>/^[\w .-]{1,24}$/.test(code)?code:t("the code in the chat"))
    .replace(/<\/?[a-z][^>]*>/gi," ")
    .replace(/^\s*(?:#{1,6}|[-*+•]|>+)\s+/,"")
    .replace(/(\d)\s*[*×]\s*(?=\d)/g,language()==="en"?"$1 times ":"$1 × ")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu,"")
    .replace(/[*_~`#|<>\\{}[\]$]+/g," ")
    .replace(/\s+/g," ").replace(/\s+([.,!?;:])/g,"$1").trim();
}
// Takes the answer as it streams and returns each sentence as soon as it is complete.
// quick: the first clause doesn't wait for the end of its sentence, so the voice starts sooner.
export class Reader{
  constructor(quick=false){this.quick=quick;}
  rest="";until=null;code=false;table=false;
  push(piece,done=false){
    this.rest+=piece;
    const out=[],say=text=>{
      if(/^\s*\|/.test(text)){if(!this.table)out.push(t("There’s a table in the chat."));this.table=true;return;}
      const words=plain(text);
      if(/[\p{L}\p{N}]/u.test(words))out.push(words);
    };
    for(;;){
      if(this.until){ // inside a code block or hidden reasoning
        const end=this.until.exec(this.rest);
        if(!end){this.rest=done?"":this.rest.slice(-16);break;}
        this.rest=this.rest.slice(end.index+end[0].length);this.until=null;
      }
      const block=/(?:^|\n)[ \t]*(```|~~~)|<think>/.exec(this.rest);
      const text=block?this.rest.slice(0,block.index):this.rest;
      const edge=/([.!?…]["'”’)\]*_]*)\s|\n|[。！？]/g;
      let from=0,m;
      while((m=edge.exec(text))){
        const stop=m.index+m[0].length,part=text.slice(from,stop);
        // "1. Mix the flour" and "Dr. Who" go on. So does a table row until its line ends.
        if(!m[0].endsWith("\n")&&(m[1]&&SHORTENED.test(part.trimEnd())||/^\s*\|/.test(part)))continue;
        say(part);from=stop;
      }
      if(block||done){say(text.slice(from));from=text.length;}
      if(out.length)this.quick=false;
      if(!block){
        const clause=this.quick&&/^\s*[^|\-*#>`\s][^`|[]{22,}?(?:[,;:–—]\s|[，、；：])/.exec(text);
        if(clause){this.quick=false;say(clause[0]);from=clause[0].length;}
        this.rest=text.slice(from);break;
      }
      this.rest=this.rest.slice(block.index+block[0].length);
      if(block[1]){
        this.until=block[1]==="```"?/\n[ \t]*```/:/\n[ \t]*~~~/;
        if(!this.code)out.push(t("The code is in the chat."));
        this.code=true;
      }else this.until=/<\/think>/;
    }
    return out;
  }
}
// Engines cut off or stall on long text, so one utterance stays under about 200 characters.
export function chunks(text,most=200){
  const out=[];
  while(text.length>most){
    const part=text.slice(0,most),at=Math.max(part.lastIndexOf(", "),part.lastIndexOf("; "),part.lastIndexOf(": "));
    const cut=at>60?at+1:part.lastIndexOf(" ")>0?part.lastIndexOf(" "):most;
    out.push(text.slice(0,cut).trim());text=text.slice(cut).trim();
  }
  if(text)out.push(text);
  return out;
}

// ---------------------------------------------------------------- hearing
// Finds where speech starts and ends by loudness, compared with the noise of the room.
export class Ear{
  floor=.003;echo=0;last=null;
  constructor(){this.reset();}
  reset(){this.on=false;this.score=this.still=this.voiced=this.length=this.sum=this.peak=0;this.steady(true);}
  steady(clear){if(clear){this.low=1;this.part=this.count=0;}}
  // The last sound wasn't the user. Expect it from now on.
  learn(speaking){
    if(speaking)this.echo=Math.max(this.echo,this.last?.peak||0);
    else this.floor=Math.max(this.floor,Math.min(.03,(this.last?.mean||0)*.6));
  }
  hear(level,{speaking=false,settling=false,busy=false}={}){
    const quiet=Math.max(.006,this.floor*3);
    if(!this.on){
      // While the app talks, its own voice can reach the microphone: the user has to be clearly louder.
      const gate=speaking?Math.max(quiet*1.4,this.echo*1.8):quiet;
      if(speaking){
        // Its loudness is learned at once in the first moments, then only slowly: a voice that swells
        // softly would otherwise be taken for the echo and could never interrupt.
        this.echo=settling?Math.max(this.echo,level):level>this.echo&&level<gate?this.echo+(level-this.echo)*.03:this.echo*.997;
        if(settling){this.score=0;return "";}
      }else this.floor+=(level-this.floor)*(level<this.floor?.2:.004);
      this.score=level>gate?this.score+1:Math.max(0,this.score-1);
      if(this.score<(speaking?13:busy?10:6))return "";
      const voiced=this.score;
      this.reset();this.on=true;this.voiced=voiced;this.peak=level;
      return "start";
    }
    this.length++;this.sum+=level;this.peak=Math.max(this.peak,level);
    if(level>quiet*.6){this.still=0;this.voiced++;}else this.still++;
    // Speech rises and falls. A sound that stays level for 1.5 seconds is a fan or a road.
    this.low=Math.min(this.low,level);this.part+=level;
    if(++this.count===1.5*FRAMES){
      if(this.low>.5*this.part/this.count)this.floor=Math.max(this.floor,this.low);
      this.low=1;this.part=this.count=0;
    }
    if(this.still<.75*FRAMES&&this.length<40*FRAMES)return "";
    return this.stop();
  }
  stop(){
    this.last={mean:this.sum/Math.max(1,this.length),peak:this.peak,still:this.still};
    const real=this.voiced>=10;
    this.reset();
    return real?"end":"noise";
  }
}
// 16 kHz mono WAV from microphone pieces of any sample rate.
export function wav(pieces,rate){
  const total=pieces.reduce((n,p)=>n+p.length,0),all=new Float32Array(total);
  let at=0;for(const p of pieces){all.set(p,at);at+=p.length;}
  const step=Math.max(1,rate/16000),out=Math.round(rate/step),n=Math.floor(total/step);
  const view=new DataView(new ArrayBuffer(44+n*2)),word=(o,s)=>[...s].forEach((c,i)=>view.setUint8(o+i,c.charCodeAt(0)));
  word(0,"RIFF");view.setUint32(4,36+n*2,true);word(8,"WAVEfmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,out,true);view.setUint32(28,out*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);word(36,"data");view.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){
    const a=Math.floor(i*step),b=Math.max(a+1,Math.floor((i+1)*step));
    let sum=0;for(let k=a;k<b;k++)sum+=all[k]||0;
    view.setInt16(44+i*2,Math.max(-1,Math.min(1,sum/(b-a)))*32767,true);
  }
  return new Blob([view.buffer],{type:"audio/wav"});
}
const base64=blob=>new Promise((yes,no)=>{const r=new FileReader();r.onload=()=>yes(r.result.split(",")[1]);r.onerror=()=>no(r.error);r.readAsDataURL(blob);});
const trouble=message=>new Error(message);
// language: the one the speaker probably uses, as a tag such as "es-ES".
export async function transcribe(clip,signal=new AbortController().signal,{ms=STT_MS,tokens=800,tag=speechLanguage()}={}){
  const ctl=new AbortController(),halt=()=>ctl.abort(),timer=setTimeout(halt,ms);
  signal.addEventListener("abort",halt,{once:true});
  try{
    signal.throwIfAborted();
    const language=base(tag)==="en"?"":"The speaker probably uses "+englishName(match(tag)||base(tag))+". ";
    const r=await fetch(STT.url,{method:"POST",signal:ctl.signal,credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({model:STT.model,stream:false,temperature:0,max_tokens:tokens,reasoning:{enabled:false},messages:[{role:"user",content:[
        {type:"text",text:language+"Transcribe this recording word for word in the language spoken. Reply with only the transcript. If nobody speaks, reply with [silence]."},
        {type:"input_audio",input_audio:{data:await base64(clip),format:"wav"}}]}]})});
    if(!r.ok)throw trouble(r.status===429?"The free voice service is busy right now.":"The voice service isn’t working right now.");
    const message=(await r.json().catch(()=>null))?.choices?.[0]?.message;
    if(!message)throw trouble("The voice service isn’t working right now.");
    return String(message.content||"").replace(/<think>[\s\S]*?<\/think>/g,"").replace(/^\s*transcript(?:ion)?:\s*/i,"").replace(/^\s*[[(][^\])]*[\])][.\s]*$/,"").replace(/^\s*["“]([\s\S]*)["”]\s*$/,"$1").trim();
  }catch(e){
    if(signal.aborted)throw e;
    if(e.name==="AbortError")throw trouble("The voice service took too long.");
    if(e instanceof TypeError)throw trouble(navigator.onLine===false?"There’s no internet connection.":"Couldn’t reach the voice service.");
    throw e;
  }finally{clearTimeout(timer);signal.removeEventListener("abort",halt);}
}

// ---------------------------------------------------------------- speaking
function speaker(changed){
  const synth=window.speechSynthesis;
  let queue=[],now=null,held=false,misses=0,timer;
  const me={
    began:0,beat:0,since:0,at:0,lang:"",feeling:"",online:false,broken:!synth,recent:"",
    active:()=>!held&&(!!now||queue.length>0),
    waiting:()=>held&&(!!now||queue.length>0),
    said:()=>now?.text||"",
    unlock(){ // iOS only speaks later if the first use comes from a tap.
      if(!synth)return;
      synth.cancel();const u=new SpeechSynthesisUtterance(" ");u.volume=0;synth.speak(u);
    },
    say(text){queue.push(...chunks(text));next();},
    hold(){if(held)return;held=true;if(now)queue.unshift(now.text);quiet();},
    resume(){held=false;next();},
    clear(){queue=[];held=false;me.recent="";quiet();}
  };
  function quiet(){clearTimeout(timer);now=null;synth?.cancel();}
  function next(){
    if(held||now||!queue.length)return changed();
    const text=queue.shift(),item=now={text};
    me.recent=(me.recent+" "+text).slice(-600);
    // Without a working voice the answer is shown long enough to read it.
    if(me.broken){timer=setTimeout(()=>{if(now===item){now=null;next();}},1200+text.length*45);return changed();}
    const u=item.utterance=new SpeechSynthesisUtterance(text); // kept in `now`, or Chromium may drop its events
    me.online=isOnline(tuneVoice(u,text,{lang:languageOf(text,me.lang||speechLanguage()),feeling:mood(text)||me.feeling}).voice);
    me.at=me.since=me.beat=0;
    const finish=ok=>{
      if(now!==item)return;
      clearTimeout(timer);now=null;
      // Try a sentence that failed once more, then carry on in text.
      misses=ok?0:misses+1;
      if(!ok)queue.unshift(text);
      if(misses>1)me.broken=true;
      next();
    };
    const giveUp=(ms,ok)=>{clearTimeout(timer);timer=setTimeout(()=>{if(now===item){synth.cancel();finish(ok);}},ms);};
    u.onstart=()=>{
      if(now!==item)return;
      me.began||=performance.now();me.since=me.beat=performance.now();changed();
      giveUp(5000+text.length*140,true); // some engines forget to report the end
    };
    u.onboundary=e=>{if(now!==item)return;me.beat=performance.now();me.at=Math.min(text.length,(e.charIndex||0)+(e.charLength||(text.slice(e.charIndex||0).search(/\s|$/))));};
    u.onend=()=>finish(true);
    u.onerror=()=>finish(false);
    giveUp(5000,false);
    synth.resume();synth.speak(u);changed();
  }
  // How far the voice is in its sentence. Engines that don't report words are estimated by the time.
  me.spoken=()=>!now||!me.since?0:Math.max(me.at,me.beat>me.since?0:Math.min(now.text.length,Math.round((performance.now()-me.since)/68)));
  // Nothing reports how loud the voice of the device is: it follows the words, and syllables in between.
  me.level=()=>{
    if(!now||!me.since)return .12;
    const time=performance.now(),beat=Math.exp((me.beat-time)/200),letter=now.text[me.spoken()]||" ";
    return .14+.36*beat+(/[\s,.;:!?…]/.test(letter)?.04:.3)*Math.abs(Math.sin(time/88)*Math.sin(time/310+1));
  };
  return me;
}

// ---------------------------------------------------------------- the moving light
function orb(canvas,look){
  const g=canvas.getContext("2d"),calm=matchMedia("(prefers-reduced-motion:reduce)");
  const TONES={listening:[[255,148,120],[255,196,140],[226,110,120]],thinking:[[120,176,184],[86,132,150],[255,170,140]],speaking:[[255,190,140],[255,132,110],[255,222,190]],idle:[[120,126,128],[96,106,110],[140,132,126]]};
  const mix=TONES.idle.map(c=>c.slice());
  let smooth=0,turn=0,then=0,frame=0;
  const draw=time=>{
    frame=requestAnimationFrame(draw);
    if(calm.matches&&time-then<90)return;
    const dt=Math.min(.05,(time-then)/1000);then=time;
    const {state,level}=look(),box=canvas.clientWidth,dpr=Math.min(3,devicePixelRatio||1);
    if(!box)return;
    if(canvas.width!==Math.round(box*dpr))canvas.width=canvas.height=Math.round(box*dpr);
    smooth+=(level-smooth)*(level>smooth?.35:.12);
    turn+=dt*(state==="thinking"?1.5:state==="idle"?.12:.4+smooth*1.2);
    // With reduced motion nothing drifts or grows: the voice only makes the light brighter.
    const still=calm.matches,t=still?.8:turn,tone=TONES[state]||TONES.idle,open=still?0:smooth;
    mix.forEach((c,i)=>c.forEach((v,k)=>{c[k]+=(tone[i][k]-v)*(still?1:.06);}));
    const rgb=(i,a)=>"rgba("+mix[i].map(Math.round).join(",")+","+a+")";
    const R=box*.27*(1+(still?0:Math.sin(time/1500)*.012)+open*.13);
    const glow=(x,y,r,stops)=>{const p=g.createRadialGradient(x,y,0,x,y,r);stops.forEach(([at,c])=>p.addColorStop(at,c));return p;};
    g.setTransform(dpr,0,0,dpr,box*dpr/2,box*dpr/2);g.clearRect(-box/2,-box/2,box,box);
    // halo
    g.fillStyle=glow(0,0,box*.5,[[0,rgb(0,.34+smooth*.25)],[.52,rgb(0,.16+smooth*.16)],[1,rgb(0,0)]]);g.fillRect(-box/2,-box/2,box,box);
    // rings that open with the voice
    for(let i=0;i<3;i++){
      g.beginPath();g.arc(0,0,Math.min(box*.485,R*(1.1+i*.13)+open*box*.045*(i+1)),0,7);
      g.lineWidth=1.2;g.strokeStyle=rgb(i,(.2-i*.05)+smooth*(.5-i*.1));g.stroke();
    }
    // sphere
    g.save();g.beginPath();g.arc(0,0,R,0,7);g.clip();
    g.fillStyle="#141a1d";g.fillRect(-R,-R,2*R,2*R);g.fillStyle=glow(-R*.2,-R*.35,R*1.7,[[0,rgb(0,.5)],[.6,rgb(2,.3)],[1,rgb(1,.16)]]);g.fillRect(-R,-R,2*R,2*R);
    g.globalCompositeOperation="screen";
    [[0,.52,.95,1],[1,.6,.8,-.8],[2,.5,.9,.6],[0,.62,.62,-1.3]].forEach(([i,far,size,speed],k)=>{
      const a=t*speed+k*1.9,x=Math.cos(a)*R*far,y=Math.sin(a*1.1+k)*R*far;
      g.fillStyle=glow(x,y,R*size,[[0,rgb(i,.85)],[.45,rgb(i,.36)],[1,rgb(i,0)]]);g.fillRect(-R,-R,2*R,2*R);
    });
    // light from below that follows the voice, and a soft gloss
    const pale=a=>"rgba("+mix[0].map(v=>Math.round(v+(255-v)*.55)).join(",")+","+a+")";
    g.fillStyle=glow(0,R*1.05,R*1.1,[[0,pale(.4+smooth*.5)],[1,pale(0)]]);g.fillRect(-R,-R,2*R,2*R);
    g.fillStyle=glow(-R*.32,-R*.62,R*.5,[[0,pale(.4)],[1,pale(0)]]);g.fillRect(-R,-R,2*R,2*R);
    g.restore();
    g.beginPath();g.arc(0,0,R-.5,0,7);g.lineWidth=1;g.strokeStyle="rgba(255,255,255,.2)";g.stroke();
  };
  return {start(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);},stop(){cancelAnimationFrame(frame);}};
}

// ---------------------------------------------------------------- the call
const spell=s=>s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,"").split(/\s+/).filter(Boolean);
// True when the microphone picked up the app's own sentence.
export function isEcho(heard,said){
  const words=spell(heard),mine=new Set(spell(said));
  return words.length>2&&words.filter(w=>mine.has(w)).length/words.length>.8;
}
const HUSH=/^(?:ok(?:ay)?|hey|please)?[\s,]*(?:stop(?: it| talking)?|wait|hold on|pause|quiet|be quiet|shut up|that[’']?s enough|enough)(?: please)?[.!\s]*$/i;

export function calls({ask,stop=()=>{},toast,icon}){
  const $=id=>document.getElementById(id),view=$("callView");
  const iOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  const Recognizer=window.SpeechRecognition||window.webkitSpeechRecognition;
  const agreed=()=>store.get("xeroyo.callOnline")==="1";
  let call=null; // everything that belongs to the call on screen

  // The view follows from what is going on, so no step can leave a stale label behind.
  function phase(c=call){
    if(!c)return "ended";
    if(c.intro)return "intro";
    if(c.problem)return "problem";
    if(!c.ready)return "connecting";
    if(c.ear.on||c.barge)return "listening";
    if(c.speech.active())return "speaking";
    if(c.reading||c.answer)return "thinking";
    return c.muted?"muted":"listening";
  }
  const light=orb($("callOrb"),()=>{
    const p=phase(),state=["listening","thinking","speaking"].includes(p)?p:"idle";
    if(state==="speaking")caption(call);
    return {state,level:state==="speaking"?call.speech.level():state==="listening"?call.level:0};
  });
  // Compared with what was written last, because the text on the screen can be translated (i18n.js).
  const last={};
  const put=(id,text)=>{if(last[id]!==text){last[id]=text;$(id).textContent=text;}};
  // The sentence that is spoken, with the words that were already said in full light.
  const said=[document.createElement("span"),document.createElement("span")];
  function caption(c,text=last.callSaid||""){
    const el=$("callSaid");
    if(last.callSaid!==text||!el.contains(said[0])){last.callSaid=text;el.dir="auto";el.replaceChildren(...said);said[0].textContent="";said[1].textContent=text;}
    let at=phase(c)==="speaking"?c.speech.spoken():text.length;
    if(at>0&&at<text.length)at+=text.slice(at).search(/\s|$/);
    if(said[0].textContent.length===at)return;
    said[0].textContent=text.slice(0,at);said[1].textContent=text.slice(at);
  }
  function render(){
    const c=call;if(!c)return;
    const p=phase(c);
    view.dataset.phase=p;
    if(p==="speaking")c.said=c.speech.said()||c.said;
    put("callState",{intro:"Talk with Xeroyo",connecting:"Connecting…",listening:"Listening",thinking:"Thinking",speaking:"Speaking",muted:"You’re muted",problem:"Call paused"}[p]);
    put("callHint",c.intro?"Speak naturally and hear the answer. You can interrupt at any time.":c.problem||(
      p==="speaking"?(c.deaf||c.muted?"Tap the light to interrupt":"Talk or tap the light to interrupt"):
      p==="thinking"&&c.reader?.until?"Writing it in the chat":
      p==="listening"&&c.quiet?"Still here. Say something when you’re ready.":c.notice||""));
    put("callHeard",c.heard?"“"+c.heard+"”":"");
    caption(c,p==="thinking"?"":c.said);
    put("callLanguage",ownName(match(c.lang))||c.lang);
    $("callIntro").hidden=!c.intro;$("callBar").hidden=!!c.intro;
    $("callLight").disabled=["intro","connecting","muted"].includes(p);
    $("callLight").setAttribute("aria-label",p==="speaking"||p==="thinking"?"Interrupt":p==="problem"?"Try again":"Finish speaking");
    $("callMute").setAttribute("aria-label",c.muted?"Unmute":"Mute");put("callMuteText",c.muted?"Unmute":"Mute");
    $("callMute").classList.toggle("on",c.muted);
    put("callNote",(c.route==="online"?ONLINE_NOTE:DEVICE_NOTE)+(c.speech.online?SPEAKS_ONLINE:""));
    if(c.route==="device"&&c.ready){if(p==="listening"&&!c.muted)listen(c);else hush(c);}
  }
  const fail=(c,message,retry)=>{if(call!==c)return;c.problem=message;c.retry=retry;c.level=0;c.speech.hold();render();};
  const carry=c=>()=>{c.problem="";carryOn(c);};

  // ---- microphone
  async function connect(c){
    c.intro=false;c.problem="";c.ready=false;c.deaf=false;c.ear.reset();
    // These need the tap that got us here.
    c.speech.unlock();
    try{if(navigator.audioSession)navigator.audioSession.type="play-and-record";}catch{}
    release(c);
    const audio=c.audio=new AudioContext();audio.resume().catch(()=>{});
    render();
    if(c.route==="online"&&navigator.onLine===false)return fail(c,"There’s no internet connection. Tap the light to try again.",()=>connect(c));
    let stream;
    const gone=()=>{if(call===c&&c.audio===audio)return false;stream?.getTracks().forEach(t=>t.stop());return true;};
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw new DOMException("","NotFoundError");
      // "all" also removes the sound of the system voice where the engine supports it. Older ones read it as true.
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:"all",noiseSuppression:true,autoGainControl:true,channelCount:1}});
      if(gone())return;
      await audio.audioWorklet.addModule(new URL("call-mic.js",import.meta.url).href);
      if(gone())return;
    }catch(e){
      if(gone())return;
      stream?.getTracks().forEach(t=>t.stop());
      const why={
        NotAllowedError:iOS?"Xeroyo can’t use the microphone. Open iPhone Settings, find Xeroyo and turn on Microphone, then tap the light.":"Xeroyo can’t use the microphone. In Windows Settings, open Privacy & security, Microphone, and allow desktop apps. Then tap the light.",
        NotFoundError:"No microphone was found. Connect one, then tap the light.",
        NotReadableError:"Another app is using the microphone. Close it, then tap the light."
      }[e.name]||"The microphone couldn’t start. Tap the light to try again.";
      return fail(c,why,()=>connect(c));
    }
    c.stream=stream;
    const track=stream.getAudioTracks()[0],node=new AudioWorkletNode(audio,"xeroyo-mic"),source=c.source=audio.createMediaStreamSource(stream);
    source.connect(node);node.connect(audio.destination);track.enabled=!c.muted;
    node.port.onmessage=e=>{if(call===c&&c.audio===audio)frame(c,e.data,audio.sampleRate);};
    track.onended=()=>{if(call===c&&c.stream===stream)fail(c,"The microphone was disconnected. Tap the light to try again.",()=>connect(c));};
    // On iOS the recognizer can take the microphone over. Then only its words and taps count.
    track.onmute=()=>{if(call!==c)return;c.deaf=true;c.level=0;c.ear.reset();if(c.route==="online")c.notice="Your microphone is muted on this device.";carryOn(c);};
    track.onunmute=()=>{if(call!==c)return;c.deaf=false;c.notice="";render();};
    c.ready=true;c.began||=Date.now();c.spokeAt=Date.now();
    carryOn(c);
    navigator.wakeLock?.request("screen").then(lock=>{if(call===c&&!c.lock)c.lock=lock;else lock.release();}).catch(()=>{});
  }
  function frame(c,piece,rate){
    let sum=0;for(const x of piece)sum+=x*x;
    const loud=Math.sqrt(sum/piece.length);
    if(c.muted||c.problem||c.deaf)return;
    c.level=Math.min(1,Math.pow(loud*7,.7));c.rate=rate;
    const speaking=c.speech.active(),settling=speaking&&(!c.speech.began||performance.now()-c.speech.began<600);
    c.before.push(piece);
    if(c.before.length>FRAMES/2)c.before.shift();
    const event=c.ear.hear(loud,{speaking,settling,busy:!!(c.reading||c.answer)});
    if(event==="start"){
      c.clip=c.before.slice();c.quiet=false;c.spokeAt=Date.now();
      if(speaking||c.answer)c.barge=true;
      c.speech.hold();render();
    }else if(c.ear.on)c.clip.push(piece);
    else if(event)finishClip(c,event==="end");
  }
  function finishClip(c,real){
    const pieces=c.clip;c.clip=[];
    if(c.route==="device"){
      // The recognizer has the words. If it heard none, the sound wasn't speech.
      clearTimeout(c.wait);
      if(c.barge)c.wait=setTimeout(()=>{if(call===c&&c.barge&&!c.words){misheard(c,true);carryOn(c);}},real?2000:300);
      else if(!c.words)c.speech.resume();
      return render();
    }
    c.barge=false;
    if(real)recognize(c,wav(pieces.slice(0,pieces.length-Math.max(0,c.ear.last.still-15)),c.rate));
    else if(c.reading)render();
    else take(c,"");
  }
  // Nothing useful was heard: go back to what was happening.
  function carryOn(c){
    c.barge=false;clearTimeout(c.wait);
    if(!c.ear.on&&!c.problem)c.speech.resume();
    render();
  }
  function recognize(c,clip){
    c.reading++;render();
    const era=c.era,signal=c.reads.signal;
    c.line=c.line.then(async()=>{
      if(era!==c.era||call!==c)return;
      let text;
      try{text=await transcribe(clip,signal,{tag:c.lang});}
      catch(e){
        if(call===c&&era===c.era){c.reading--;fail(c,e.message+" Tap the light to try again.",()=>{c.problem="";recognize(c,clip);});}
        return;
      }
      if(call!==c||era!==c.era)return;
      c.reading--;
      const over=c.speech.waiting()||!!c.answer,echo=text&&over&&isEcho(text,c.speech.recent);
      if(echo)text="";
      if(!text)misheard(c,over,echo);
      take(c,text);
    });
  }
  // One cough must not make the call deaf to the user, so only a repeated false alarm raises the bar.
  function misheard(c,over,echo){
    if(!over)c.ear.learn(false);
    else if(echo||++c.alarms>1)c.ear.learn(true);
  }
  // More words may follow: wait for the end of what the user is saying.
  function take(c,text){
    c.words=(c.words+" "+text).trim();
    if(c.ear.on||c.reading)return render();
    if(!c.words)return carryOn(c);
    const words=c.words;c.words="";c.barge=false;
    submit(c,words);
  }

  // ---- Apple's recognizer
  function listen(c){
    if(c.rec||c.recWait||!Recognizer)return;
    const rec=c.rec=new Recognizer(),started=Date.now();
    rec.lang=c.lang;rec.interimResults=true;rec.continuous=true;
    const done=()=>{
      if(c.rec!==rec)return;
      if(c.ear.on&&!c.deaf&&Date.now()-c.changed<4000){c.pause=setTimeout(done,250);return;}
      const words=c.words;c.words="";c.level=0;
      hush(c);c.ear.reset();
      if(words&&!((c.speech.waiting()||c.answer)&&isEcho(words,c.speech.recent))){c.barge=false;clearTimeout(c.wait);submit(c,words);}else carryOn(c);
    };
    rec.onresult=e=>{
      if(c.rec!==rec)return;
      let text="";for(let i=0;i<e.results.length;i++)text+=e.results[i][0].transcript;
      text=text.trim();
      if(!text||text===c.words)return;
      c.words=c.heard=text;c.changed=c.spokeAt=Date.now();c.quiet=false;c.said="";c.fast=0;
      if(c.deaf)c.level=.5;
      clearTimeout(c.pause);c.pause=setTimeout(done,c.deaf?1300:900);
      render();
    };
    rec.onerror=e=>{
      if(c.rec!==rec)return;
      // Starting again straight from the tap, because iOS may insist on one.
      if(e.error==="not-allowed")fail(c,"Xeroyo can’t use speech recognition. Open iPhone Settings, find Xeroyo and turn on Microphone and Speech Recognition, then tap the light.",carry(c));
      else if(e.error==="network")fail(c,"There’s no internet connection. Tap the light to try again.",carry(c));
      else if(e.error==="service-not-allowed"||e.error==="language-not-supported"){
        // Dictation is switched off in iOS: use the online service, after asking.
        hush(c);release(c);c.route="online";c.ready=false;c.intro=!agreed();
        if(c.intro)render();else connect(c);
      }
    };
    rec.onend=()=>{
      if(c.rec!==rec)return;
      if(c.words){clearTimeout(c.pause);c.ear.reset();return done();}
      c.rec=null;
      // It stops by itself after a silence. Start again, but give up if it keeps failing at once.
      c.fast=Date.now()-started<700?(c.fast||0)+1:0;
      if(c.fast>5){c.fast=0;return fail(c,"Speech recognition stopped. Tap the light to try again.",carry(c));}
      c.recWait=setTimeout(()=>{c.recWait=0;if(call===c)render();},200);
    };
    try{rec.start();}catch{c.rec=null;fail(c,"Speech recognition couldn’t start. Tap the light to try again.",carry(c));}
  }
  function hush(c){
    clearTimeout(c.pause);clearTimeout(c.recWait);c.recWait=0;
    const rec=c.rec;c.rec=null;
    if(rec){rec.onresult=rec.onerror=rec.onend=null;try{rec.abort();}catch{}}
  }

  // The speaker's language, and that of the answer ("let's speak Spanish"), decide what is heard and spoken next.
  function follow(c,text){
    const next=languageOf(text,c.lang);
    if(base(next)!==base(c.lang))c.lang=next;
    c.speech.lang=c.lang;
  }

  // ---- the answer
  async function drop(c){
    c.speech.clear();c.barge=false;clearTimeout(c.wait);
    const old=c.answer;c.answer=null;
    if(old){old.ctl.abort();stop();await old.done;}
  }
  function submit(c,text){
    const over=c.speech.waiting()||c.answer;
    c.heard=text;c.said="";c.notice="";
    follow(c,text);c.speech.feeling=mood(text)==="soft"||/\b(?:sad|scared|afraid|lonely|crying|tired|triste|traurig|triste|smutn|üzgün)\b|حزين|दुखी|难过|悲し/i.test(text)?"soft":"";
    if(over&&HUSH.test(text)){drop(c);return render();}
    const run={ctl:new AbortController()},reader=new Reader(true),last=drop(c);
    c.answer=run;c.reader=reader;c.alarms=0;c.speech.began=0;render();
    run.done=(async()=>{
      let seen="";
      const say=(piece,done)=>{for(const s of reader.push(piece,done))c.speech.say(s);};
      try{
        await Promise.all([last,c.ending]);
        if(run.ctl.signal.aborted)return;
        const full=await ask(text,piece=>{if(c.answer===run){seen+=piece;if(seen.length<400)follow(c,seen);say(piece);render();}},run.ctl.signal);
        if(c.answer!==run)return;
        if(full===null)c.notice="Nothing was sent.";
        else say(full.startsWith(seen)?full.slice(seen.length):seen?"":full,true);
      }catch(e){
        if(c.answer===run){say("",true);c.speech.say(plain(String(e.message||"Something went wrong.").split(" (")[0]));}
      }finally{
        if(c.answer===run){c.answer=null;c.spokeAt=Date.now();render();}
      }
    })();
    c.ending=run.done; // the chat takes one message at a time
  }

  // ---- start and end
  function start(){
    if(call)return;
    const c=call={ear:new Ear(),before:[],clip:[],words:"",heard:"",said:"",notice:"",level:0,lang:speechLanguage(),reading:0,era:0,reads:new AbortController(),line:Promise.resolve(),muted:false,
      route:iOS&&Recognizer?"device":"online",focus:document.activeElement};
    c.speech=speaker(()=>{if(call!==c)return;if(!c.speech.active())c.spokeAt=Date.now();render();});
    voices();
    c.clock=setInterval(()=>tick(c),500);
    for(const id in last)delete last[id];
    put("callTime","");$("callMuteIcon").innerHTML=icon("mic");
    view.showModal();light.start();
    c.intro=c.route==="online"&&!agreed();
    if(c.intro){render();$("callBegin").focus();}else{connect(c);$("callEnd").focus();}
  }
  function tick(c){
    if(!c.began)return;
    const s=Math.floor((Date.now()-c.began)/1000),two=n=>String(n).padStart(2,"0");
    put("callTime",(s>=3600?Math.floor(s/3600)+":"+two(Math.floor(s/60)%60):Math.floor(s/60))+":"+two(s%60));
    // An empty room: say so, and hang up in the end so the microphone doesn't stay open.
    const p=phase(c),idle=p==="listening"&&!c.ear.on||p==="muted"||p==="problem"?Date.now()-c.spokeAt:0,quiet=idle>30000;
    if(idle>300000)return end("The call ended after 5 minutes of silence.");
    if(quiet!==!!c.quiet){c.quiet=quiet;render();}
  }
  function release(c){
    c.source?.disconnect();c.stream?.getTracks().forEach(t=>{t.onended=t.onmute=t.onunmute=null;t.stop();});
    c.audio?.close().catch(()=>{});c.stream=c.source=c.audio=null;
  }
  function end(message){
    const c=call;if(!c)return;
    call=null;
    clearInterval(c.clock);release(c);hush(c);c.reads.abort();drop(c);
    c.lock?.release().catch(()=>{});
    try{if(navigator.audioSession)navigator.audioSession.type="auto";}catch{}
    light.stop();if(view.open)view.close();c.focus?.focus?.();
    if(typeof message==="string")toast(message,5000);
  }
  function interrupt(){
    const c=call;if(!c)return;
    const p=phase(c);
    if(p==="problem"){const again=c.retry;c.retry=null;again?.();}
    else if(p==="speaking"||p==="thinking"){
      c.era++;c.reads.abort();c.reads=new AbortController();c.reading=0;c.words="";
      drop(c);render();
    }else if(p==="listening"&&c.ear.on&&c.route==="online")finishClip(c,c.ear.stop()==="end");
  }
  function mute(){
    const c=call;if(!c)return;
    c.muted=!c.muted;c.level=0;c.spokeAt=Date.now();
    c.stream?.getAudioTracks().forEach(t=>{t.enabled=!c.muted;});
    $("callMuteIcon").innerHTML=icon(c.muted?"mic-off":"mic");
    if(c.muted){c.ear.reset();c.clip=[];if(!c.reading)c.words="";carryOn(c);}else render();
  }
  // Voices often arrive a moment after the page does.
  function voices(){fillVoiceSelect($("callVoice"));}
  window.speechSynthesis?.addEventListener?.("voiceschanged",()=>{if(call)voices();});
  $("callVoice").onchange=e=>{
    pickVoice(e.target.value);
    const c=call,p=phase(c);
    if(c&&(p==="listening"&&!c.ear.on||p==="muted"))c.speech.say(hello(e.target.value,c.lang).text);
  };
  // The language that is heard. It follows the speaker, and this button sets it by hand.
  const tongue=document.createElement("button");
  tongue.type="button";tongue.id="callLanguage";tongue.setAttribute("aria-label","I speak");tongue.dataset.raw="";
  document.querySelector(".call-top").append(tongue);
  tongue.onclick=async()=>{
    const tag=await pickSpeech(),c=call;
    if(tag===null||!c)return;
    c.lang=c.speech.lang=speechLanguage();hush(c);render();
  };
  $("callBegin").onclick=()=>{const c=call;if(!c)return;store.set("xeroyo.callOnline","1");connect(c);$("callEnd").focus();};
  $("callCancel").onclick=$("callEnd").onclick=()=>end();
  $("callMute").onclick=mute;$("callLight").onclick=interrupt;
  view.addEventListener("cancel",e=>{e.preventDefault();end();});
  // iOS stops the microphone and the page in the background. On a PC people keep talking behind other windows.
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&iOS)end("The call ended because Xeroyo went to the background.");});
  addEventListener("pagehide",()=>end());
  addEventListener("online",()=>{if(call?.problem&&/internet/.test(call.problem))interrupt();else if(call){call.notice="";render();}});
  addEventListener("offline",()=>{if(call?.ready){call.notice="There’s no internet connection.";render();}});
  return {start,end,active:()=>!!call};
}
