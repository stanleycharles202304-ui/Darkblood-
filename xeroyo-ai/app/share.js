// Sharing without a server: a web page in one file, a PDF through the print screen, plain text, or the share sheet.
import {kit,hooks} from "./kit.js";
import {splitNext} from "./markdown.js";
const esc=kit.escape,safe=url=>/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(url||"")?url:"";
const fileName=(title,end)=>(title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-+|-+$/g,"").slice(0,50)||"chat")+end;
const pick=(chat,index)=>(index===undefined?chat.messages:chat.messages.slice(chat.messages[index-1]?.role==="user"?index-1:index,index+1)).filter(m=>m.content||m.image||m.images?.length);
const names=m=>[...(m.files||[]),...(m.file?[m.file]:[])].map(f=>String(f?.name||"file"));
const when=chat=>new Date(chat.updated).toLocaleDateString(document.documentElement.lang||"en",{year:"numeric",month:"long",day:"numeric"});

function body(chat,messages){
  return `<header><h1 dir="auto">${esc(chat.title)}</h1><p>${esc(when(chat))} · A conversation with Xeroyo</p></header>`+messages.map(m=>{
    const pictures=[m.image?.url,...(m.images||[])].map(safe).filter(Boolean).map(u=>`<img src="${u}" alt="${esc(m.image?.prompt||"Attached picture")}">`).join("");
    if(m.role==="user")return `<article class="you" dir="auto">${pictures}${names(m).map(n=>`<small>File: ${esc(n)}</small>`).join("")}${m.content?`<p>${esc(m.content)}</p>`:""}</article>`;
    const box=document.createElement("div");box.innerHTML=m.content?kit.renderMarkdown(m.content):"";
    box.querySelectorAll("button,.think").forEach(b=>b.remove());
    if(m.sources?.length)for(const p of box.querySelectorAll("p,li,td"))if(!p.closest("pre"))p.innerHTML=p.innerHTML.replace(/\[(\d+)\]/g,(all,n)=>m.sources[n-1]?`<sup>${n}</sup>`:all);
    const sources=(m.sources||[]).map((s,i)=>/^https:\/\//.test(s.url)?`<li value="${i+1}"><a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.title||s.url)}</a></li>`:"").join("");
    return `<article class="ai" dir="auto">${pictures}${box.innerHTML}${sources?`<ol class="from">${sources}</ol>`:""}</article>`;
  }).join("");
}
const STYLE=`*{box-sizing:border-box}article,header{max-width:760px;margin:0 auto}header{padding:44px 0 26px;border-bottom:1px solid var(--l)}h1{font-size:27px;line-height:1.25;margin:0 0 6px;letter-spacing:-.02em}header p,small,.from{color:var(--m);font-size:14px;margin:0}
.you{display:flex;flex-direction:column;align-items:flex-end;margin-top:34px}.you p{background:var(--u);border-radius:18px 18px 5px 18px;padding:11px 16px;margin:6px 0 0;max-width:88%;white-space:pre-wrap;overflow-wrap:anywhere}
.ai{margin-top:24px;overflow-wrap:anywhere}img{max-width:100%;height:auto;border-radius:14px}.you img{max-width:260px}.ai h1{font-size:21px;margin:1.3em 0 .5em}.ai h2{font-size:19px}.ai h3{font-size:17px}a{color:var(--a)}
.code-block{background:var(--p);color:var(--i);border:1px solid var(--l);border-radius:13px;margin:16px 0;overflow:hidden}.code-head{padding:8px 15px;font-size:13px;color:var(--m);border-bottom:1px solid var(--l)}pre{margin:0;padding:15px;overflow:auto;font:13.5px/1.6 ui-monospace,Menlo,Consolas,monospace;tab-size:2}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92em}.piece{display:block}
table{border-collapse:collapse;display:block;overflow-x:auto}td,th{border-bottom:1px solid var(--l);padding:9px 20px 9px 0;text-align:left;vertical-align:top}blockquote{margin:0;padding-left:15px;border-left:2px solid var(--l);color:var(--m)}
.from{border-top:1px solid var(--l);margin-top:18px;padding:12px 0 0 22px}.hljs-comment,.hljs-quote{color:var(--m)}.hljs-keyword,.hljs-selector-tag,.hljs-literal,.hljs-tag,.hljs-name{color:var(--k)}.hljs-string,.hljs-attr,.hljs-addition{color:var(--s)}.hljs-number,.hljs-title,.hljs-built_in,.hljs-type{color:var(--n)}
.drawn pre{display:none}.diagram{padding:16px;overflow:auto;text-align:center}.chart{max-width:100%;height:auto}.chart text{font:14px system-ui,sans-serif;fill:currentColor}.chart .small{font-size:12.5px}.chart .box{fill:var(--u);stroke:var(--a);stroke-width:1.4}.chart .line,.chart .life{fill:none;stroke:var(--m);stroke-width:1.5}.chart .dash,.chart .life{stroke-dasharray:5 4}.chart .tip{fill:var(--m)}.chart .tag,.chart .note{fill:var(--p)}footer{max-width:760px;margin:44px auto 0;font-size:13px;color:var(--m)}`;
const LIGHT="--p:#fff;--i:#1b2023;--m:#667074;--l:#dfe3e4;--u:#f2efeb;--a:#b8452a;--k:#a33a1f;--s:#22704c;--n:#3a5fa8";
export function webPage(chat,messages=pick(chat)){
  return `<!DOCTYPE html>
<html lang="${esc(document.documentElement.lang||"en")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><meta name="referrer" content="no-referrer"><title>${esc(chat.title)}</title>
<style>:root{color-scheme:light dark;${LIGHT}}@media(prefers-color-scheme:dark){:root{--p:#0f1315;--i:#ece8e2;--m:#98a09f;--l:#2b3336;--u:#1f2629;--a:#ff9478;--k:#ffab94;--s:#93d1b4;--n:#a9c1f5}}@media print{:root{${LIGHT}}}
body{margin:0;padding:0 20px 60px;background:var(--p);color:var(--i);font:16px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif}${STYLE}</style></head>
<body>${body(chat,messages)}<footer>Made with Xeroyo. AI can make mistakes, so check important information.</footer></body></html>`;
}
export function asText(chat,messages=pick(chat)){
  return chat.title+"\n"+when(chat)+"\n\n"+messages.map(m=>(m.role==="user"?"You: ":"Xeroyo: ")+(m.image?"[Picture: "+m.image.prompt+"]\n":"")+(m.images?.length?"["+m.images.length+" picture(s)]\n":"")+names(m).map(n=>"[File: "+n+"]\n").join("")+splitNext(m.content||"").text.replace(/<think>[\s\S]*?(<\/think>|$)/g,"").trim()+
    (m.sources?.length?"\n\nSources:\n"+m.sources.map((s,i)=>"["+(i+1)+"] "+s.url).join("\n"):"")).join("\n\n");
}
function print(chat,messages){
  document.getElementById("printout")?.remove();
  const el=document.createElement("div");el.id="printout";el.innerHTML=`<style>@media print{#printout{${LIGHT};}${STYLE.replace(/(^|\})([^{}@]+)\{/g,(_,end,names)=>end+names.split(",").map(n=>"#printout "+n).join(",")+"{")}}</style>`+body(chat,messages);
  document.body.append(el);
  const title=document.title;document.title=chat.title;
  addEventListener("afterprint",()=>{document.title=title;el.remove();},{once:true});
  // Pictures have to be there before the page is measured.
  Promise.all([...el.querySelectorAll("img")].map(i=>i.decode().catch(()=>{}))).then(()=>window.print());
}
let view;
export function shareChat(id=kit.current()?.id,index){
  const chat=kit.chats().find(c=>c.id===id),messages=chat?pick(chat,index):[];
  if(!messages.length)return kit.toast("There is nothing to share yet.");
  view?.el.remove();
  const text=()=>asText(chat,messages),canShare=!!navigator.share&&(kit.ios||matchMedia("(pointer:coarse)").matches);
  const ways=[["page","globe","Web page","One file that opens in any browser, with pictures and code."],
    ...(kit.native?[]:[["pdf","printer","PDF or print","Choose “Save as PDF” on the next screen."]]),
    ["text","file-text","Text file","Only the words."],["copy","copy","Copy as text","To paste in a message."],
    ...(canShare?[["send","share-2","Share with an app","Messages, mail, notes and more."]]:[])];
  view=kit.dialog({id:"share",title:index===undefined?"Share this chat":"Share this answer",icon:"share-2",html:`<div class="tiles one">${ways.map(w=>`<button type="button" class="tile" data-way="${w[0]}">${kit.icon(w[1])}<span><b>${w[2]}</b><small>${w[3]}</small></span></button>`).join("")}</div><p class="help">You get a file on this device. Nothing is put online, so there is no link: send the file to the people you choose.</p>`});
  view.body.onclick=async e=>{
    const way=e.target.closest("[data-way]")?.dataset.way;if(!way)return;
    view.close();
    if(way==="page")kit.saveBlob(new Blob([webPage(chat,messages)],{type:"text/html"}),fileName(chat.title,".html"));
    else if(way==="text")kit.saveBlob(new Blob([text()],{type:"text/plain"}),fileName(chat.title,".txt"));
    else if(way==="pdf")print(chat,messages);
    else if(way==="copy")try{await navigator.clipboard.writeText(text());kit.toast("Copied.");}catch{kit.toast("Copying isn’t allowed here. Use Text file.");}
    else try{await navigator.share({title:chat.title,text:text()});}catch(e){if(e.name!=="AbortError")kit.toast("Sharing didn’t work. Use Web page or Text file.");}
  };
  view.open();
}
kit.shareChat=shareChat;
kit.$("quickShare").onclick=()=>{kit.$("moreMenu").hidden=true;shareChat();};
