// The app in every language. Texts are looked up by their English wording, at the moment they appear on the screen, so
// every part of the app can keep writing plain English. A text without a translation simply stays English.
//
// Twelve languages are built in (i18n-table.js). For the others, and for texts the table does not have yet, the AI
// translates the list in i18n-texts.js once. That list comes from the source code: nothing people type is ever sent.
import {kit} from "./kit.js";
import {match,known,isRtl,englishName,regional,detect} from "./languages.js";
import {askSmart} from "./brain.js";

const store={get(k){try{return localStorage.getItem(k);}catch{return null;}},set(k,v){try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v);}catch{}}};
export const deviceLanguage=()=>{for(const tag of navigator.languages||[navigator.language])if(match(tag||""))return match(tag);return "en";};
export const chosenLanguage=()=>store.get("xeroyo.language")||""; // "" follows the device
let code="en",words=new Map(),patterns=[],own=new Set(); // own: texts of the app without a translation yet
const listeners=[];
export const language=()=>code;
export const locale=()=>regional(code,navigator.languages||[]);
export const onLanguage=f=>{listeners.push(f);};

// ---------------------------------------------------------------- looking up a text
const tidy=s=>s.replace(/\s+/g," ").trim();
const marks=s=>(s.match(/\{\d+\}/g)||[]).sort().join();
function setWords(entries){
  words=new Map(entries);patterns=[];
  for(const [en,out] of words){
    if(!en.includes("{1}"))continue;
    const order=[...en.matchAll(/\{(\d+)\}/g)].map(m=>m[1]);
    patterns.push({order,out,size:en.length,test:new RegExp("^"+en.replace(/[.*+?^$()|[\]\\]/g,"\\$&").replace(/\{\d+\}/g,"(.+?)")+"$","s")});
  }
  patterns.sort((a,b)=>b.size-a.size);
}
function look(text,deep=0){
  const exact=words.get(text);
  if(exact)return exact;
  // "Read replies aloud" is a text of its own, not "Read {1}".
  if(text.length>900||!/[A-Za-z]/.test(text)||own.has(text))return null;
  if(text.endsWith("…")){const stem=look(text.slice(0,-1),2);if(stem)return stem+"…";}
  if(deep>1)return null;
  for(const p of patterns){
    const m=p.test.exec(text);
    if(m)return p.out.replace(/\{(\d+)\}/g,(_,n)=>{const part=m[p.order.indexOf(n)+1]??"";return look(part,deep+1)||part;});
  }
  return null;
}
// t("Delete all {n} chats?",{n:3}): the text in the language of the app, with the values filled in.
export function t(text,values){
  let n=0;const names=[];
  const key=values?text.replace(/\{(\w+)\}/g,(_,name)=>{names.push(name);return "{"+(++n)+"}";}):text;
  const out=code==="en"?key:words.get(key)||(values?key:look(tidy(key))||key);
  return values?out.replace(/\{(\d+)\}/g,(_,i)=>String(values[names[i-1]]??"")):out;
}

// ---------------------------------------------------------------- the screen
// What people or models wrote is never touched.
const RAW=".md,.bubble,.chat-item .title,#displayName,#profileName,.initial,.file-chip,.gen-caption,.sources,#callHeard,#callSaid,[data-raw],[translate=no],script,style,code,pre,svg";
const ATTRIBUTES=["placeholder","aria-label","title","alt","data-prompt"];
const shown=new WeakMap(); // text node -> {en,out}; element -> {attribute:{en,out}}
function change(value,seen){
  if(seen&&value===seen.out)value=seen.en; // our own translation: start again from the English text
  const key=tidy(value);
  if(!key)return null;
  const found=code==="en"?null:look(key);
  if(!found&&!seen)return null;
  return {en:value,out:found?value.match(/^\s*/)[0]+found+value.match(/\s*$/)[0]:value};
}
function textNode(node){
  const parent=node.parentElement;
  if(!parent||parent.localName==="textarea"||parent.closest(RAW))return;
  // Settings are found by their heading, see kit.setting().
  if(parent.classList.contains("section-title"))parent.dataset.section||=node.data.trim();
  const next=change(node.data,shown.get(node));
  if(!next)return;
  shown.set(node,next);
  if(node.data!==next.out)node.data=next.out;
}
function attributes(el,only){
  if(el.closest(RAW))return;
  const seen=shown.get(el)||{};
  for(const name of only?[only]:ATTRIBUTES){
    if(!el.hasAttribute(name))continue;
    const next=change(el.getAttribute(name),seen[name]);
    if(!next)continue;
    seen[name]=next;shown.set(el,seen);
    if(el.getAttribute(name)!==next.out)el.setAttribute(name,next.out);
  }
}
function pass(root){
  if(root.nodeType===3)return textNode(root);
  if(root.nodeType!==1||root.matches(RAW))return;
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{acceptNode:n=>n.nodeType===1&&n.matches(RAW)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  for(let n=root;n;n=walk.nextNode())n.nodeType===3?textNode(n):attributes(n);
}
const watcher=new MutationObserver(list=>{
  for(const m of list){
    if(m.type==="characterData")textNode(m.target);
    else if(m.type==="attributes")attributes(m.target,m.attributeName);
    else m.addedNodes.forEach(pass);
  }
});
function paint(){
  watcher.disconnect();
  document.documentElement.lang=code;document.documentElement.dir=isRtl(code)?"rtl":"ltr";
  pass(document.body);
  if(code!=="en")watcher.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRIBUTES});
}

