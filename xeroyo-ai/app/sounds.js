// Small soft sounds, made here with Web Audio. Off until someone turns them on in Settings.
import {hooks} from "./kit.js";
let audio;
// notes: [frequency, start, length, loudness]
function play(notes){
  try{
    audio||=new (window.AudioContext||window.webkitAudioContext)();
    if(audio.state==="suspended")audio.resume().catch(()=>{});
    const now=audio.currentTime+.01;
    for(const [hz,at,long,loud] of notes){
      const tone=audio.createOscillator(),over=audio.createOscillator(),level=audio.createGain(),soft=audio.createGain(),dull=audio.createBiquadFilter();
      tone.type="sine";tone.frequency.value=hz;over.type="triangle";over.frequency.value=hz*2;soft.gain.value=.16;
      dull.type="lowpass";dull.frequency.value=2400;
      level.gain.setValueAtTime(0,now+at);level.gain.linearRampToValueAtTime(loud,now+at+.014);level.gain.exponentialRampToValueAtTime(.0001,now+at+long);
      tone.connect(level);over.connect(soft).connect(level);level.connect(dull).connect(audio.destination);
      for(const o of [tone,over]){o.start(now+at);o.stop(now+at+long+.05);}
    }
  }catch{/* No sound is fine. */}
}
const SOUNDS={
  send:[[523,0,.12,.05],[784,.05,.16,.04]],
  ready:[[659,0,.34,.05],[988,.1,.5,.04]],
  callStart:[[392,0,.3,.06],[523,.12,.3,.06],[659,.24,.5,.05]],
  callEnd:[[523,0,.26,.06],[392,.13,.45,.05]],
};
const calling=()=>document.getElementById("callView")?.open;
export function sound(name){if(window.xeroyoLook.get().sounds)play(SOUNDS[name]);}
hooks.sending.push(async()=>{if(!calling())sound("send");});
// Not on an answer to someone in danger.
hooks.answered.push(reply=>{if(!reply.care&&!calling())sound("ready");});
const call=document.getElementById("callView");
new MutationObserver(()=>sound(call.open?"callStart":"callEnd")).observe(call,{attributes:true,attributeFilter:["open"]});
