// Watches videos and listens to sound files. Pictures are taken from the video on the device; its sound is
// cut into short pieces and turned into text by the same free service as in a voice call, after asking.
import {kit,hooks} from "./kit.js";
import {isMedia} from "./files.js";
import {transcribe,wav} from "./call.js";
export const RATE=16000;
const clock=s=>{s=Math.round(s);return (s>=3600?Math.floor(s/3600)+":"+String(Math.floor(s%3600/60)).padStart(2,"0"):Math.floor(s/60))+":"+String(s%60).padStart(2,"0");};
const wait=(ms,signal)=>new Promise((ok,no)=>{const t=setTimeout(ok,ms);signal?.addEventListener("abort",()=>{clearTimeout(t);no(new DOMException("Stopped","AbortError"));},{once:true});});
const event=(el,name,ms)=>new Promise((ok,no)=>{
  const t=setTimeout(()=>end(no,new Error("This device can’t play this file.")),ms),yes=()=>end(ok),bad=()=>end(no,new Error("This device can’t play this file. Try MP4 for video or MP3 for sound."));
  function end(f,v){clearTimeout(t);el.removeEventListener(name,yes);el.removeEventListener("error",bad);f(v);}
  el.addEventListener(name,yes);el.addEventListener("error",bad);
});
// ---------------------------------------------------------------- pictures from a video
async function openMedia(file,tag){
  const el=document.createElement(tag),url=URL.createObjectURL(file);
  el.muted=true;el.playsInline=true;el.preload="auto";el.src=url;el.load();
  el.done=()=>{el.removeAttribute("src");el.load();URL.revokeObjectURL(url);};
  try{
    if(!(el.readyState>=1))await event(el,"loadedmetadata",20000);
    // Recordings made by a browser don't say how long they are until the end was looked for.
    if(!isFinite(el.duration)){el.currentTime=1e7;await event(el,"durationchange",8000).catch(()=>{});if(!isFinite(el.duration))await wait(500);el.currentTime=0;}
  }catch(e){el.done();throw e;}
  return el;
}
export async function frames(file,{progress=()=>{},signal}={}){
  const v=await openMedia(file,"video");
  try{
    const length=isFinite(v.duration)?v.duration:0,w=v.videoWidth,h=v.videoHeight;
    if(!w)return {length,images:[],times:[]};
    // An iPhone only shows a frame after the video has started once.
    await v.play().then(()=>v.pause()).catch(()=>{});
    const count=length<4?4:length<30?8:12,tall=h>w,cols=tall?4:2,s=640/Math.max(w,h),cw=Math.round(w*s),ch=Math.round(h*s),images=[],times=[];
    let sheet=null,pen;
    for(let i=0;i<count;i++){
      progress("Looking at moment "+(i+1)+" of "+count);signal?.throwIfAborted();
      const at=Math.min(length*(i+.5)/count,Math.max(0,length-.05));
      const seen=event(v,"seeked",9000);v.currentTime=at;
      try{await seen;}catch(e){if(images.length||times.length)break;throw e;}
      if(v.readyState<2)await event(v,"canplay",4000).catch(()=>{});
      if(kit.ios)await wait(60,signal);
      const n=i%4;
      if(!n){sheet=document.createElement("canvas");sheet.width=cw*cols;sheet.height=ch*Math.ceil(4/cols);pen=sheet.getContext("2d");pen.fillStyle="#000";pen.fillRect(0,0,sheet.width,sheet.height);}
      const x=n%cols*cw,y=Math.floor(n/cols)*ch,label=clock(at);
      pen.drawImage(v,x,y,cw,ch);pen.font="600 20px sans-serif";
      const wide=pen.measureText(label).width+14;pen.fillStyle="#000c";pen.fillRect(x+6,y+6,wide,28);pen.fillStyle="#fff";pen.fillText(label,x+13,y+27);
      times.push(label);
      if(n===3||i===count-1)images.push(sheet.toDataURL("image/jpeg",.78));
    }
    return {length,images,times};
  }finally{v.done();}
}
// ---------------------------------------------------------------- sound to text
export async function sound(file){
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  let data;
  try{data=await new Offline(1,1,RATE).decodeAudioData(await file.arrayBuffer());}catch{return null;}
  const mono=data.getChannelData(0);
  for(let c=1;c<data.numberOfChannels;c++){const more=data.getChannelData(c);for(let i=0;i<mono.length;i++)mono[i]+=more[i];}
  let peak=0;for(let i=0;i<mono.length;i++){mono[i]/=data.numberOfChannels;const a=Math.abs(mono[i]);if(a>peak)peak=a;}
  return {mono,peak};
}
// Cuts at the quietest moment near the end of each piece, so words stay whole.
export function pieces(mono,most=45,rate=RATE){
  const out=[],step=rate/50;
  for(let at=0;at<mono.length;){
    let end=Math.min(mono.length,at+most*rate);
    if(end<mono.length){
      let best=Infinity;const from=end-12*rate,near=end;
      for(let i=from;i+step*5<=near;i+=step){let sum=0;for(let k=i;k<i+step*5;k+=2)sum+=mono[k]*mono[k];if(sum<best){best=sum;end=i+Math.round(step*2.5);}}
    }
    out.push({at:at/rate,data:mono.subarray(at,end)});at=end;
  }
  return out;
}
const loud=data=>{let n=0;for(let i=0;i<data.length;i+=4)n+=data[i]*data[i];return Math.sqrt(n*4/data.length);};
// One piece, with patience for a busy free service.
export async function hear(data,signal,tries=4){
  if(loud(data)<.0008)return "";
  for(let n=1;;n++){
    try{return await transcribe(wav([data],RATE),signal,{ms:60000,tokens:3000});}
    catch(e){signal?.throwIfAborted();if(n>=tries)throw e;await wait([3000,8000,20000][n-1]||20000,signal);}
  }
}
export async function transcript(mono,{progress=()=>{},signal}={}){
  const list=pieces(mono),texts=Array(list.length).fill("");let next=0,done=0,missing=0,problem="";
  progress("Listening, 0 of "+clock(mono.length/RATE));
  const worker=async()=>{
    while(next<list.length){
      const i=next++;
      try{texts[i]=await hear(list[i].data,signal);}
      catch(e){signal?.throwIfAborted();missing++;problem=e.message;texts[i]="[this part could not be turned into text]";if(missing>=3&&missing>done)throw e;}
      done++;progress("Listening, "+clock(Math.min(mono.length/RATE,done*45))+" of "+clock(mono.length/RATE));
    }
  };
  await Promise.all([worker(),worker()]);
  if(missing===list.length)throw new Error(problem);
  return {text:list.map((p,i)=>texts[i]&&"["+clock(p.at)+"] "+texts[i]).filter(Boolean).join("\n"),missing};
}
// ---------------------------------------------------------------- asking first
const KEY="xeroyo.soundOnline";
let asking=Promise.resolve();
const agreed=()=>{try{return localStorage.getItem(KEY)==="1";}catch{return false;}};
export function mayListen(){
  return asking=asking.catch(()=>{}).then(async()=>{
    if(agreed())return true;
    const yes=await kit.ask("Turn the sound into text?","To understand what is said, Xeroyo sends the sound to Kilo and NVIDIA, who may keep it. Leave this out if it holds private things. Pictures from a video are only sent with your message.","Yes, listen");
    if(yes)try{localStorage.setItem(KEY,"1");}catch{}
    return yes;
  });
}
hooks.stop.push(()=>{try{localStorage.removeItem(KEY);}catch{}}); // the next person on this device is asked again
const LONG=75*60;
export async function readMedia(file,{progress=()=>{},signal}={}){
  const film=file.type.startsWith("video/")||/\.(?:mp4|m4v|mov|mkv|avi|3gp)$/i.test(file.name)&&!file.type.startsWith("audio/");
  if(file.size>2e9)throw new Error(file.name+" is too large. Videos and sound can be up to 2 GB.");
  progress("Opening "+file.name);
  let look={images:[],times:[],length:0};
  if(film)look=await frames(file,{progress,signal});
  else{const a=await openMedia(file,"audio");look.length=isFinite(a.duration)?a.duration:0;a.done();}
  const isFilm=look.images.length>0,what=isFilm?"video":"recording";
  let said="",note="",why="";
  if(look.length>LONG||file.size>400e6)why="the "+what+" is too long for this device to take its sound apart (up to 75 minutes and 400 MB work)";
  else{
    progress("Taking out the sound");
    const s=await sound(file);signal?.throwIfAborted();
    if(!s)why=isFilm?"it has no sound this device can open":"this device can’t open this kind of sound";
    else if(s.peak<.004)why="it is silent";
    else if(!await mayListen())why="you chose not to send the sound";
    else{
      signal?.throwIfAborted();
      try{const t=await transcript(s.mono,{progress,signal});said=t.text;if(!said)why="nobody speaks in it";if(t.missing)note=t.missing+" parts not understood";}
      catch(e){signal?.throwIfAborted();why=e.message.replace(/\.$/,"");note="sound not read";}
    }
  }
  if(!isFilm&&!said)throw new Error("Xeroyo couldn’t get words out of "+file.name+": "+why+".");
  return {kind:isFilm?"Video":"Sound",detail:clock(look.length),note:note||(isFilm&&!said?"without sound":""),images:look.images,
    text:(isFilm?"This is a video of "+clock(look.length)+". You see "+look.times.length+" moments of it in order, four per picture, each marked with its time: "+look.times.join(", ")+". Things between those moments may be missing.\n":"This is a sound recording of "+clock(look.length)+".\n")+
      (said?"\nWhat is said (turned into text automatically, names can be wrong, speakers are not told apart):\n"+said:"\nIts sound is not available, because "+why+". Don’t guess what is said.")};
}
hooks.files.unshift({match:isMedia,read:readMedia});
