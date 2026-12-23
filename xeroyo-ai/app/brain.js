// Xeroyo's brain: large hosted models with an OpenAI-compatible API and documented free access
// without a key. If one is busy, refuses or goes quiet, the next is tried at once, so there is no
// cooldown to sit through. The model can use tools (search, read a page, weather) before it answers.
import {streamLines} from "./streams.js";

const KILO="https://ai-gateway.kilo.ai/api/v1/chat/completions", OVH="https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions";
const kilo=(model,more={})=>({url:KILO,model,...more});
const ULTRA=kilo("nvidia/nemotron-3-ultra-550b-a55b:free"), SOLAR=kilo("upstage/solar-mini-4-5-free"),
  PARTICLE=kilo("particle-ai/particle-1:free",{vision:true}), FLINT=kilo("recursive/flint-v1.1:free"), AUTO=kilo("kilo-auto/free"),
  OMNI=kilo("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",{vision:true}),
  // Without an account OVHcloud takes two short prompts a minute, so it is only a last resort.
  QWEN={url:OVH,model:"Qwen3.8-27B",vision:true,longest:1000};
export const HOSTS="Kilo Gateway";
const CHAT=[ULTRA,SOLAR,PARTICLE,FLINT,AUTO,OMNI,QWEN], FAST=[SOLAR,ULTRA,PARTICLE,FLINT,AUTO,OMNI,QWEN], CODE=[ULTRA,AUTO,SOLAR,PARTICLE,FLINT,QWEN];

const FIRST_MS=8000, FIRST_CODE_MS=20000, QUIET_MS=40000, THINK_MS=45000, THINK_CODE_MS=90000, MORE=5, ROUNDS=4;
const CONTINUE="Your last message was cut off. Continue from the exact character where it stopped. Do not repeat anything, do not add an introduction and do not reopen a code block that is already open.";
const stopped=()=>new DOMException("Stopped","AbortError");
class Skip extends Error{}
const why=status=>[402,429].includes(status)?"busy":[401,403].includes(status)?"refused":status===413?"message too long":status>=500?"down":"error "+status;
// A model that was busy a moment ago goes to the back of the line for a minute.
const resting=new Map();

