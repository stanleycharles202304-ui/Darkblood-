// The Smart brain: large hosted models with an OpenAI-compatible API. If one service is busy,
// refuses or goes quiet, the next one is tried at once, so there is no cooldown to wait for.
import {streamLines} from "./streams.js";

// OVHcloud AI Endpoints: documented anonymous access, counted per model, and prompts are not stored.
const OVH="https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions";
const ovh=(model,name,more={})=>({url:OVH,host:"OVHcloud",model,name,...more});
const BIG=ovh("Qwen3.5-397B-A17B","Qwen 3.5 397B",{vision:true}), GPT=ovh("gpt-oss-120b","GPT-OSS 120B"), QUICK=ovh("Qwen3.8-27B","Qwen 3.8 27B",{vision:true});
const LLM7={url:"https://api.llm7.io/v1/chat/completions",host:"LLM7",model:"gpt-oss:20b",name:"GPT-OSS 20B"};
export const HOSTS="OVHcloud and LLM7";
const CHAT=[QUICK,BIG,GPT,LLM7], CODE=[BIG,GPT,QUICK,LLM7];

const FIRST_MS=45000, QUIET_MS=45000, MORE=5;
const CONTINUE="Your last message was cut off. Continue from the exact character where it stopped. Do not repeat anything, do not add an introduction and do not reopen a code block that is already open.";
const stopped=()=>new DOMException("Stopped","AbortError");
class Skip extends Error{constructor(message,part=""){super(message);this.part=part;}}
const why=status=>status===429||status===402?"busy":status===401||status===403?"refused access":status===413?"message too long":status>=500?"is down":"HTTP "+status;

export const services=({code=false,vision=false}={})=>(code?CODE:CHAT).filter(s=>!vision||s.vision);

// One request. Yields text. Returns "length" when the model hit its output limit.
async function* attempt(service,messages,signal){
  const ctrl=new AbortController(),stop=()=>ctrl.abort();
  let timer,quiet=false;
  const arm=ms=>{clearTimeout(timer);timer=setTimeout(()=>{quiet=true;ctrl.abort();},ms);};
  if(signal.aborted)throw stopped();
  signal.addEventListener("abort",stop,{once:true});arm(FIRST_MS);
  try{
    const r=await fetch(service.url,{method:"POST",signal:ctrl.signal,headers:{"Content-Type":"application/json"},credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",
      body:JSON.stringify({model:service.model,messages,stream:true,...service.extra})});
    if(!r.ok){r.body?.cancel().catch(()=>{});throw new Skip(why(r.status));}
    let ended="";
    if(!/event-stream/i.test(r.headers.get("content-type")||"")){
      const j=await r.json().catch(()=>null),text=j?.choices?.[0]?.message?.content;
      if(typeof text!=="string")throw new Skip("sent an unexpected reply");
      yield text;return j.choices[0].finish_reason;
    }
    for await(const line of streamLines(r)){
      arm(QUIET_MS);
      if(!line.startsWith("data:"))continue;
      const data=line.slice(5).trim();
      if(data==="[DONE]")return ended||"stop";
      let packet;
      try{packet=JSON.parse(data);}catch{continue;}
      if(packet.error)throw new Skip("stopped answering");
      const choice=packet.choices?.[0];
      if(typeof choice?.delta?.content==="string"&&choice.delta.content)yield choice.delta.content;
      if(choice?.finish_reason)ended=choice.finish_reason;
    }
    // The connection closed without a finish marker: treat the answer as cut off.
    return ended||"dropped";
  }catch(e){
    if(signal.aborted)throw stopped();
    if(e instanceof Skip)throw e;
    throw new Skip(quiet?"took too long":"couldn’t connect");
  }finally{clearTimeout(timer);signal.removeEventListener("abort",stop);}
}

export async function* askSmart(messages,{signal,code=false,vision=false,onService=()=>{}}){
  const list=services({code,vision}),problems=[];
  let answer="",more=0;
  for(let i=0;i<list.length;){
    const service=list[i];
    onService(service);
    const ask=answer?[...messages,{role:"assistant",content:answer},{role:"user",content:CONTINUE}]:messages;
    const before=answer.length;
    let ended;
    try{
      const reply=attempt(service,ask,signal);
      for(;;){
        const {value,done}=await reply.next();
        if(done){ended=value;break;}
        answer+=value;yield value;
      }
    }catch(e){
      if(!(e instanceof Skip))throw e;
      problems.push(service.name+" "+e.message);i++;
      continue;
    }
    const grew=answer.trim().length>0&&answer.length>before;
    if(!grew){problems.push(service.name+" sent an empty reply");i++;continue;}
    if(ended!=="length"&&ended!=="dropped")return;
    if(++more>MORE)return;
    if(ended==="dropped")i++;
  }
  if(answer.trim()){yield "\n\n_The answer was cut off. Send “continue” for the rest._";return;}
  const e=new Error(vision&&!list.length?"No connected AI can look at pictures right now.":"The online AI services didn’t answer ("+problems.join(", ")+").");
  e.smart=true;throw e;
}
