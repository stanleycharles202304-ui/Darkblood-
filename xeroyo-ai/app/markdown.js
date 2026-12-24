// Turns what the AI writes into safe HTML, and keeps that fast while an answer of any length is being written.
import DOMPurify from "./vendor/purify.es.js";
import {Marked} from "./vendor/marked.esm.js";
import {publicURL} from "./research.js";
import {isPage,hasScript} from "./preview.js";
import {kit} from "./kit.js";
import "./vendor/icons-chats.js";
import {diagram} from "./diagram.js";
const {icon,escape:escapeHtml}=kit;

// Code colours and the formula writer are big, so each loads when the first code or formula appears.
let hljs=null;
const loads={};
function need(name){
  loads[name]||=import("./vendor/"+name+".js").then(m=>{
    if(name==="highlight")hljs=m.default;
    drawn.clear();
    // Finish what was shown before.
    if(hljs)document.querySelectorAll("code[data-code]").forEach(el=>{el.innerHTML=clean(paint(el.textContent,el.dataset.code));delete el.dataset.code;});
    if(globalThis.katex)document.querySelectorAll("[data-tex]").forEach(el=>{el.outerHTML=clean(formula(el.textContent,el.dataset.tex==="1"));});
  }).catch(()=>{delete loads[name];});
}
const marked=new Marked({gfm:true,breaks:true});
// Formulas: $$..$$, \\[..\\], \\(..\\) and $..$, but not prices such as $5 and $10.
const formula=(tex,display)=>{
  if(!globalThis.katex){need("katex");return `<span data-tex="${display?1:0}">${escapeHtml(tex)}</span>`;}
  try{return globalThis.katex.renderToString(tex,{displayMode:display,output:"mathml",throwOnError:true,trust:false,maxExpand:200,maxSize:20}).replace(/<annotation[\s\S]*?<\/annotation>/g,"");}
  catch{return "<code>"+escapeHtml(tex)+"</code>";}
};
marked.use({
  extensions:[
    {name:"mathBlock",level:"block",start:src=>src.match(/\$\$|\\\[/)?.index,
      tokenizer(src){const m=/^ {0,3}(?:\$\$([\s\S]{1,2000}?)\$\$|\\\[([\s\S]{1,2000}?)\\\])[ \t]*(?:\n|$)/.exec(src);if(m)return {type:"mathBlock",raw:m[0],tex:(m[1]??m[2]).trim()};},
      renderer:t=>'<p class="formula">'+formula(t.tex,true)+"</p>"},
    {name:"mathInline",level:"inline",start:src=>src.match(/\$|\\[(\[]/)?.index,
      tokenizer(src){
        const m=/^\$\$([^$]{1,800}?)\$\$/.exec(src)||/^\\\(([\s\S]{1,800}?)\\\)/.exec(src)||/^\\\[([\s\S]{1,800}?)\\\]/.exec(src)||/^\$(?!\s)((?:\\.|[^$\\\n]){0,300}?(?:\\.|[^$\\\s]))\$(?!\d)/.exec(src);
        if(!m||m[0][1]!=="$"&&m[0][0]==="$"&&!/[\\^_=+<>]|^[a-zA-Z]$/.test(m[1]))return;
        return {type:"mathInline",raw:m[0],tex:m[1].trim()};
      },
      renderer:t=>formula(t.tex,false)}
  ],
  renderer: {
    html({text}) {return escapeHtml(text);},
    image({text}) {return escapeHtml(text||"Image");},
    code({text,lang}) {
      const language=languageOf(lang),drawing=language==="mermaid"&&diagram(text);
      return `<div class="code-block${drawing?" drawn":""}"><div class="code-head">${codeHead(text,language,drawing)}</div>${drawing?`<div class="diagram">${drawing}</div>`:""}<pre><code${hljs||!/^[a-z0-9+#-]+$/.test(language)?"":` data-code="${language}"`}>${paint(text,language)}</code></pre></div>`;
    },
  },
});
const languageOf=lang=>(lang||"").trim().split(/\s+/)[0].toLowerCase().slice(0,28);
const t=text=>escapeHtml(kit.t?.(text)??text);
const codeHead=(text,language,drawing)=>`<span class="lang">${escapeHtml(drawing?"diagram":language||"code")}</span><span class="grow"></span>`+
  (isPage(language,text)?`<button class="preview-btn" data-act="preview">${hasScript(text)?icon("play")+t("Run"):icon("eye")+t("Preview")}</button>`:"")+
  (drawing?`<button data-act="source" title="${t("Show the text of this diagram")}" aria-label="${t("Show the text of this diagram")}">${icon("code-xml")}</button>`:"")+
  `<button data-act="wrap" title="${t("Wrap long lines")}" aria-label="${t("Wrap long lines")}">${icon("text-wrap")}</button>`+
  `<button title="${t("Download code")}" aria-label="${t("Download code")}" data-act="download">${icon("download")}<span>${t("Save")}</span></button>`+
  `<button data-act="copy">${icon("copy")}<span>${t("Copy")}</span></button>`;
// Colours code in pieces of whole lines. Each piece is a block of its own, so adding a line to long code stays cheap.
const PIECE=3000,LONG=12000;
function colour(text,language,before=""){
  if(language==="html"||language==="htm"){
    // A piece can begin inside a script or a style sheet.
    const inside=tag=>before.lastIndexOf("<"+tag)>before.lastIndexOf("</"+tag);
    language=inside("script")?"javascript":inside("style")?"css":"html";
  }
  if(text.length>LONG*2||!/^[a-z0-9+#-]+$/.test(language))return escapeHtml(text);
  if(!hljs)need("highlight");
  if(!hljs?.getLanguage(language))return escapeHtml(text);
  try{return hljs.highlight(text,{language,ignoreIllegals:true}).value;}catch{return escapeHtml(text);}
}
// The end of the next piece: at an empty line if there is one, otherwise at any line end. -1: wait for more.
function pieceEnd(text,from){
  if(text.length-from<PIECE)return -1;
  let at=text.lastIndexOf("\n\n",from+PIECE);
  if(at>from+PIECE/3)return at+2;
  at=text.indexOf("\n",from+PIECE-1);
  return at<0?-1:at+1;
}
function paint(text,language){
  if(text.length<LONG)return colour(text,language);
  let html="",from=0,to;
  while((to=pieceEnd(text,from))>0){html+=`<span class="piece">${colour(text.slice(from,to),language,text.slice(0,from))}</span>`;from=to;}
  return html+`<span class="piece">${colour(text.slice(from),language,text.slice(0,from))}</span>`;
}
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") { if(!publicURL(node.getAttribute("href")))node.removeAttribute("href"); node.setAttribute("target", "_blank"); node.setAttribute("rel", "noopener noreferrer"); }
});
const clean=html=>DOMPurify.sanitize(html,{ADD_ATTR:["target"],FORBID_TAGS:["style","form","input","img","video","audio","iframe","foreignObject"],FORBID_ATTR:["style","id","name"]});
// The AI may end an answer with <next>question|question</next>. That is not part of the text: see messages.js.
export function splitNext(text){
  let at=text.lastIndexOf("<next>");
  // Some models close each question on its own and write several in a row.
  for(let back;at>0&&(back=text.lastIndexOf("<next>",at-1))>=0&&/^<next>[^\n]{0,300}<\/next>\s*$/.test(text.slice(back,at));)at=back;
  if(at<0||text.length-at>900||!(/(?:^|\n)\s*$/.test(text.slice(Math.max(0,at-20),at))||/<\/next>\s*$/.test(text)))return {text,next:[]};
  if((text.slice(0,at).match(/^\s*```/gm)||[]).length%2)return {text,next:[]}; // It is code.
  // Some models put marks of their own between the questions, or forget the bars.
  const list=text.slice(at+6).replace(/<\/?[next]{0,4}>?\s*$/,"").replace(/<\/?(?:[\w-]+:)?(?:parameter|tool_call|function|invoke)>?|<\/?[\w:|-]{1,30}>/g,"|").replace(/([?!])(?=\p{Lu})/gu,"$1|").split(/[|\n]/).map(q=>q.replace(/^\s*(?:[-*]|\d+[.)])\s*/,"").replace(/[<>*_`]/g,"").trim()).filter(q=>q.length>3&&q.length<120);
  return {text:text.slice(0,at).trimEnd(),next:[...new Set(list)].slice(0,3)};
}
// Separates the thinking of the AI from its answer, and puts the marks back around a page that came without them.
function prepare(text){
  let thinking="",body=text;
  if(body.includes("\r"))body=body.replace(/\r\n?/g,"\n");
  if(body.includes("<next>"))body=splitNext(body).text;
  if(body.includes("<think>"))body=body.replace(/<think>([\s\S]*?)(<\/think>|$)/g,(_,inner)=>{thinking+=inner;return "";});
  body=body.trim();
  // Some models forget the marks around a page: without them there would be no Run button.
  const page=/<!doctype html/i.exec(body);
  if(page&&(body.slice(0,page.index).match(/^\s*```/gm)||[]).length%2===0){
    const end=body.toLowerCase().lastIndexOf("</html>"),stop=end<0?body.length:end+7;
    body=body.slice(0,page.index)+"\n```html\n"+body.slice(page.index,stop)+(end<0?"":"\n```\n"+body.slice(stop).replace(/^\s*```[ \t]*(?:\n|$)/,""));
  }
  return {body,thinking:thinking.trim()};
}
const thought=text=>text?`<details class="think"><summary>${t("Thinking")}</summary>${escapeHtml(text)}</details>`:"";
const drawn=new Map(); // Long answers that were rendered before, so opening a chat again is quick.
export function renderMarkdown(text){
  if(drawn.language!==document.documentElement.lang){drawn.clear();drawn.language=document.documentElement.lang;}
  const known=drawn.get(text);
  if(known)return known;
  const {body,thinking}=prepare(text),html=clean(thought(thinking)+marked.parse(body));
  if(text.length>1500){
    drawn.set(text,html);
    if(drawn.size>80)drawn.delete(drawn.keys().next().value);
  }
  return html;
}
export const plainText=md=>splitNext(md).text.replace(/<think>[\s\S]*?(<\/think>|$)/g,"").replace(/```[\s\S]*?```/g," (code) ").replace(/^[\s|:-]+$/gm,"").replace(/^\s*(?:#{1,6}|[-*+>])\s+/gm,"").replace(/[*_`]/g,"").replace(/\s*\|\s*/g," ").trim();

// ---------------------------------------------------------------- an answer that is being written
// Finished parts are drawn once and not touched again; only the last part is drawn anew. So the work for each
// frame does not grow with the answer, and buttons, selections and scrolled code above it stay as they are.
export function liveAnswer(md,{text,top=()=>"",after=()=>{}}){
  let frame=0,timer=0,pause=0,head="",done="",fixed=0,code=null;
  const nodes=html=>{const t=document.createElement("template");t.innerHTML=html;return t.content;};
  const cut=()=>{while(md.childNodes.length>fixed)md.lastChild.remove();};
  const fix=html=>{cut();md.append(nodes(html));fixed=md.childNodes.length;};
  const closing=(mark,flags)=>new RegExp("^ {0,3}"+mark[0]+"{"+mark.length+",}[ \\t]*$",flags);
  // Code that is still being written: new text goes to the end, whole pieces get their colours once.
  // Returns where the code ends in the text, or 0.
  function writeCode(rest,final){
    const {open,language,pre,last}=code,from=rest.lastIndexOf("\n",Math.max(open.length-1,code.seen-1))+1;
    const end=closing(code.mark,"m").exec(rest.slice(from)),stop=end?from+end.index:rest.length;
    const source=rest.slice(open.length,end?Math.max(open.length,stop-1):stop).replace(final?/\n$/:"",""),near=pre.scrollHeight-pre.scrollTop-pre.clientHeight<60;
    code.seen=rest.length;
    for(let to;(to=pieceEnd(source,code.at))>0;code.at=to)
      last.insertAdjacentHTML("beforebegin",`<span class="piece">${colour(source.slice(code.at,to),language,source.slice(0,code.at))}</span>`);
    last.innerHTML=colour(source.slice(code.at),language,source.slice(0,code.at));
    if(!end&&!final){if(near)pre.scrollTop=pre.scrollHeight;return 0;}
    const box=pre.parentElement,drawing=language==="mermaid"&&diagram(source);
    if(source.length<LONG||code.plain&&hljs)pre.firstChild.innerHTML=paint(source,language);
    if(!hljs&&/^[a-z0-9+#-]+$/.test(language))pre.firstChild.dataset.code=language; // need() adds the colours.
    box.querySelector(".code-head").innerHTML=codeHead(source,language,drawing);
    box.classList.remove("writing");
    if(drawing){box.classList.add("drawn");pre.before(nodes(`<div class="diagram">${clean(drawing)}</div>`));}
    code=null;fixed=md.childNodes.length;
    return end?stop+end[0].length:rest.length;
  }
  function draw(){
    cancelAnimationFrame(frame);clearTimeout(timer);frame=timer=0;
    const began=performance.now();
    let raw=text();
    // Hold back the beginning of a <next> line until it is clear what it is.
    const line=raw.slice(raw.lastIndexOf("\n")+1).trim();
    if(line&&"<next>".startsWith(line))raw=raw.slice(0,raw.lastIndexOf("\n")+1);
    const {body,thinking}=prepare(raw),start=top()+thought(thinking);
    if(start!==head||!body.startsWith(done)){md.replaceChildren();done="";fixed=0;code=null;head=start;fix(start);}
    let rest=body.slice(done.length);
    if(code){
      const end=writeCode(rest);
      done+=rest.slice(0,end);rest=rest.slice(end);
    }
    if(!code){
      const tokens=marked.lexer(rest);
      let keep=tokens.length-1;
      while(keep>0&&tokens[keep].type==="space")keep--;
      if(keep>0){
        const ready=tokens.slice(0,keep).map(t=>t.raw).join("");
        // Leave them for later in the rare case that they are not exactly the text itself.
        if(rest.startsWith(ready)){fix(clean(marked.parse(ready)));done+=ready;rest=rest.slice(ready.length);}
      }
      const fence=/^ {0,3}(`{3,}|~{3,})([^\n`]*)\n/.exec(rest);
      if(fence&&tokens[keep].type==="code"&&!closing(fence[1],"m").test(rest.slice(fence[0].length))){
        const language=languageOf(fence[2]);
        cut();
        md.append(nodes(`<div class="code-block writing"><div class="code-head"><span class="lang">${escapeHtml(language||"code")}</span></div><pre><code><span class="piece"></span></code></pre></div>`));
        const pre=md.lastElementChild.querySelector("pre");
        code={open:fence[0],mark:fence[1],language,pre,last:pre.firstChild.firstChild,at:0,seen:0,plain:!hljs};
        writeCode(rest);
      }else{
        // Replace only what changed in the last part.
        const next=[...nodes(clean(marked.parse(rest))).childNodes];
        next.forEach((node,i)=>{
          const old=md.childNodes[fixed+i];
          if(!old)md.append(node);else if(!old.isEqualNode(node))old.replaceWith(node);
        });
        while(md.childNodes.length>fixed+next.length)md.lastChild.remove();
      }
    }
    after();
    // On a slow device, leave time between two drawings for scrolling and typing.
    const ms=performance.now()-began;pause=ms>8?Math.min(ms*2,300):0;
  }
  return {
    draw,
    // The text is complete. What is on the screen now stays there.
    finish(){draw();if(code){const {body}=prepare(text());writeCode(body.slice(done.length),true);done=body;}},
    soon(){
      if(frame||timer)return;
      if(pause)timer=setTimeout(()=>{timer=0;frame=requestAnimationFrame(draw);},pause);
      else frame=requestAnimationFrame(draw);
    },
    stop(){cancelAnimationFrame(frame);clearTimeout(timer);frame=timer=0;}
  };
}