// One request. Yields {text} and {thinking}, returns {ended,calls}.
async function* attempt(service,messages,tools,signal,patience,thinkLimit){
  const began=Date.now();let wrote=false;
  const ctrl=new AbortController(),stop=()=>ctrl.abort();
  let timer,quiet=false,ended="";
  const arm=ms=>{clearTimeout(timer);timer=setTimeout(()=>{quiet=true;ctrl.abort();},ms);};
  if(signal.aborted)throw stopped();
  signal.addEventListener("abort",stop,{once:true});arm(patience);
  const calls=[];
  try{
    const body=JSON.stringify({model:service.model,messages,stream:true,...(tools.length&&!service.longest?{tools}:{})});
    if(service.longest&&messages.reduce((n,m)=>n+JSON.stringify(m.content||"").length,0)>service.longest)throw new Skip("message too long");
    const r=await fetch(service.url,{method:"POST",signal:ctrl.signal,headers:{"Content-Type":"application/json"},credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",body});
    if(!r.ok){r.body?.cancel().catch(()=>{});throw new Skip(why(r.status));}
    if(!/event-stream/i.test(r.headers.get("content-type")||"")){
      const choice=(await r.json().catch(()=>null))?.choices?.[0];
      if(!choice?.message)throw new Skip("sent an unexpected reply");
      if(choice.message.content)yield {text:choice.message.content};
      return {ended:choice.finish_reason||"stop",calls:choice.message.tool_calls||[]};
    }
    for await(const line of streamLines(r)){
      arm(QUIET_MS);
      if(!line.startsWith("data:"))continue;
      const data=line.slice(5).trim();
      if(data==="[DONE]")return {ended:ended||"stop",calls};
      let packet;
      try{packet=JSON.parse(data);}catch{continue;}
      if(packet.error)throw new Skip("stopped answering");
      const choice=packet.choices?.[0],delta=choice?.delta;
      if(delta?.reasoning||delta?.reasoning_content){
        if(!wrote&&Date.now()-began>thinkLimit)throw new Skip("thought for too long");
        yield {thinking:true};
      }
      if(typeof delta?.content==="string"&&delta.content){wrote=true;yield {text:delta.content};}
      for(const part of delta?.tool_calls||[]){
        const call=calls[part.index||0]||={id:part.id||crypto.randomUUID(),type:"function",function:{name:"",arguments:""}};
        call.function.name+=part.function?.name||"";call.function.arguments+=part.function?.arguments||"";
      }
      if(choice?.finish_reason)ended=choice.finish_reason;
    }
    // The connection closed without a finish marker: treat the answer as cut off.
    return {ended:ended||"dropped",calls:ended?calls:[]};
  }catch(e){
    if(signal.aborted)throw stopped();
    if(e instanceof Skip)throw e;
    throw new Skip(quiet?"too slow":"not reachable");
  }finally{clearTimeout(timer);signal.removeEventListener("abort",stop);ctrl.abort();}
}

// tools: [{name,description,parameters,run(args),last}]. Yields the text of the answer. onRestart means
// that the text so far was only a remark before using a tool, and a new answer follows.
export async function* askSmart(messages,{signal,code=false,fast=false,vision=false,tools=[],onThinking=()=>{},onWriting=()=>{},onRestart=()=>{}}){
  const now=Date.now(),busy=s=>resting.get(s.model)>now;
  const all=(code?CODE:fast?FAST:CHAT).filter(s=>!vision||s.vision),list=[...all.filter(s=>!busy(s)),...all.filter(busy)];
  const specs=tools.map(({name,description,parameters})=>({type:"function",function:{name,description,parameters}}));
  const problems=[],talk=[...messages];
  let part="",any=false,more=0,rounds=0;
  for(let i=0;i<list.length;){
    const service=list[i],before=part.length;
    let out;
    try{
      const reply=attempt(service,part?[...talk,{role:"assistant",content:part},{role:"user",content:CONTINUE}]:talk,rounds<ROUNDS?specs:[],signal,code||vision?FIRST_CODE_MS:FIRST_MS,code?THINK_CODE_MS:THINK_MS);
      for(;;){
        const {value,done}=await reply.next();
        if(done){out=value;break;}
        if(value.thinking){onThinking();continue;}
        if(!any&&!value.text.trim())continue;
        onWriting();part+=value.text;any=true;yield value.text;
      }
    }catch(e){
      if(!(e instanceof Skip))throw e;
      resting.set(service.model,Date.now()+60000);problems.push(e.message);i++;
      continue;
    }
    const calls=out.calls.filter(c=>c?.function?.name);
    if(calls.length){
      rounds++;
      talk.push({role:"assistant",content:part||null,tool_calls:calls});
      const results=await Promise.all(calls.map(async call=>{
        const tool=tools.find(t=>t.name===call.function.name);
        try{
          if(!tool)throw Error("There is no such tool.");
          return await tool.run(JSON.parse(call.function.arguments||"{}"));
        }catch(e){
          if(signal.aborted)throw stopped();
          return "Error: "+e.message;
        }
      }));
      // A complete answer that only opens a screen needs no second one.
      if(part.length>120&&calls.every(call=>tools.find(t=>t.name===call.function.name)?.last))return;
      if(part){onRestart();part="";any=false;}
      calls.forEach((call,n)=>talk.push({role:"tool",tool_call_id:call.id,content:String(results[n])}));
      continue;
    }
    if(part.length===before||!part.trim()){problems.push("empty reply");i++;continue;}
    if(!["length","dropped"].includes(out.ended)||++more>MORE)return;
    if(out.ended==="dropped")i++;
  }
  if(part.trim()){yield "\n\n_The answer was cut off. Send “continue” for the rest._";return;}
  const real=problems.filter(p=>p!=="message too long"),offline=real.length&&real.every(p=>p==="not reachable");
  throw new Error(offline?"Xeroyo couldn’t reach the internet. Check your connection, then tap Try again.":"Every AI model is busy right now. Tap Try again in a moment.");
}
