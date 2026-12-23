// Read only public HTTPS links. No embedded credentials, private-network
// addresses or session tokens in the query. Automatic lookup is limited to public questions.
export function publicURL(value) {
  try {
    const u = new URL(value);
    const h = u.hostname.toLowerCase().replace(/\.$/,"");
    if (u.protocol !== "https:" || u.username || u.password || u.port || !h.includes(".")
      || /(^|\.)(localhost|local|internal|test|home|onion|lan|invalid)$/.test(h)
      || !/^[a-z0-9.-]+$/.test(h) || /^\d+(\.\d+){3}$/.test(h)
      || [...u.searchParams.keys()].some(k=>/pass(word)?|auth|token|secret|signature|api[_-]?key|session|^sig$|^code$/i.test(k))) return "";
    u.hash = ""; return u.href;
  } catch { return ""; }
}
export async function boundedText(r,max=750000) {
  if(!r.ok) throw new Error("HTTP "+r.status);
  if(!r.body) throw new Error("The page was empty.");
  const reader = r.body.getReader(), decoder = new TextDecoder();
  let result = "", used=0;
  try {
    while(used<max) {
      const {value,done}=await reader.read();
      if(done) break;
      result+=decoder.decode(value.subarray(0,max-used),{stream:true});
      used+=value.length;
    }
    return result+decoder.decode();
  } finally { await reader.cancel().catch(()=>{}); }
}
async function load(url,signal,json=false,ms=8000) {
  const stop=new AbortController(), abort=()=>stop.abort();
  if(signal.aborted) abort();
  signal.addEventListener("abort",abort,{once:true});
  const timer=setTimeout(abort,ms);
  try {
    const r=await fetch(url,{credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:stop.signal,
      headers:{Accept:json?"application/json":"text/plain"}});
    const text=await boundedText(r);
    return json?JSON.parse(text):text;
  } finally {clearTimeout(timer); signal.removeEventListener("abort",abort);}
}
const codeTerms=/\b(code|script|javascript|java|typescript|python|npm|swift|html|css|lua|react|stack trace|debug|compiler|function|api|c\+\+|c#|php|rust|git|sql|node\.js|regex|coding|website|programming|kotlin|código|programar|programación)\b/i;
export const isCoding = text=>codeTerms.test(text)||/\b(?:build|create|make|implement|develop|design)\b[^\n]{0,65}\b(app|site|game|webpage|bot|widget|extension|dashboard|plugin|server)\b/i.test(text)||/^\s*[\x60]{3}/m.test(text);
const personal=/@|(?:\b(?:api.?key|secret|session|token|private|login|password|sign.in|log.in|address|pin|phone|my account|mi cuenta|contraseña|passcode|ssn|dob|birthday|bank|bearer|authorization|recovery|access key|invite|verification|credential|medical|diagnosis|homework|home address)\b)|(?:\d[ ().+-]*){7,}|[a-z\d_-]{30,}|\b(?:sk-|ghp_|pk_live_)[\w-]+/i;
const promptOnly=/\b(?:rewrite|reword|write me|translate|write a|compose|draft|my name|i am|i'm|my school|my friend|my family|my dad|my mom|i live|mi casa|my code|i feel|i have|i had|i got|me llamo|traduce|do not search|don't (?:browse|search)|no web|without the web|offline only)\b/i;
const lookup=/\b(?:search(?: the web)?(?: for)?|google|fact[ -]?check|look (?:it )?up|browse|find sources|find information|verify|latest|current(?:ly)?|right now|today(?:'s)?|tonight|tomorrow|this (?:year|week|month)|yesterday|recent|news|research|newest|new version|released?|price|scores?|standings?|weather|forecast|schedule|updates?|official docs|documentation|sources|when (?:is|did|will|does)|who (?:is|was|won|invented)|where (?:is|was)|how (?:much|many|old|long|tall)|history of|busca|buscar|investiga|clima|precio|cuánto|hoy|ahora|últim[oa]s?|noticias|actual(?:es)?|quién es|cuándo|dónde|20[2-9]\d)\b/i;
// Links as typed in a sentence, without the punctuation that follows them.
// A closing bracket stays only when the link itself opened one.
export function findLinks(text){
  return (text.match(/\bhttps?:\/\/[^\s<>"'\x60]+/gi)||[]).map(link=>{
    for(;;){
      const end=link.at(-1);
      if(/[.,;:!?\]*]/.test(end)||(end===")"&&link.split(")").length>link.split("(").length))link=link.slice(0,-1);
      else return link;
    }
  });
}
// Article titles such as /news/words-joined-by-hyphens are not access tokens.
const readable=url=>url.replace(/\/[a-z]{1,20}(?:-(?:[a-z]{1,20}|\d{1,4})){2,}(?=[/?.]|$)/gi,"/title");
export function planSearch(value,{files=false}={}){
  const text=value.trim();
  if(!text || files || text.length>450 || /[\n\r{}<>]|[\x60]|(?:^|\s)(?:file|ftp|data|app|blob):/i.test(text) || promptOnly.test(text))return null;
  const links=findLinks(text);
  if(links.length){
    if(isCoding(text)&&!lookup.test(text)&&!/\b(read|summarize|visit|open)\b/i.test(text))return null;
    if(personal.test(text.replace(/https?:\/\/\S+/gi,"")))return null;
    for(const link of links){
      const url=publicURL(link);
      if(!url || personal.test(readable(decodeSafe(url))) || /\/(share|invite|reset|recover|oauth|account|verify|signin|login|auth|download|unsubscribe|private)\b/i.test(url) ||
         [...new URL(url).searchParams.keys()].some(k=>!/^q$|^page$|^lang$|^v$|^t$|^s$|^id$|^utm_/i.test(k))) return {blocked:true};
    }
    return {query:links.join(" "),links:true};
  }
  if(personal.test(text)||/[:/\\=;\[\]]|(\bmy\b|\bmine\b|\bme at\b|\bI live\b|\bmi\b)/i.test(text))return null;
  const direct=/^(?:what (?:is|are|was|were)|tell me about|qué es|que es|why (?:is|does|do)|how (?:does|do) (?!i )|por qué)\s/i;
  if(!lookup.test(text)&&!(direct.test(text)&&!isCoding(text)))return null;
  if(isCoding(text)&&/\b(?:write|fix|make|generate|create|build|design|debug|refactor|implement)\b/i.test(text)&&!/\b(?:latest|official|search|documentation|docs)\b/i.test(text))return null;
  const query=text.replace(/^(?:please\s+)?(?:can you\s+|could you\s+)?(?:search(?: the web)?(?: for)?|google|look up|browse|tell me about|what is|what are|who is|busca(?: en internet)?|qué es)\s+/i,"")
      .replace(/[^\p{L}\p{N}\p{M}\s'.,+#-]/gu," ").replace(/\s+/g," ").trim().slice(0,200);
  return query.length>=2?{query,links:false}:null;
}
function decodeSafe(s){try{return decodeURIComponent(s);}catch{return "private";}}
function clean(value){return String(value||"").replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g," ").trim();}
function rows(items,kind,query=""){
  if(Array.isArray(items)&&/\b(latest|newest|current|today|news|recent|hoy|reciente|noticias)\b/i.test(query)){
    const now=Date.now();
    const score=(item,index)=>{
      const stamp=Date.parse(item?.published_at||"");
      if(!Number.isFinite(stamp)||stamp>now+86400000)return -index;
      const days=(now-stamp)/86400000;
      return (days<=30?8:days<=365?3:-8)-index;
    };
    items=items.map((item,i)=>({item,rank:score(item,i)})).sort((a,b)=>b.rank-a.rank).map(r=>r.item);
  }
  const seen=new Set();
  return (Array.isArray(items)?items:[]).flatMap(item=>{
    const url=publicURL(item?.url),title=clean(item?.title),desc=clean(item?.snippet);
    if(!url || url.length>1500 || seen.has(url) || (!title&&!desc))return [];
    seen.add(url);
    return [{url,title:title||new URL(url).hostname,kind,text:[title,clean(item.published_at).slice(0,10),desc].filter(Boolean).join(" · ").slice(0,1400)}];
  }).slice(0,6);
}
export function parseSearch(data,query=""){
  const src=data.slice(data.indexOf("{"),data.lastIndexOf("}")+1);
  const j=JSON.parse(src);
  return j.ok===false?[]:rows(j.results,"Web",query);
}
async function fallback(q,signal){
  const enc=encodeURIComponent(q), json=u=>load(u,signal,true,9200);
  const wiki=async()=>{
    const params=new URLSearchParams({action:"query",format:"json",formatversion:"2",origin:"*",generator:"search",
      gsrsearch:q,gsrlimit:"4",prop:"extracts|info",inprop:"url",exintro:"1",explaintext:"1",exchars:"1300"});
    const j=await json("https://en.wikipedia.org/w/api.php?"+params);
    return rows((j.query?.pages||[]).sort((a,b)=>a.index-b.index).filter(p=>p.extract).map(p=>({url:p.fullurl,title:p.title,snippet:p.extract})),"Wikipedia");
  };
  const ddg=async()=>{
    const j=await json("https://api.duckduckgo.com/?q="+enc+"&format=json&no_html=1&skip_disambig=1");
    return rows([{title:j.Heading,url:j.AbstractURL,snippet:j.AbstractText},...(j.Results||[]).map(x=>({url:x.FirstURL,snippet:x.Text}))],"DuckDuckGo");
  };
  const hn=async()=>{
    const j=await json("https://hn.algolia.com/api/v1/search?query="+enc+"&tags=story&hitsPerPage=5");
    return rows(j.hits.map(x=>({url:x.url,title:x.title,snippet:x.story_text,published_at:x.created_at})),"Hacker News");
  };
  const stack=async()=>{
    const j=await json("https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&accepted=True&pagesize=4&q="+enc);
    return rows(j.items.map(x=>({url:x.link,title:x.title,snippet:x.tags?.join(", ")})),"Stack Overflow");
  };
  for(const pair of (isCoding(q)?[[stack,hn],[wiki,ddg]]:[[wiki,ddg],[hn]])){
    signal.throwIfAborted();
    try{
      const docs=await Promise.any(pair.map(async fn=>{
        const hits=await fn();
        if(!hits.length)throw Error("No results");
        return hits;
      }));
      signal.throwIfAborted();
      return docs.slice(0,5);
    }catch{signal.throwIfAborted();}
  }
  return [];
}
export async function search(q,signal,desktop){
  if(!q || q.length>220 || personal.test(q))return [];
  signal.throwIfAborted();
  try{
    let docs;
    if(desktop?.webSearch){
      const got=await desktop.webSearch(q);
      docs=rows(got,"Web",q);
    }else{
      const target="https://freeserp.ai/api.php?index=web&q="+encodeURIComponent(q);
      docs=parseSearch(await load("https://r.jina.ai/"+target,signal,false,8000),q);
    }
    signal.throwIfAborted();
    if(docs.length)return docs;
  }catch{signal.throwIfAborted();}
  return fallback(q,signal);
}
export async function gather(text,signal,status,desktop) {
  const links=[...new Set(findLinks(text))].slice(0,3);
  if (!links.length && /\b\w+:\/\//.test(text)) throw new Error("Use a public HTTPS page.");
  let docs=[];
  if (links.length) {
    const valid=links.map(publicURL);
    if(valid.some(u=>!u)) throw new Error("Use public HTTPS pages without credentials, local addresses or private tokens.");
    status("Reading "+valid.length+" public page"+(valid.length>1?"s":"")+"…");
    docs=await Promise.all(valid.map(async url=>{
      try {
        let content;
        if(desktop?.fetchPage) {
          const r=await desktop.fetchPage(url);
          if(!r.ok) throw new Error("Reader unavailable");
          if(/html/i.test(r.contentType)){
            const tpl=document.createElement("template");
            tpl.innerHTML=r.body;
            tpl.content.querySelectorAll("script,style,noscript,nav,footer,form,iframe,svg,aside,template").forEach(n=>n.remove());
            const root=tpl.content.querySelector("article,main")||tpl.content;
            content=root.textContent.replace(/\s+/g," ").trim();
          } else content=r.body;
        } else content=await load("https://r.jina.ai/"+url,signal);
        if(!content.trim()||/^Warning: Target URL returned error/im.test(content))throw new Error();
        return {url,text:content,kind:"Page",title:new URL(url).hostname};
      } catch {return {url,failed:true};}
    }));
  } else {
    status("Searching public sources…");
    try {docs=await search(text,signal,desktop);}catch {signal.throwIfAborted();}
  }
  signal.throwIfAborted();
  const good=docs.filter(p=>!p.failed);
  if(!good.length) throw new Error(links.length?"No page could be read. Check the link or paste the public text instead.":"Search is unavailable or found no matches. Try keywords or paste a public HTTPS link.");
  const size=Math.floor(4400/good.length);
  return {context:good.map(p=>({url:p.url,kind:p.kind,text:p.text.slice(0,size)})),sources:docs.map(p=>({url:p.url,ok:!p.failed,kind:p.kind,title:String(p.title||"").slice(0,120)}))};
}