// ---------------------------------------------------------------- languages that are not built in
const cacheKey=c=>"xeroyo.words."+c;
const cached=c=>{try{const o=JSON.parse(store.get(cacheKey(c)));return o&&typeof o==="object"?Object.entries(o).filter(([k,v])=>fits(k,v)):[];}catch{return [];}};
export function fits(en,out){
  return typeof out==="string"&&!!out.trim()&&!/[<>\n]/.test(out)&&marks(en)===marks(out)&&out.length<en.length*4+30;
}
// Languages that detect() can't mix up with a sister language.
const TELLABLE=new Set("fr de it pl tr fi hu vi ja ko zh zh-Hant ru uk ar fa ur hi he el th bn ta te gu kn ml pa si my km lo ka hy am".split(" "));
export async function translateTexts(list,aim,signal){
  const target=englishName(aim);
  const ask=`Translate these texts of the user interface of the app "Xeroyo" from English into ${target}. They are buttons, labels and short messages: use the usual words of apps in ${target}, keep labels short, and address one person in a friendly way. Keep {1}, {2}, names, file types and symbols such as → and … exactly. Reply with only a JSON object that has the same keys and the translations as values.`;
  let text="";
  for await(const piece of askSmart([{role:"system",content:ask},{role:"user",content:JSON.stringify(Object.fromEntries(list.map((s,i)=>[i+1,s])))}],{signal,onRestart:()=>{text="";}}))text+=piece;
  const from=text.indexOf("{"),to=text.lastIndexOf("}");
  const out=JSON.parse(text.slice(from,to+1));
  // Some free models answer in a neighbouring language: Japanese for Korean, for example.
  const found=detect(Object.values(out).join(". "));
  if(found.sure&&TELLABLE.has(aim)&&found.code!==aim)return [];
  return list.map((en,i)=>[en,out[i+1]]).filter(([en,v])=>fits(en,v));
}
let filling=null;
const BUSY="The AI can’t translate right now, so parts of the app stay in English until you open it again.";
async function fill(target,progress){
  filling?.abort();
  const mine=filling=new AbortController();
  const {keys,texts}=await table(),missing=[...new Set([...keys,...texts])].filter(s=>!words.has(s));
  if(!missing.length)return;
  if(navigator.onLine===false){if(progress)kit.toast?.(BUSY,5000);return;}
  const batches=[];let size=1e9;
  for(const s of missing){if(size>3400||batches.at(-1).length>=80){batches.push([]);size=0;}batches.at(-1).push(s);size+=s.length;}
  const total=batches.length;let done=0,misses=0;progress?.(0);
  await Promise.all([0,1,2].map(async()=>{
    while(batches.length&&!mine.signal.aborted){
      const batch=batches.shift();
      for(let round=0;round<2;round++)try{
        const got=await translateTexts(batch,target,mine.signal);
        if(mine.signal.aborted||code!==target)return;
        misses=0;
        if(!got.length)continue; // in the wrong language: once more
        const all=[...words,...got];setWords(all);paint();
        store.set(cacheKey(target),JSON.stringify(Object.fromEntries([...cached(target),...got])));
        break;
      }catch(e){
        if(mine.signal.aborted)return;
        // No service answers: asking for thirty more parts would not help.
        if(!(e instanceof SyntaxError)&&++misses>2){mine.abort();if(progress){progress(1);kit.toast?.(BUSY,5000);}return;}
      }
      progress?.(++done/total);
    }
  }));
  if(mine.signal.aborted)return;
  listeners.forEach(f=>f(code));
  if(!(await table()).of(target).length)kit.toast?.("The AI translated the app. It can contain mistakes.",5000);
}
let rows;
const table=()=>rows||=Promise.all([import("./i18n-table.js"),import("./i18n-texts.js").catch(()=>({default:[]}))]).then(([m,{default:texts}])=>{
  own=new Set(texts);
  const lines=m.default.trim().split("\n").map(l=>l.split("|"));
  return {texts,keys:lines.map(l=>l[0]),of:c=>{const i=m.LANGS.indexOf(c)+1;return i?lines.map(l=>[l[0],l[i]]):[];}};
}).catch(()=>{rows=null;return {texts:[],keys:[],of:()=>[]};});

// ---------------------------------------------------------------- choosing
let turn=0;
async function use(next,progress){
  const mine=++turn,rowsOf=next==="en"?null:(await table()).of(next);
  if(mine!==turn)return;
  filling?.abort();code=next;
  setWords(rowsOf?[...cached(next),...rowsOf]:[]);
  paint();listeners.forEach(f=>f(code));
  if(code==="en")return;
  // Built-in languages only lack rare texts: those wait until the app has settled.
  const later=rowsOf.length&&!progress?6000:0;
  await new Promise(r=>setTimeout(r,later));
  if(mine===turn)await fill(next,rowsOf.length?undefined:progress).catch(()=>{});
}
// setLanguage("es"), or "" to follow the device. progress(0..1) is called while the AI translates.
export function setLanguage(next,progress=()=>{}){
  store.set("xeroyo.language",next||null);
  return use(next||deviceLanguage(),progress);
}
export const ready=use(known(chosenLanguage())?chosenLanguage():deviceLanguage());
Object.assign(kit,{t,language,locale,onLanguage,
  // The same digits everywhere: most numbers on the screen (times, sizes, scores) are written as 0 to 9.
  number:(n,options)=>new Intl.NumberFormat(locale(),{numberingSystem:"latn",...options}).format(n),
  date:(d,options={dateStyle:"medium"})=>new Intl.DateTimeFormat(locale(),{numberingSystem:"latn",...options}).format(d)});
