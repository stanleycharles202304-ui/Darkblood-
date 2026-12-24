// Xeroyo's two voices, Anna and Alex. Each is the most natural fitting voice that the device has for the language
// that is spoken, with a pitch and speed that suit it. Used by calls, Read aloud and the translator.
import {kit,hooks} from "./kit.js";
import {base,detect,match,regional,ownName} from "./languages.js";
import {language,t} from "./i18n.js";

export const NAMED={anna:"Anna",alex:"Alex"};
const synth=window.speechSynthesis;
const all=()=>synth?.getVoices()||[];
// First names of the voices in Windows, Edge and Apple's systems. The browser doesn't say who is a woman or a man.
const WOMEN=new Set("zira aria jenny ava emma michelle ana amber ashley cora elizabeth jane monica nancy sara sonia libby maisie natasha clara neerja susan hazel heera linda catherine helena laura elvira dalia sabina ximena paloma salome francisca thalita raquel fernanda maria heloisa hortense denise eloise julie vivienne caroline sylvie charline ariane hedda katja amala seraphina ingrid leni elsa isabella fenna colette paulina agnieszka zofia emel filiz yelda hoda salma zariyah amina layla fatima swara kalpana huihui yaoyao xiaoxiao xiaoyi xiaohan xiaomo xiaorou hanhan yating hsiaochen hsiaoyu tracy hiugaai hiumaan ayumi haruka nanami sayaka heami sunhi irina svetlana dariya polina helle christel hedvig sofie hillevi pernille iselin nora noora selma heidi vlasta zuzana viktoria noemi szabina andreea alina gabrijela premwadee achara hoaimy gadis yasmin blessica hila lekha samantha allison susan zoe nicky joelle tessa karen kate serena moira fiona martha catherine veena isha monica paulina marisol soledad angelica luciana joana catarina amelie audrey aurelie marie virginie anna petra alice federica emma paola ellen claire zosia ewa damayanti meijia sinji tingting lili yuna suhyun kyoko milena katya lesya kanya linh carmit laila mariam melina satu alva klara ioana daria tina sora montse aasa piya vani soumya geeta ananya damia amira hanna olga ona maryam".split(" "));
const MEN=new Set("david mark guy andrew brian christopher eric roger steffan davis jason tony ryan thomas george william liam ravi prabhat richard james sean pablo alvaro jorge raul gonzalo antonio daniel duarte julio paul henri claude guillaume jean gerard fabrice remy stefan conrad killian florian jonas bernd cosimo diego giuseppe benigno frank maarten adam marek tolga ahmet naayf shakir hamed madhur hemant kangkang yunyang yunxi yunjian yunye yunjhe zhiwei wanlung danny ichiro keita injoon pavel dmitry jon bengt mattias finn harri jakub antonin lukas szabolcs tamas andrei emil srecko pattara niwat an namminh ardi andika osman angelo avri asaf stefanos nestoras filip matej aaron alex tom evan nathan oliver arthur fred daniel gordon lee rishi rocko reed eddy jacques nicolas thomas yannick markus viktor martin luca xander jan krzysztof cem maged tarik majed neel bobo otoya hattori minsu yuri henrik oskar magnus onni nikos jordi felipe eddy joaquim juan carlos enrique".split(" "));
const first=v=>v.name.replace(/^(?:Microsoft|Apple|Google)\s+/i,"").toLowerCase().split(/[\s(]/)[0].replace(/(?:multilingual)?neural$|^.*\./,"").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
export const gender=v=>/\bfemale\b/i.test(v.name)?"anna":/\bmale\b/i.test(v.name)?"alex":WOMEN.has(first(v))?"anna":MEN.has(first(v))?"alex":"";
const NATURAL=/natural|neural/i,GOOD=/premium/i,BETTER=/enhanced|siri/i;
const NOVELTY=/^(?:Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/i;
const FAVOURITE=/\b(?:ava|emma|jenny|aria|sonia|andrew|brian|guy|ryan|davis|samantha|zoe|allison|evan|nathan|tom|aaron|daniel)(?:multilingual)?/i;
const quality=v=>{const id=v.name+" "+v.voiceURI;return NATURAL.test(id)?14:GOOD.test(id)?12:BETTER.test(id)?9:/espeak/i.test(id)?-9:/super-compact/i.test(id)?-3:0;};
// Best first. who: "anna", "alex" or nothing. Voices that speak online are only used where they are Microsoft's
// natural ones in Edge: they sound far better, and the choice in Settings says so.
export function rankVoices(list,want="en-US",who=""){
  const full=want.toLowerCase().replace("_","-"),b=base(want);
  const score=v=>{
    const g=gender(v);
    return (v.lang.toLowerCase().replace("_","-")===full?4:0)+quality(v)+(FAVOURITE.test(v.name)?2:0)+(v.default?1:0)+(!who?0:g===who?20:g?0:8);
  };
  return list.filter(v=>base(v.lang)===b&&(v.localService!==false||NATURAL.test(v.name))&&!NOVELTY.test(v.name)).map(v=>[score(v),v]).sort((a,b)=>b[0]-a[0]).map(x=>x[1]);
}
export const isOnline=v=>!!v&&v.localService===false;
const wishes=()=>navigator.languages||[navigator.language||"en-US"];
// The language somebody speaks: the choice in Settings, or that of the app.
export const speechLanguage=()=>regional(kit.settings.speech||language(),wishes());
// The language of a text, as a tag such as "es-MX". Short texts that could be anything count as the fallback.
export function languageOf(text,fallback=speechLanguage()){
  const found=detect(text);
  return found.sure&&base(found.code)!==base(fallback)?regional(found.code,wishes()):fallback;
}
// Sad words get a calmer voice, joy a livelier one.
const LOW=/\b(?:sorry to hear|i(?:'|’)m sorry|my condolences|that sounds (?:hard|tough|painful)|lo siento|sinto muito|je suis désolé|tut mir leid|mi dispiace|het spijt me|przykro mi|üzgünüm)/i;
export const mood=text=>LOW.test(text)?"soft":/!(?:\s|$)/.test(text)?"bright":"";
// Everything an utterance needs: {voice,lang,pitch,rate}.
export function voiceFor(text,{lang=languageOf(text),setting=kit.settings.voice,feeling=mood(text)}={}){
  const own=!NAMED[setting]&&setting&&all().find(v=>v.voiceURI===setting);
  const who=own?gender(own):NAMED[setting]?setting:"anna";
  const voice=own&&base(own.lang)===base(lang)?own:rankVoices(all(),lang,who)[0]||null;
  const natural=!!voice&&quality(voice)>=9,g=voice?gender(voice):"";
  let pitch=1,rate=1;
  if(!own){
    // Natural voices are good as they are. The simple ones sound warmer a little lower.
    if(who==="alex")pitch=g==="anna"?.68:natural?.97:.9;else pitch=g==="alex"?1.35:natural?1:.98;
    rate=natural?1.02:kit.ios?1:1.06;
  }
  if(feeling==="soft"){pitch*=.97;rate*=.93;}
  if(feeling==="bright"){pitch*=1.03;rate*=1.03;}
  return {voice,lang:voice?.lang.replace("_","-")||lang,pitch:Math.round(pitch*100)/100,rate:Math.round(rate*100)/100};
}
export function tuneVoice(u,text,options){
  const v=voiceFor(text,options);
  if(v.voice)u.voice=v.voice;
  u.lang=v.lang;u.pitch=v.pitch;u.rate=v.rate;
  return v;
}
// For lists: Anna and Alex, then every voice of the device, those of this language first.
export function voiceOptions(lang=speechLanguage()){
  const mine=base(lang),rest=all().filter(v=>v.localService!==false||NATURAL.test(v.name));
  rest.sort((a,b)=>(base(b.lang)===mine)-(base(a.lang)===mine)||a.lang.localeCompare(b.lang)||quality(b)-quality(a));
  return {named:Object.entries(NAMED),device:rest.map(v=>[v.voiceURI,v.name.replace(/^Microsoft /,"").replace(/ - .*$/,"")+" · "+v.lang.replace("_","-")])};
}
export function fillVoiceSelect(select){
  const {named,device}=voiceOptions(),group=document.createElement("optgroup");
  group.label=t("Other voices on this device");
  group.append(...device.map(([v,name])=>new Option(name,v)));
  select.replaceChildren(...named.map(([v,name])=>new Option(name,v)),...(device.length?[group]:[]));
  select.value=kit.settings.voice||"anna";
  if(select.selectedIndex<0)select.value="anna";
}
// A sentence in the language of the app, or in English while there is none.
const HELLO={en:"Hi, I’m {n}. This is how I sound.",es:"Hola, soy {n}. Así suena mi voz.",pt:"Oi, eu sou {n}. É assim que eu falo.",fr:"Bonjour, je suis {n}. Voici ma voix.",de:"Hallo, ich bin {n}. So klinge ich.",it:"Ciao, sono {n}. Questa è la mia voce.",nl:"Hoi, ik ben {n}. Zo klink ik.",pl:"Cześć, jestem {n}. Tak brzmi mój głos.",tr:"Merhaba, ben {n}. Sesim böyle.",ar:"مرحبًا، أنا {n}. هكذا يبدو صوتي.",hi:"नमस्ते, मैं {n} हूँ। मेरी आवाज़ ऐसी है।",zh:"你好，我是{n}。这就是我的声音。",ja:"こんにちは、{n}です。こんな声です。",ko:"안녕하세요, {n}입니다. 제 목소리예요.",ru:"Привет, я {n}. Вот так я звучу."};
export function hello(who,lang){
  const code=HELLO[match(lang)]?match(lang):"en";
  return {code,text:HELLO[code].replace("{n}",NAMED[who]||"Xeroyo")};
}
export function pickVoice(value){kit.settings.voice=value;kit.persist?.();}
let telling=null;
export function preview(who,changed=()=>{}){
  if(!synth)return kit.toast("Read aloud isn't supported here.");
  const again=telling===who;kit.stopReading?.();synth.cancel();telling=null;
  if(again)return changed("");
  const lang=speechLanguage(),{code:said,text}=hello(who,lang);
  if(!rankVoices(all(),lang).length&&all().length)kit.toast(t("This device has no voice for {name} yet. You can add one in the system settings, under speech or spoken content.",{name:ownName(match(lang))}),7000);
  const u=new SpeechSynthesisUtterance(text);
  tuneVoice(u,text,{lang:said==="en"?"en-US":lang,setting:who,feeling:""});
  const end=()=>{if(telling===who){telling=null;changed("");}};
  u.onend=u.onerror=end;telling=who;changed(who);
  synth.resume();synth.speak(u);kit.saying=u; // kept, or Chromium may drop its events
}
kit.settings.speech="";
Object.assign(kit,{pickVoice:text=>voiceFor(text).voice,tuneVoice,voiceOptions,fillVoiceSelect,speechLanguage});
// In a call the answer follows the speaker. (What Xeroyo says is spoken by voiceFor in the language of the answer.)
hooks.instructions.push(({spoken})=>spoken?"Answer in the language they just spoke, and change with them when they change. Listen for their mood in the words: be calm and gentle when they are sad or worried, lively when they are happy, short and direct when they are in a hurry. Don't comment on it. Never write emoji, they can't be spoken.":"");
