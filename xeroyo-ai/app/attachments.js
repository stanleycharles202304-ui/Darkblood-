// What a message carries besides its words: files, and the pictures that belong to them.
// Older chats have one file in m.file, newer ones a list in m.files.
// A damaged entry from an old backup must not keep the whole chat from opening.
export const filesOf=m=>(Array.isArray(m?.files)?m.files:[m?.file]).filter(f=>f&&typeof f==="object"&&typeof f.name==="string");
export const imagesOf=m=>[...(m?.images||[]),...filesOf(m).flatMap(f=>f.images||[])];
export const KEEP=1000000, ROOM=400000; // characters kept of one file, and given to the AI at once
export const size=n=>n<1000?n+" B":n<1e6?Math.round(n/1000)+" KB":n<1e9?(n/1e6).toFixed(n<1e7?1:0)+" MB":(n/1e9).toFixed(1)+" GB";
const count=n=>n.toLocaleString("en");
const words=t=>t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").match(/[\p{L}\p{N}_]{3,}/gu)||[];
const COMMON=new Set("the and for with this that from what which when where who why how does did are was were has have had you your can could would will please file document attached explain tell about show give find into some any all not but its there their them they than then each para que los las una del con por como".split(" "));
const OVERALL=/\b(?:summar\w*|overview|review|whole|entire|everything|main points?|key points?|tl;?dr|resum\w*)\b/i;

// Long text is cut into parts. The beginning and end always stay, the rest is chosen by the words of the
// question, or evenly when the question is about all of it. Gaps are marked, so nothing is hidden.
export function condense(text,question,room){
  if(text.length<=room)return {text,cut:false};
  const parts=[],step=Math.max(400,Math.min(3000,Math.floor(room/12)));
  for(let at=0;at<text.length;){
    let end=Math.min(text.length,at+step);
    if(end<text.length){const line=text.lastIndexOf("\n",end);if(line>at+step/2)end=line+1;}
    parts.push({at,end});at=end;
  }
  const asked=[...new Set(words(question))].filter(w=>!COMMON.has(w)),most=Math.max(3,Math.floor(room/(step+60)));
  const picked=new Set([0,1,parts.length-1]);
  if(asked.length&&!OVERALL.test(question)){
    const bags=parts.map(p=>{const n=new Map();for(const w of words(text.slice(p.at,p.end)))n.set(w,(n.get(w)||0)+1);return n;});
    const rare=new Map(asked.map(w=>{const n=bags.filter(b=>b.has(w)).length;return [w,n?Math.log(1+parts.length/n):0];}));
    const scored=bags.map((b,i)=>[i,asked.reduce((s,w)=>s+rare.get(w)*Math.min(3,b.get(w)||0),0)]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
    for(const [i] of scored){if(picked.size>=most)break;picked.add(i);}
  }
  for(let gap=parts.length/most,x=0;picked.size<most&&x<parts.length;x+=gap)picked.add(Math.floor(x));
  let out="",last=0;
  for(const i of [...picked].sort((a,b)=>a-b)){
    const {at,end}=parts[i];
    if(at>last)out+="\n[… "+count(at-last)+" characters left out here …]\n";
    out+=text.slice(at,end);last=end;
  }
  return {text:out,cut:true};
}
// The files of one message as text for the AI. Returns {text,cut:[names]}.
export function packFiles(files,question,room=ROOM){
  let text="",left=room;const cut=[];
  files.forEach((f,i)=>{
    // Small files stay whole and leave their share to the bigger ones.
    const rest=files.slice(i),smaller=rest.filter(x=>(x.text||"").length<left/rest.length).reduce((n,x)=>n+(x.text||"").length,0);
    const big=rest.filter(x=>(x.text||"").length>=left/rest.length).length;
    const whole=f.text||"",share=whole.length<left/rest.length?whole.length:Math.max(2000,Math.floor((left-smaller)/Math.max(1,big)));
    const part=condense(whole,question,share),total=f.total||whole.length;
    if(part.cut)cut.push(f.name);
    text+="\nAttached file "+f.name+(part.cut||total>whole.length?" (a long file: it has "+count(total)+" characters and only the parts below are shown. Say so when it matters for the answer.)":"")+
      (f.images?.length?" ("+f.images.length+" picture"+(f.images.length>1?"s":"")+" of it attached)":"")+"\n"+(part.text||"(no text)")+"\n";
    left=Math.max(0,left-part.text.length);
  });
  return {text,cut};
}
