// The picture maker. It turns the request into a careful prompt, paints it, then looks at the result
// and repaints once if something that was asked for is missing.
import {askSmart} from "./brain.js";
const wait=(ms,signal)=>new Promise((resolve,reject)=>{
  const stop=()=>{clearTimeout(t);reject(new DOMException("Stopped","AbortError"));};
  const t=setTimeout(()=>{signal.removeEventListener("abort",stop);resolve();},ms);
  if(signal.aborted)stop();else signal.addEventListener("abort",stop,{once:true});
});
// A short answer from the AI, or "" when it is slow or fails: pictures must not depend on it.
async function quick(messages,signal,ms,vision=false){
  const ctrl=new AbortController(),stop=()=>ctrl.abort(),timer=setTimeout(stop,ms);
  signal.addEventListener("abort",stop,{once:true});
  let out="";
  try{for await(const piece of askSmart(messages,{signal:ctrl.signal,fast:true,vision}))out+=piece;}
  catch{out="";}
  finally{clearTimeout(timer);signal.removeEventListener("abort",stop);}
  signal.throwIfAborted();
  return out.replace(/<think>[\s\S]*?(<\/think>|$)/g,"").trim();
}
export async function planPicture(request,previous,signal){
  const plan=await quick([{role:"system",content:"You write prompts for an image generator. Reply with one plain English sentence and nothing else, under 30 words unless the user gave more details than that. The generator forgets things in long texts, so: first the kind of picture (photo unless they want another style), then every person, animal and object they asked for, each with its kind and one telling colour or feature so that they can't be mixed up (“an orange corgi dog and a black cat”), then what they do and where. Keep every number, colour, text and style they gave. Add no new subjects and no words about light, quality or composition."+
    (previous?" The previous picture was: "+previous+". If the user is asking for a change, rewrite that prompt with the change and keep the rest.":"")},{role:"user",content:request}],signal,12000);
  return plan.length>=Math.min(60,request.length/3)&&plan.length>10&&!/^(?:i'?m sorry|i can'?t|sorry)/i.test(plan)?plan.replace(/^["“]|["”]$/g,"").slice(0,900):previous?(previous.slice(0,700)+" Important change: "+request).slice(0,900):request;
}
async function paint(prompt,{size,signal,line,seed=Math.floor(Math.random()*1e9)}){
  const [w,h]=size.split("x").map(Number);
  const url="https://image.pollinations.ai/prompt/"+encodeURIComponent(prompt)+"?width="+w+"&height="+h+"&seed="+seed+"&safe=true";
  for(let tries=0;;tries++){
    const limit=AbortSignal.timeout(100000);
    let r;
    try{r=await fetch(url,{signal:AbortSignal.any?AbortSignal.any([signal,limit]):signal,credentials:"omit",referrerPolicy:"no-referrer"});}
    catch{signal.throwIfAborted();throw new Error("The picture service didn’t answer. Check your internet and tap Try again.");}
    if(r.ok&&/^image\//.test(r.headers.get("content-type")||"")){
      const local=URL.createObjectURL(await r.blob());
      try{
        const img=new Image();
        await new Promise((ok,bad)=>{img.onload=ok;img.onerror=()=>bad(new Error("The picture arrived damaged. Tap Try again."));img.src=local;});
        const c=document.createElement("canvas");c.width=img.width;c.height=img.height;c.getContext("2d").drawImage(img,0,0);
        return {url:c.toDataURL("image/jpeg",0.92),w:c.width,h:c.height,prompt,seed};
      }finally{URL.revokeObjectURL(local);}
    }
    const queued=[402,429].includes(r.status);
    // The reply says how long the queue is, for example "Retry after 18s".
    const told=queued?/retry after (\d+) ?s/i.exec(await r.text().catch(()=>""))?.[1]:0;
    if(!queued)r.body?.cancel().catch(()=>{});
    if(!queued&&![500,502,503].includes(r.status)||tries>=(queued?10:4))throw new Error("The free picture service isn’t working right now. Tap Try again in a moment.");
    // The free service makes one picture at a time, so wait here instead of asking the person to retry.
    let left=Math.min(60,Math.max(3,Number(told||r.headers.get("retry-after"))||(r.status===402?45:5)))+1;
    for(;left>0;left--){line.update("Waiting for the picture maker, "+left+"s left");await wait(1000,signal);}
    line.update("Painting the picture");
  }
}
// Returns {image,missing}. onDraft shows a first version while a better one is painted.
export async function makePicture(request,{prompt,previous,seed,size,signal,step,onDraft=()=>{}}){
  if(!prompt){const done=step("Planning the picture");prompt=await planPicture(request,previous,signal);done("Planned the picture");}
  let missing="",image;
  for(let round=0;round<2;round++){
    const line=step(round?"Painting it again with "+missing:"Painting the picture");
    const words=round?"Large in front: "+missing+". "+prompt:prompt;
    let next;
    try{next=await paint(words.slice(0,1100),{size,signal,line,...(seed!==undefined&&!round?{seed}:{})});}
    catch(e){signal.throwIfAborted();line(round?"Kept the first picture":"The picture didn’t work");if(image)return {image,missing};throw e;}
    line(round?"Painted it again":"Painted the picture");
    image={...next,prompt:request.slice(0,300),plan:prompt};
    onDraft(image);
    const check=step("Checking that everything is there");
    const seen=await quick([{role:"user",content:[{type:"text",text:"The user asked for this picture: “"+request.slice(0,600)+"”. Look at the picture. Are all the subjects they asked for there, each of the right kind (a cat must be a cat, not a second dog)? Ignore small differences in style, pose or background. Reply with exactly OK if they are. Otherwise reply with only a short list, in the same words, of the subjects that are missing."},{type:"image_url",image_url:{url:next.url}}]}],signal,25000,true);
    missing=!seen||/^\W*ok\b/i.test(seen)||seen.length>160?"":seen.replace(/\s+/g," ").replace(/^(?:missing|the missing (?:subjects?|items?) (?:is|are))\s*:?\s*/i,"").replace(/[.\s]+$/,"");
    check(missing?"Missing: "+missing:seen?"Checked the picture":"Finished the picture");
    if(!missing)break;
  }
  return {image,missing};
}
