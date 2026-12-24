// Draws simple Mermaid diagrams (flowcharts and sequence diagrams) as SVG. Anything it does not know stays text.
import {kit} from "./kit.js";
const LIMIT=60,LINE=19,esc=kit.escape;
const tidy=t=>t.trim().replace(/^"([\s\S]*)"$/,"$1").replace(/<br\s*\/?>/gi,"\n").replace(/&quot;|#quot;/g,'"').replace(/\*\*|`/g,"").trim();
// A rough width is enough: the box gets some room around the words.
const wide=t=>[...t].reduce((n,c)=>n+(/[\u2e80-\uffff]/.test(c)?14:/[mwMW@]/.test(c)?11:/[ilj.,:;|!' ]/.test(c)?4.5:/[A-Z]/.test(c)?9.5:7.8),0);
function wrap(text,max=24){
  const out=[];
  for(const part of text.split("\n")){
    let line="";
    for(const word of part.split(/\s+/)){if(line&&(line+" "+word).length>max){out.push(line);line=word;}else line=line?line+" "+word:word;}
    out.push(line);
  }
  return out.slice(0,6);
}
const words=(lines,x,y,name="")=>lines.map((t,i)=>`<text class="${name}" text-anchor="middle" x="${x}" y="${Math.round(y+(i-(lines.length-1)/2)*LINE+5)}">${esc(t)}</text>`).join("");
const head=(x,y,dx,dy)=>{const l=Math.hypot(dx,dy)||1,a=dx/l,b=dy/l;return `<path class="tip" d="M${x} ${y}L${x-9*a-5*b} ${y-9*b+5*a}L${x-9*a+5*b} ${y-9*b-5*a}Z"/>`;};
const svg=(w,h,body)=>`<svg class="chart" role="img" aria-label="Diagram" viewBox="0 0 ${Math.ceil(w)} ${Math.ceil(h)}" width="${Math.ceil(w)}" height="${Math.ceil(h)}">${body}</svg>`;

export function diagram(source){
  try{
    const lines=source.split("\n").map(l=>l.trim()).filter(l=>l&&!l.startsWith("%%"));
    if(/^(?:graph|flowchart)\b/i.test(lines[0]||""))return flow(lines);
    if(/^sequenceDiagram\b/i.test(lines[0]||""))return sequence(lines.slice(1));
  }catch{/* Shown as text. */}
  return "";
}

const SHAPES=[["((","))","round"],["([","])","round"],["[(",")]","round"],["[[","]]","box"],["[/","/]","box"],["{{","}}","choice"],["[","]","box"],["(",")","soft"],["{","}","choice"],[">","]","box"]];
function flow(lines){
  const across=/\b(?:LR|RL)\b/.test(lines[0]),nodes=new Map(),edges=[];
  const body=[lines[0].replace(/^\w+\s*(?:TB|TD|BT|LR|RL)?/i,""),...lines.slice(1)].flatMap(splitLine);
  for(let line of body){
    if(!line||/^(?:subgraph|end|style|classDef|class|linkStyle|click|direction)\b/.test(line))continue;
    let before=null,edge=null;
    while(line){
      const group=[];
      for(;;){
        const m=/^([\p{L}\p{N}_][\p{L}\p{N}_.]*(?:-[\p{L}\p{N}_]+)*)\s*/u.exec(line);
        if(!m)return "";
        line=line.slice(m[0].length);
        const node=nodes.get(m[1])||{id:m[1],text:m[1],shape:"box"};nodes.set(m[1],node);group.push(node);
        const s=SHAPES.find(s=>line.startsWith(s[0]));
        if(s){
          const quoted=line[s[0].length]==='"'?line.indexOf('"',s[0].length+1):0,end=line.indexOf(s[1],quoted);
          if(end<0||quoted<0)return "";
          node.text=tidy(line.slice(s[0].length,end))||m[1];node.shape=s[2];line=line.slice(end+s[1].length).trim();
        }
        line=line.replace(/^:::\w+\s*/,"");
        if(!line.startsWith("&"))break;
        line=line.slice(1).trim();
      }
      if(before)for(const a of before)for(const b of group)edges.push({a,b,...edge});
      if(!line)break;
      const m=/^<?(?:(--|==|-\.)\s*([^-=.>|][^>|]*?)\s*(-->|---|==>|===|\.->|\.-)|(-{2,}[>xo]?|={2,}>?|-\.+->?))\s*(?:\|([^|]*)\|)?\s*/.exec(line);
      if(!m)return "";
      const kind=m[3]||m[4];
      edge={label:tidy(m[2]||m[5]||""),dash:kind.includes("."),plain:!/[>xo]$/.test(kind)};
      line=line.slice(m[0].length);before=group;
      if(!line)return "";
    }
  }
  const all=[...nodes.values()];
  if(!all.length||all.length>LIMIT)return "";
  // Which row: one below the lowest node that points here. Arrows that go back up don't count.
  const out=new Map(all.map(n=>[n,[]])),state=new Map();
  for(const e of edges)if(e.a!==e.b)out.get(e.a).push(e);
  const visit=n=>{state.set(n,1);for(const e of out.get(n)){if(state.get(e.b)===1)e.back=true;else if(!state.has(e.b))visit(e.b);}state.set(n,2);};
  all.forEach(n=>state.has(n)||visit(n));
  all.forEach(n=>n.row=0);
  for(let i=0,moved=true;moved&&i<=all.length;i++){moved=false;for(const e of edges)if(!e.back&&e.a!==e.b&&e.b.row<e.a.row+1){e.b.row=e.a.row+1;moved=true;}}
  const rows=[];
  for(const n of all){
    n.lines=wrap(n.text);n.w=Math.max(64,Math.max(...n.lines.map(wide))+(n.shape==="choice"?56:34));n.h=n.lines.length*LINE+(n.shape==="choice"?40:24);
    (rows[n.row]||=[]).push(n);
  }
  // Long arrows get an empty place in each row they pass, so they go around the boxes.
  for(const e of edges){
    e.via=[];
    if(e.back||e.a===e.b)continue;
    for(let r=e.a.row+1;r<e.b.row;r++){const spot={w:16,h:16,row:r,empty:true};rows[r].push(spot);e.via.push(spot);}
    let last=e.a;for(const n of [...e.via,e.b]){(n.from||=[]).push(last);(last.to||=[]).push(n);last=n;}
  }
  const place=()=>rows.forEach(r=>r.forEach((n,i)=>n.at=i-(r.length-1)/2));
  place();
  for(let turn=0;turn<8;turn++){
    const near=turn%2?"to":"from";
    for(const r of turn%2?[...rows].reverse():rows){
      for(const n of r)n.want=n[near]?.length?n[near].reduce((s,x)=>s+x.at,0)/n[near].length:n.at;
      r.sort((x,y)=>x.want-y.want);r.forEach((n,i)=>n.at=i-(r.length-1)/2);
    }
  }
  const side=n=>across?n.h:n.w,deep=n=>across?n.w:n.h,GAP=across?22:26;
  const total=r=>r.reduce((s,n)=>s+side(n)+GAP,-GAP),widest=Math.max(...rows.map(total));
  let far=16;
  for(const r of rows){
    const depth=Math.max(...r.map(deep));let at=(widest-total(r))/2+16;
    for(const n of r){const c=at+side(n)/2,d=far+depth/2;[n.x,n.y]=across?[d,c]:[c,d];at+=side(n)+GAP;}
    far+=depth+(across?Math.max(52,...edges.filter(e=>e.label&&r.includes(e.a)).map(e=>wide(e.label)+34)):50);
  }
  let w=across?far-20:widest+32,h=across?widest+32:far-34;
  let paths="",labels="";
  const spot=(n,end)=>across?[n.x+(end?-1:1)*(n.empty?0:n.w/2),n.y]:[n.x,n.y+(end?-1:1)*(n.empty?0:n.h/2)];
  for(const e of edges){
    let d,tip,mid;
    if(e.back||e.a===e.b){
      // Back to an earlier step: around the outside.
      const off=(across?h:w)+14;
      if(across){const [x,y]=[e.a.x,e.a.y+e.a.h/2],[u,v]=[e.b.x+(e.a===e.b?18:0),e.b.y+e.b.h/2];d=`M${x} ${y}C${x} ${off+10} ${u} ${off+10} ${u} ${v}`;tip=[u,v,0,-1];mid=[(x+u)/2,off-2];h=off+12;}
      else{const [x,y]=[e.a.x+e.a.w/2,e.a.y],[u,v]=[e.b.x+e.b.w/2,e.b.y+(e.a===e.b?12:0)];d=`M${x} ${y}C${off+14} ${y} ${off+14} ${v} ${u} ${v}`;tip=[u,v,-1,0];mid=[off-2,(y+v)/2];w=off+16+(e.label?wide(e.label)/2:0);}
    }else{
      const stops=[e.a,...e.via,e.b];d="";
      for(let i=0;i+1<stops.length;i++){
        const [x,y]=spot(stops[i],false),[u,v]=spot(stops[i+1],true),bend=(across?u-x:v-y)/2;
        d+=(d?"L":"M")+`${x} ${y}`+(across?`C${x+bend} ${y} ${u-bend} ${v} ${u} ${v}`:`C${x} ${y+bend} ${u} ${v-bend} ${u} ${v}`);
        if(!i)mid=[(x+u)/2,(y+v)/2];
        tip=[u,v,across?1:0,across?0:1];
      }
    }
    paths+=`<path class="line${e.dash?" dash":""}" d="${d}"/>`+(e.plain?"":head(...tip));
    if(e.label){const l=wide(e.label)+12;labels+=`<rect class="tag" x="${mid[0]-l/2}" y="${mid[1]-11}" width="${l}" height="22" rx="6"/>`+words([e.label],mid[0],mid[1]-1,"small");}
  }
  const boxes=all.map(n=>(n.shape==="choice"?`<path class="box choice" d="M${n.x} ${n.y-n.h/2-4}L${n.x+n.w/2+4} ${n.y}L${n.x} ${n.y+n.h/2+4}L${n.x-n.w/2-4} ${n.y}Z"/>`:
    `<rect class="box" x="${n.x-n.w/2}" y="${n.y-n.h/2}" width="${n.w}" height="${n.h}" rx="${n.shape==="round"?n.h/2:n.shape==="soft"?14:7}"/>`)+words(n.lines,n.x,n.y)).join("");
  return svg(w,h,paths+boxes+labels);
}
// Several statements on one line are divided by ";", but not inside quotes or brackets.
function splitLine(line){
  const out=[""];let depth=0,quote=false;
  for(const c of line){
    if(c==='"')quote=!quote;else if(!quote&&"[({".includes(c))depth++;else if(!quote&&"])}".includes(c))depth--;
    if(c===";"&&!quote&&depth<=0)out.push("");else out[out.length-1]+=c;
  }
  return out.map(s=>s.trim());
}

function sequence(lines){
  const people=new Map(),steps=[];
  const person=(id,text=id)=>{id=id.trim();if(!people.has(id))people.set(id,{lines:wrap(tidy(text),18)});return people.get(id);};
  for(const line of lines){
    let m=/^(?:participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/i.exec(line);
    if(m){person(m[1],m[2]);continue;}
    if(/^(?:autonumber|activate|deactivate)\b/i.test(line))continue;
    m=/^(.+?)\s*(--?)(>>|>|x|\))\s*[+-]?\s*([^:]+?)\s*:\s*(.*)$/.exec(line);
    if(m){steps.push({a:person(m[1]),b:person(m[4]),dash:m[2]==="--",lines:wrap(tidy(m[5]),30)});continue;}
    m=/^note\s+(?:over|left of|right of)\s+([^:,]+)(?:,([^:]+))?\s*:\s*(.*)$/i.exec(line);
    if(!m)return "";
    steps.push({note:true,a:person(m[1]),b:person(m[2]||m[1]),lines:wrap(tidy(m[3]),26)});
  }
  const all=[...people.values()];
  if(!steps.length||all.length>10||steps.length>LIMIT)return "";
  const gap=Math.max(150,...steps.map(s=>Math.max(...s.lines.map(wide))+36)),room=Math.min(gap,270);
  all.forEach((p,i)=>{p.w=Math.max(80,Math.max(...p.lines.map(wide))+28);p.x=16+Math.max(p.w,room*.7)/2+i*Math.max(room,p.w+20);});
  const top=16+Math.max(...all.map(p=>p.lines.length))*LINE+22;let y=top+14,body="";
  for(const s of steps){
    const tall=s.lines.length*LINE;
    if(s.note){
      const l=Math.max(...s.lines.map(wide))+24,x=(s.a.x+s.b.x)/2;
      body+=`<rect class="note" x="${x-l/2}" y="${y}" width="${l}" height="${tall+12}" rx="7"/>`+words(s.lines,x,y+tall/2+6,"small");y+=tall+30;continue;
    }
    y+=tall;
    if(s.a===s.b){body+=words(s.lines,s.a.x+34,y-tall/2-4,"small")+`<path class="line${s.dash?" dash":""}" d="M${s.a.x} ${y}h38v20h-38"/>`+head(s.a.x,y+20,-1,0);y+=44;continue;}
    const way=Math.sign(s.b.x-s.a.x);
    body+=words(s.lines,(s.a.x+s.b.x)/2,y-tall/2-4,"small")+`<path class="line${s.dash?" dash":""}" d="M${s.a.x} ${y}H${s.b.x}"/>`+head(s.b.x,y,way,0);y+=22;
  }
  const last=all.at(-1),w=Math.max(last.x+Math.max(last.w,room*.7)/2+16,last.x+120);
  const names=all.map(p=>`<path class="life" d="M${p.x} ${top}V${y}"/><rect class="box" x="${p.x-p.w/2}" y="16" width="${p.w}" height="${top-16}" rx="9"/>`+words(p.lines,p.x,8+top/2)).join("");
  return svg(w,y+12,names+body);
}
