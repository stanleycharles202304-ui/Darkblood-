// Voice typing for the message box and the translator, in the language set under "I speak". It uses the recognizer of
// the system. Where there is none, as in the Windows app, short clips go to the same online service as calls.
import {kit,hooks} from "./kit.js";
import {Ear,wav,transcribe} from "./call.js";
import {speechLanguage} from "./voices.js";

const Recognizer=window.SpeechRecognition||window.webkitSpeechRecognition;
const agreed=()=>{try{return localStorage.getItem("xeroyo.callOnline")==="1";}catch{return false;}};
// The next person on this device is asked again.
hooks.stop.push(()=>{try{localStorage.removeItem("xeroyo.callOnline");}catch{}});
export const canDictate=()=>!!Recognizer&&!window.xeroyoDesktop||!!navigator.mediaDevices?.getUserMedia&&!!window.AudioWorkletNode;

// onText(text) gets everything that was said so far. onLevel(0..1) follows the voice. onEnd() comes once, at the end.
// Returns {stop(),abort()}: stop still delivers the last words, abort does not.
let running=null; // one at a time: the message box and the translator share the microphone
kit.listening=()=>!!running; // nothing is read aloud by itself meanwhile
export function dictate({lang=speechLanguage(),onText,onLevel=()=>{},onEnd=()=>{}}){
  running?.abort();
  // The microphone must not type what Xeroyo itself is saying.
  kit.stopReading?.();window.speechSynthesis?.cancel();
  let over=false,mine=null;
  const finish=()=>{if(over)return;over=true;if(running===mine)running=null;onLevel(0);onEnd();};
  const text=s=>{if(!over)onText(s);};
  mine=running=Recognizer&&!window.xeroyoDesktop?system(lang,text,finish,()=>over):online(lang,text,onLevel,finish,()=>over);
  if(over)running=null;
  return mine;
}
function system(lang,onText,finish,over){
  const rec=new Recognizer();
  rec.lang=lang;rec.interimResults=true;rec.continuous=true;
  rec.onresult=e=>{let s="";for(let i=0;i<e.results.length;i++)s+=e.results[i][0].transcript;onText(s);};
  rec.onerror=e=>{
    if(e.error==="aborted"||over())return; // Sending a message or signing out ends voice typing.
    kit.toast(e.error==="not-allowed"||e.error==="service-not-allowed"?"Microphone permission was denied.":
      e.error==="no-speech"?"No speech was heard. Tap the microphone to try again.":
      e.error==="language-not-supported"?"Voice typing doesn’t know this language here. Choose another under “I speak” in Settings.":
      e.error==="network"?"There’s no internet connection.":"Voice typing stopped. Tap the microphone to try again.");
  };
  rec.onend=finish;
  try{rec.start();}catch{kit.toast("Voice input is unavailable on this device.");queueMicrotask(finish);}
  return {stop(){try{rec.stop();}catch{finish();}},abort(){finish();try{rec.abort();}catch{}}};
}
function online(lang,onText,onLevel,finish,over){
  const halt=new AbortController(),ear=new Ear(),before=[];
  let stream,audio,clip=[],said="",rate=48000,line=Promise.resolve(),heardAt=Date.now(),closed=false,lock=0;
  const release=()=>{closed=true;clearInterval(lock);stream?.getTracks().forEach(t=>t.stop());audio?.close().catch(()=>{});onLevel(0);};
  const read=pieces=>{
    const sound=wav(pieces,rate);
    line=line.then(async()=>{
      if(over())return;
      const words=await transcribe(sound,halt.signal,{tag:lang});
      if(words)onText(said=(said+" "+words).trim());
    }).catch(e=>{if(!over())kit.toast(e.message);});
  };
  const close=()=>{
    if(closed)return;
    if(ear.on&&ear.stop()==="end")read(clip);
    release();line.then(finish);
  };
  (async()=>{
    try{
      if(!canDictate())throw new DOMException("","NotFoundError");
      if(!agreed()){
        if(!await kit.ask("Voice input","This device can’t turn speech into text by itself, so short recordings of your voice go to Kilo and NVIDIA, two free online services. NVIDIA may keep them to improve its products.","Start talking"))return finish();
        try{localStorage.setItem("xeroyo.callOnline","1");}catch{}
      }
      if(over()||closed)return finish();
      audio=new AudioContext();audio.resume().catch(()=>{});
      stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}});
      await audio.audioWorklet.addModule(new URL("call-mic.js",import.meta.url).href);
      if(over()||closed){release();return finish();}
      rate=audio.sampleRate;heardAt=Date.now();
      const node=new AudioWorkletNode(audio,"xeroyo-mic");
      audio.createMediaStreamSource(stream).connect(node);node.connect(audio.destination);
      node.port.onmessage=e=>{
        if(closed)return;
        const piece=e.data;let sum=0;for(const x of piece)sum+=x*x;
        const loud=Math.sqrt(sum/piece.length);onLevel(Math.min(1,Math.pow(loud*7,.7)));
        before.push(piece);if(before.length>25)before.shift();
        const event=ear.hear(loud);
        if(event==="start"){clip=before.slice();heardAt=Date.now();}
        else if(ear.on)clip.push(piece);
        else if(event){if(event==="end"){read(clip);heardAt=Date.now();}clip=[];}
      };
      // Nobody has spoken for a while: don't leave the microphone open.
      lock=setInterval(()=>{if(!ear.on&&Date.now()-heardAt>25000)close();},1000);
    }catch(e){
      if(!over())kit.toast(e.name==="NotAllowedError"?"Microphone permission was denied.":e.name==="NotFoundError"?"No microphone was found.":"Voice input is unavailable on this device.");
      release();finish();
    }
  })();
  return {stop:close,abort(){finish();halt.abort();release();}};
}
