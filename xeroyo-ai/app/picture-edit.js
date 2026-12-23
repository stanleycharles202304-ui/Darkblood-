// Real edits of a picture, done on the device: crop, turn, light, text and removing a plain background.
// People can ask for them in words, or use the editor. Painting something new is the job of pictures.js.
import {kit,hooks} from "./kit.js";
import {isCoding} from "./research.js";
import {isPicture} from "./files.js";
const MOST=2048,clamp=(v,a=0,b=255)=>v<a?a:v>b?b:v;
const sheet=(w,h)=>{const c=document.createElement("canvas");c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;};
const copy=c=>{const n=sheet(c.width,c.height);n.getContext("2d").drawImage(c,0,0);return n;};
export async function toCanvas(url,most=MOST){
  const img=new Image();
  await new Promise((ok,bad)=>{img.onload=ok;img.onerror=()=>bad(new Error("Couldn’t open that picture."));img.src=url;});
  const s=Math.min(1,most/Math.max(img.width,img.height)),c=sheet(img.width*s,img.height*s);
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);return c;
}
// PNG only when parts are see-through: JPEG is much smaller.
export function toURL(c){
  const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let clear=false;
  for(let i=3;i<d.length&&!clear;i+=4)clear=d[i]<255;
  return clear?c.toDataURL("image/png"):c.toDataURL("image/jpeg",.92);
}
// ---------------------------------------------------------------- the edits
const SHAPES={square:1,"16:9":16/9,"9:16":9/16,"4:3":4/3,"3:4":3/4,wide:16/9,tall:9/16};
const NAMES={red:"#e5484d",orange:"#f2994a",yellow:"#f7d154",green:"#3fa66b",blue:"#3b82f6",purple:"#8b5cf6",pink:"#ec6ea8",white:"#ffffff",black:"#000000",gray:"#8a9094",grey:"#8a9094",brown:"#8a5a3c",gold:"#d9a441",navy:"#1e3a5f"};
const colour=(name,otherwise)=>/^#[0-9a-f]{6}$/i.test(name||"")?name:NAMES[String(name||"").toLowerCase()]||otherwise;
export const EDITS={
  turn(c,{amount=90}){
    const deg=((Math.round(amount/90)*90)%360+360)%360,side=deg%180!==0,n=sheet(side?c.height:c.width,side?c.width:c.height),g=n.getContext("2d");
    g.translate(n.width/2,n.height/2);g.rotate(deg*Math.PI/180);g.drawImage(c,-c.width/2,-c.height/2);return n;
  },
  flip(c,{where="sideways"}){
    const n=sheet(c.width,c.height),g=n.getContext("2d"),up=/vert|up|top/.test(where);
    g.translate(up?0:c.width,up?c.height:0);g.scale(up?1:-1,up?-1:1);g.drawImage(c,0,0);return n;
  },
  crop(c,{x,y,w,h,where="square"}){
    if(w===undefined){
      const r=SHAPES[where]||1,cw=Math.min(c.width,c.height*r),ch=cw/r;
      [x,y,w,h]=[(c.width-cw)/2/c.width,(c.height-ch)/2/c.height,cw/c.width,ch/c.height];
    }
    const n=sheet(w*c.width,h*c.height);n.getContext("2d").drawImage(c,-Math.round(x*c.width),-Math.round(y*c.height));return n;
  },
  light(c,{brightness=0,contrast=0,colour:strength=0}){
    const n=copy(c),g=n.getContext("2d"),p=g.getImageData(0,0,n.width,n.height),d=p.data,k=1+contrast/100,s=1+strength/100;
    // Brightness bends the middle tones, so white stays white and black stays black.
    const curve=new Float32Array(256),bend=2**(-brightness/50);
    for(let i=0;i<256;i++)curve[i]=(255*(i/255)**bend-128)*k+128;
    for(let i=0;i<d.length;i+=4){
      const r=curve[d[i]],gr=curve[d[i+1]],b=curve[d[i+2]],l=.299*r+.587*gr+.114*b;
      d[i]=clamp(l+(r-l)*s);d[i+1]=clamp(l+(gr-l)*s);d[i+2]=clamp(l+(b-l)*s);
    }
    g.putImageData(p,0,0);return n;
  },
  text(c,{text="",where="bottom",colour:name,size=1,x,y}){
    const n=copy(c),g=n.getContext("2d");let px=Math.round(Math.min(n.width,n.height)*.1*size);
    const font=()=>g.font="800 "+px+'px "Inter",system-ui,sans-serif';
    const wrap=()=>{
      const lines=[];font();
      for(const row of String(text).slice(0,300).split("\n")){
        let line="";
        for(const word of row.split(" ")){if(line&&g.measureText(line+" "+word).width>n.width*.92){lines.push(line);line=word;}else line=line?line+" "+word:word;}
        lines.push(line);
      }
      return lines;
    };
    let lines=wrap();
    while(px>10&&(lines.length*px*1.2>n.height*.9||lines.some(l=>g.measureText(l).width>n.width*.96))){px=Math.floor(px*.9);lines=wrap();}
    const high=lines.length*px*1.2,cx=(x??.5)*n.width,top=y!==undefined?y*n.height-high/2:where==="top"?n.height*.04:where==="middle"?(n.height-high)/2:n.height*.96-high;
    g.textAlign="center";g.textBaseline="middle";g.lineJoin="round";g.fillStyle=colour(name,"#ffffff");
    const [r,gr,b]=[1,3,5].map(i=>parseInt(g.fillStyle.slice(i,i+2),16));
    g.strokeStyle=r*.3+gr*.59+b*.11>128?"#000c":"#fffc";g.lineWidth=px*.14;
    lines.forEach((l,i)=>{const at=top+px*1.2*(i+.5);g.strokeText(l,cx,at);g.fillText(l,cx,at);});
    return n;
  },
  background(c,{colour:name,strength=50,x,y}){return dropBackground(c,{fill:name?colour(name,"#ffffff"):"",strength,x,y});}
};
// Removes a plain background: starts at the edges (or at one point) and spreads over everything of nearly the same colour.
export function dropBackground(c,{fill="",strength=50,x,y}={}){
  const n=copy(c),g=n.getContext("2d"),W=n.width,H=n.height,p=g.getImageData(0,0,W,H),d=p.data,far=14+strength*.72;
  const gap=(i,m)=>{const r=d[i*4]-m[0],gr=d[i*4+1]-m[1],b=d[i*4+2]-m[2];return Math.sqrt(r*r*.9+gr*gr*1.4+b*b*.7);};
  const edge=[];
  if(x===undefined){for(let i=0;i<W;i++)edge.push(i,(H-1)*W+i);for(let i=1;i<H-1;i++)edge.push(i*W,i*W+W-1);}
  else edge.push(clamp(Math.floor(y*H),0,H-1)*W+clamp(Math.floor(x*W),0,W-1));
  // The colours along the edge. Up to four are kept, so a soft shadow or gradient counts too.
  const tones=[];let left=edge.filter(i=>d[i*4+3]>20);
  if(fill&&x===undefined&&left.length<edge.length*.5){ // cut out earlier: only put the colour behind it
    g.globalCompositeOperation="destination-over";g.fillStyle=fill;g.fillRect(0,0,W,H);return n;
  }
  if(!left.length&&x===undefined)throw new Error("The background of this picture is already see-through.");
  const all=left.length;
  while(left.length>all*.04&&tones.length<4){
    const bins=new Map();
    for(const i of left){const k=(d[i*4]>>4)<<8|(d[i*4+1]>>4)<<4|d[i*4+2]>>4,b=bins.get(k)||[0,0,0,0];b[0]++;b[1]+=d[i*4];b[2]+=d[i*4+1];b[3]+=d[i*4+2];bins.set(k,b);}
    const top=[...bins.values()].sort((a,b)=>b[0]-a[0])[0],m=[top[1]/top[0],top[2]/top[0],top[3]/top[0]],rest=left.filter(i=>gap(i,m)>=far*.8);
    if(left.length-rest.length<all*.04)break;
    tones.push(m);left=rest;
  }
  if(x===undefined&&(left.length>all*.3||tones.length===4&&left.length>all*.12))throw new Error("The background of this picture isn’t plain enough to remove cleanly. It works when the background is one colour, such as a wall or a studio photo.");
  const near=i=>{let best=1e9;for(const m of tones){const v=gap(i,m);if(v<best)best=v;}return best;};
  const out=new Uint8Array(W*H),stack=new Int32Array(W*H);let at=0;
  for(const i of edge)if(!out[i]&&near(i)<far){out[i]=1;stack[at++]=i;}
  let count=at;
  while(at){
    const i=stack[--at],col=i%W;
    for(const j of [col?i-1:-1,col<W-1?i+1:-1,i-W,i+W]){
      if(j<0||j>=W*H||out[j])continue;
      const v=near(j);
      // A little further away is still background when the change from its neighbour is soft.
      if(v<far||v<far*1.7&&gap(j,[d[i*4],d[i*4+1],d[i*4+2]])<5){out[j]=1;count++;stack[at++]=j;}
    }
  }
  if(count>W*H*.985)throw new Error("Nothing was left after removing the background, so the picture was kept as it is.");
  if(count<W*H*.01&&x===undefined)throw new Error("No plain background was found in this picture.");
  const paint=fill?[1,3,5].map(k=>parseInt(fill.slice(k,k+2),16)):null,soft=new Float32Array(W*H).fill(-1);
  for(let i=0;i<out.length;i++){
    if(out[i]){soft[i]=0;continue;}
    const col=i%W;
    if(col&&out[i-1]||col<W-1&&out[i+1]||out[i-W]||out[i+W])soft[i]=clamp((near(i)-far*.45)/(far*1.6),.12,1);
  }
  for(let i=0;i<out.length;i++){
    const a=soft[i];if(a<0)continue;
    const k=i*4;
    if(a>0&&a<1){ // the rim is a mix of both: take the background's share out of its colour
      let m=tones[0],best=1e9;for(const t of tones){const v=gap(i,t);if(v<best){best=v;m=t;}}
      for(let q=0;q<3;q++)d[k+q]=clamp((d[k+q]-(1-a)*m[q])/a);
    }
    if(paint){for(let q=0;q<3;q++)d[k+q]=d[k+q]*a+paint[q]*(1-a);d[k+3]=255;}else d[k+3]=Math.round(d[k+3]*a);
  }
  g.putImageData(p,0,0);return n;
}
export async function edit(url,steps){
  let c=await toCanvas(url);
  for(const s of steps){if(!Object.hasOwn(EDITS,s.do))throw new Error("There is no such edit.");c=EDITS[s.do](c,s);}
  return {url:toURL(c),w:c.width,h:c.height};
}
// ---------------------------------------------------------------- asking for it in words
const FILLER=/\b(?:please|pls|can|could|would|you|u|hey|yo|bro|ok|okay|now|just|the|this|that|my|it|its|a|an|and|then|also|to|of|in|on|at|from|with|for|me|make|made|do|picture|photo|image|pic|one|is|be|so|bit|little|slightly|much|way|lot|very|more|less|too|degrees?|its|turn|by|into|as|sure|thanks|thank|xeroyo|whole|colou?rs?|side|ways?|put|add|set|change|ratio|format|shape)\b/gi;
const word=Object.keys(NAMES).join("|");
export function editsIn(value){
  let t=value.trim();const steps=[],said=[];
  if(!t||t.length>220||/\n/.test(t))return null;
  const has=(re,run)=>{const m=re.exec(t);if(!m)return;t=t.replace(m[0]," ");const made=run(m);if(made){steps.push(made[0]);said.push(made[1]);}};
  const much=/\b(?:much|way|lot|very|really)\b/i.test(t)?1.8:/\b(?:bit|little|slightly)\b/i.test(t)?.55:1;
  has(/\b(?:add|write|put|place)\b[^"“”]{0,40}["“]([^"“”]{1,200})["”]([^"“”]{0,60})/i,m=>{
    const all=m[0].replace(m[1],""),where=/\btop\b/i.test(all)?"top":/\b(?:middle|cent(?:er|re))\b/i.test(all)?"middle":"bottom",c=new RegExp("\\b("+word+")\\b","i").exec(all)?.[1];
    return [{do:"text",text:m[1],where,colour:c},"added the text"];
  });
  has(new RegExp("\\b(?:make|change|turn|set|put|give|replace)\\b[^.]{0,30}\\bbackground\\b[^.]{0,20}\\b("+word+")\\b|\\b(?:put|place|give)\\b[^.]{0,20}\\b(?:on|it) an? ("+word+") background\\b","i"),m=>[{do:"background",colour:(m[1]||m[2]).toLowerCase()},"made the background "+(m[1]||m[2]).toLowerCase()]);
  has(/\b(?:remove|delete|erase|cut out|take (?:out|away|off)|get rid of|drop|clear)\b[^.]{0,20}\bback ?ground\b|\bback ?ground\b[^.]{0,20}\b(?:remover?d?|transparent|see.through|gone|away)\b|\btransparent back ?ground\b|\bno background\b/i,()=>[{do:"background"},"removed the background"]);
  has(/\b(?:rotate|turn|spin)\b[^.]{0,25}?(?:\b(left|right|upside.?down|around|sideways|(?:counter|anti).?clockwise|clockwise)\b|(-?\d{2,3}))(?:[^.]{0,24}?\b(left|right|(?:counter|anti).?clockwise|clockwise)\b)?|\brotate\b/i,m=>{
    const w=(m[1]||"")+" "+(m[3]||""),n=m[2]?+m[2]:/upside|around/i.test(w)?180:90;
    if(n%90)return null;
    const deg=/left|counter|anti/i.test(w)?-n:n;
    return [{do:"turn",amount:deg},Math.abs(deg)===180?"turned it upside down":"turned it to the "+(deg<0?"left":"right")];
  });
  has(/\b(?:flip|mirror)\b(?:[^.]{0,14}\b(vertical\w*|upside.?down|horizontal\w*|sideways)\b)?/i,m=>[{do:"flip",where:/vert|upside/i.test(m[1]||"")?"vertical":"sideways"},"mirrored it"]);
  has(/\b(?:black (?:and|&|n) white|gr[ae]y ?scale|b ?& ?w|monochrome)\b/i,()=>[{do:"light",colour:-100},"made it black and white"]);
  has(/\b(?:bright(?:er|en)|lighter|lighten|more light)\b/i,()=>[{do:"light",brightness:Math.round(32*much)},"made it brighter"]);
  has(/\b(?:dark(?:er|en)|less bright)\b/i,()=>[{do:"light",brightness:Math.round(-32*much)},"made it darker"]);
  has(/\b(more|less|higher|lower|increase|reduce)\b[^.]{0,12}\bcontrast\b/i,m=>[{do:"light",contrast:Math.round((/more|higher|incr/i.test(m[1])?28:-25)*much)},"changed the contrast"]);
  has(/\b(?:more colou?rful|more vivid|more (?:colou?r|saturat\w*)|saturate it)\b/i,()=>[{do:"light",colour:Math.round(45*much)},"made the colours stronger"]);
  has(/\bcrop\b[^.]{0,30}?\b(square|16:9|9:16|4:3|3:4|wide|tall)(?!\w)|\bmake (?:it|this|the (?:picture|photo|image)|this (?:picture|photo|image))(?: a)? (square)\b/i,m=>{const s=(m[1]||m[2]).toLowerCase();return [{do:"crop",where:s},"cropped it to "+({square:"a square"}[s]||s)];});
  // Anything else in the sentence means that more was asked for than a simple edit.
  if(!steps.length||/[\p{L}\p{N}]{2,}/u.test(t.replace(FILLER," ")))return null;
  return {steps,said:said.join(" and ")};
}
// The picture that is meant: the one just attached, or the last one in the chat.
function subject(chat,userMsg){
  if(userMsg.images?.length)return userMsg.images.length===1&&!userMsg.files?.length?{url:userMsg.images[0]}:null;
  const at=chat.messages.indexOf(userMsg),before=chat.messages.slice(0,at<0?undefined:at);
  for(const m of before.reverse().slice(0,8)){if(m.image)return m.image;if(m.images?.length)return {url:m.images.at(-1)};}
  return null;
}
const isLast=(chat,userMsg)=>!!userMsg.images?.length||(()=>{const at=chat.messages.indexOf(userMsg),[a,b]=[chat.messages[at-1],chat.messages[at-2]];return !!(a?.image||!a?.code&&b?.images?.length);})();
const caption=(from,said)=>({plan:from.plan,seed:from.seed,edited:true,prompt:(from.prompt||"Your picture")+" ("+said+")"});
hooks.direct.push(async({chat,userMsg,reply,step})=>{
  if(userMsg.code||userMsg.screen||userMsg.picture&&!userMsg.change)return false;
  const wish=editsIn(userMsg.content),from=wish&&isLast(chat,userMsg)&&subject(chat,userMsg);
  if(!from)return false;
  const done=step("Editing the picture on this device");
  try{
    reply.image={...await edit(from.url,wish.steps),...caption(from,wish.said)};
    done("Edited the picture on this device");
    reply.content="Done, I "+wish.said+". It is the same picture, only edited.";
  }catch(e){
    done("Couldn’t edit it");
    if(from.plan&&wish.steps.some(s=>s.do==="background"&&s.colour)){userMsg.picture=userMsg.change=true;return false;} // paint it again instead
    reply.content=e.message+(wish.steps.some(s=>s.do==="background")?" You can also open **+**, **Edit a picture**, choose Background and tap the parts to remove.":"");
  }
  return true;
});
hooks.tools.push(({chat,userMsg,step,reply})=>{
  if(userMsg.code||userMsg.screen||!reply||!subject(chat,userMsg))return [];
  return [{name:"edit_picture",description:"Edit the last picture or photo in this chat for real, on the device, and show it. Only for: turning, mirroring, cropping, light and colour strength, writing text on it, and removing or recolouring a plain one-colour background. It can’t change, add or remove things in the picture.",
    parameters:{type:"object",required:["steps"],properties:{steps:{type:"array",items:{type:"object",required:["do"],properties:{do:{type:"string",enum:Object.keys(EDITS)},amount:{type:"number",description:"turn: degrees clockwise, 90, 180 or 270"},brightness:{type:"number",description:"light: -100 to 100"},contrast:{type:"number",description:"light: -100 to 100"},strength:{type:"number",description:"light: strength of the colours, -100 is black and white"},text:{type:"string"},where:{type:"string",description:"text: top, middle or bottom. crop: square, 16:9, 9:16, 4:3 or 3:4. flip: sideways or vertical"},colour:{type:"string",description:"text or new background: a colour name or #rrggbb. Leave it out to make the background see-through"}}}}}},
    async run({steps}){
      steps=(Array.isArray(steps)?steps:[]).slice(0,8).map(s=>s?.do==="light"?{...s,colour:s.strength||0}:s);
      if(!steps.length)return "No edit was named.";
      const from=reply.image||subject(chat,userMsg),done=step("Editing the picture on this device");
      try{reply.image={...await edit(from.url,steps),...caption(from,"edited")};}catch(e){done("Couldn’t edit it");throw e;}
      done("Edited the picture on this device");
      return "The edited picture is on the user's screen now. Reply with one short sentence and no image link.";
    }}];
});
// "make the car blue" after a picture that Xeroyo painted: paint it again from its plan with that change.
const CHANGE=/^(?:(?:ok|okay|now|and|but|please|pls|nice|cool|great|good|love it|perfect|can you|could you|bro|yo)[\s,!.]+)*(?:(?:make|turn|paint|colou?r)\s+(?:the|it|him|her|them|his|its|their)\b|change\s+(?:the|its|his|her|it)\b|(?:add|put|give (?:it|him|her|them))\s+(?:an?|some|more|the|two|three|\d)\b|(?:remove|delete|take away|get rid of)\s+(?:the|his|her|its|all)\b|replace\s+(?:the|it)\b|(?:the )?same (?:picture|image|one|thing)?\s*,?\s*but\b|without (?:the|a)\b|more\b|less\b|bigger\b|smaller\b)/i;
hooks.sending.push(async(m,chat)=>{
  const last=chat.messages.at(-1);
  if(!last?.image?.plan||m.images?.length||m.files?.length||m.content.length>240||editsIn(m.content)||isCoding(m.content)||!CHANGE.test(m.content))return;
  m.picture=m.change=true;m.code=false;
});
hooks.instructions.push(({chat,userMsg,code})=>code||!userMsg||!subject(chat,userMsg)?"":"You can edit the picture in this chat with edit_picture (turn, crop, light, text, plain background). To change what is in a picture you painted, use create_picture with its whole description and the change. The pixels of the user's own photo can't be changed in other ways: say so in one sentence, and offer to paint a new picture that looks like it.");

// ---------------------------------------------------------------- the editor
export function openEditor(url="",use=null,tool="crop"){
  const view=kit.dialog({id:"pictureEditor",title:"Edit a picture",icon:"image",wide:true,html:`
    <div class="pe-empty"><button type="button" class="btn btn-primary" data-pick>${kit.icon("image")}Choose a picture</button></div>
    <div class="pe" hidden><div class="pe-stage"><canvas></canvas><div class="pe-crop" hidden>${["nw","ne","sw","se"].map(k=>`<i data-corner="${k}"></i>`).join("")}</div></div>
    <div class="seg pe-tools" role="group" aria-label="Tools">${[["crop","Crop"],["turn","Turn"],["light","Light"],["text","Text"],["background","Background"]].map(([k,t])=>`<button type="button" data-tool="${k}">${t}</button>`).join("")}</div>
    <div class="pe-panel"></div><p class="help pe-note" role="status"></p></div>`});
  const $=q=>view.body.querySelector(q),canvas=$("canvas"),box=$(".pe-crop"),stage=$(".pe-stage"),panel=$(".pe-panel"),note=$(".pe-note");
  view.actions.innerHTML=`<button type="button" class="btn btn-ghost" data-undo disabled>Undo</button><span class="grow"></span><button type="button" class="btn" data-save>Save</button><button type="button" class="btn btn-primary" data-use>${use?"Use it":"Put in message"}</button>`;
  const undo=view.actions.querySelector("[data-undo]"),past=[];
  let now=null,shown=null,area=null,light={brightness:0,contrast:0,colour:0},words={text:"",colour:"#ffffff",size:1,x:.5,y:.88},strength=50,frame=0;
  const paint=c=>{shown=c;canvas.width=c.width;canvas.height=c.height;canvas.getContext("2d").drawImage(c,0,0);};
  const commit=c=>{past.push(now);if(past.length>12)past.shift();now=c;undo.disabled=false;note.textContent="";reset();};
  const reset=()=>{light={brightness:0,contrast:0,colour:0};area=null;paint(now);if(tool==="crop")frameCrop();};
  // Unsaved slider or text changes belong to the picture as soon as people move on.
  const settle=()=>{if(shown!==now)commit(shown);};
  const attempt=run=>{try{commit(run());}catch(e){note.textContent=e.message;}};
  const live=run=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>paint(run()));};
  function place(){if(!area)return;Object.assign(box.style,{left:area.x*100+"%",top:area.y*100+"%",width:area.w*100+"%",height:area.h*100+"%"});}
  function frameCrop(r=0){
    const W=now.width,H=now.height;
    if(!r)area={x:.04,y:.04,w:.92,h:.92};
    else{const w=Math.min(W,H*r),h=w/r;area={x:(W-w)/2/W,y:(H-h)/2/H,w:w/W,h:h/H};}
    box.hidden=false;place();
  }
  const row=(label,min,max,value,act,step=1)=>{
    const el=document.createElement("label");el.className="pe-row";el.innerHTML=`<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;
    el.lastChild.oninput=e=>act(+e.target.value);panel.append(el);return el.lastChild;
  };
  const buttons=list=>{const el=document.createElement("div");el.className="pe-buttons";for(const [t,run,main] of list){const b=document.createElement("button");b.type="button";b.className="btn"+(main?" btn-primary":"");b.textContent=t;b.onclick=run;el.append(b);}panel.append(el);};
  function choose(name){
    settle();tool=name;panel.replaceChildren();box.hidden=true;note.textContent="";canvas.style.cursor="";
    view.body.querySelectorAll("[data-tool]").forEach(b=>{b.classList.toggle("on",b.dataset.tool===name);b.setAttribute("aria-pressed",b.dataset.tool===name);});
    if(name==="crop"){
      frameCrop();
      buttons([["Square",()=>frameCrop(1)],["16:9",()=>frameCrop(16/9)],["9:16",()=>frameCrop(9/16)],["Crop",()=>commit(EDITS.crop(now,area)),true]]);
      note.textContent="Drag the corners, or the frame itself.";
    }else if(name==="turn")buttons([["Left",()=>commit(EDITS.turn(now,{amount:-90}))],["Right",()=>commit(EDITS.turn(now,{amount:90}))],["Mirror",()=>commit(EDITS.flip(now,{}))],["Upside down",()=>commit(EDITS.turn(now,{amount:180}))]]);
    else if(name==="light"){
      const act=k=>v=>{light[k]=v;live(()=>EDITS.light(now,light));};
      row("Brightness",-100,100,0,act("brightness"));row("Contrast",-80,80,0,act("contrast"));row("Colour",-100,100,0,act("colour"));
      buttons([["Black and white",()=>commit(EDITS.light(now,{colour:-100}))]]);
    }else if(name==="text"){
      const draw=()=>live(()=>words.text.trim()?EDITS.text(now,words):now);
      const el=document.createElement("div");el.className="pe-text";el.innerHTML='<input type="text" maxlength="200" placeholder="Your text" aria-label="Your text"><input type="color" value="#ffffff" aria-label="Colour of the text">';
      words.text="";el.firstChild.oninput=e=>{words.text=e.target.value;draw();};el.lastChild.oninput=e=>{words.colour=e.target.value;draw();};
      panel.append(el);row("Size",.4,3,words.size,v=>{words.size=v;draw();},.05);
      note.textContent="Tap the picture where the text should be.";canvas.style.cursor="crosshair";
    }else{
      row("How much",5,100,strength,v=>{strength=v;});
      buttons([["Remove background",()=>attempt(()=>EDITS.background(now,{strength})),true],["White",()=>attempt(()=>EDITS.background(now,{strength,colour:"white"}))]]);
      note.textContent="Works on plain backgrounds. Tap a part of the picture to remove that part too.";canvas.style.cursor="crosshair";
    }
  }
  const spot=e=>{const r=canvas.getBoundingClientRect();return {x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)};};
  canvas.onclick=e=>{
    const at=spot(e);
    if(tool==="text"){Object.assign(words,at);if(words.text.trim())live(()=>EDITS.text(now,words));}
    else if(tool==="background")attempt(()=>EDITS.background(now,{strength:strength*.7,...at}));
  };
  box.onpointerdown=e=>{
    e.preventDefault();box.setPointerCapture(e.pointerId);
    const from=spot(e),start={...area},corner=e.target.dataset.corner||"";
    box.onpointermove=m=>{
      const to=spot(m),dx=to.x-from.x,dy=to.y-from.y,least=.05;
      if(!corner){area.x=clamp(start.x+dx,0,1-start.w);area.y=clamp(start.y+dy,0,1-start.h);}
      else{
        const right=start.x+start.w,low=start.y+start.h;
        if(corner[1]==="w"){area.x=clamp(start.x+dx,0,right-least);area.w=right-area.x;}else area.w=clamp(start.w+dx,least,1-start.x);
        if(corner[0]==="n"){area.y=clamp(start.y+dy,0,low-least);area.h=low-area.y;}else area.h=clamp(start.h+dy,least,1-start.y);
      }
      place();
    };
    box.onpointerup=box.onpointercancel=()=>{box.onpointermove=null;};
  };
  async function load(src){
    try{now=await toCanvas(src);}catch(e){return kit.toast(e.message);}
    past.length=0;undo.disabled=true;$(".pe-empty").hidden=true;$(".pe").hidden=false;view.actions.hidden=false;paint(now);choose(tool);
  }
  $("[data-pick]").onclick=()=>{
    const i=document.createElement("input");i.type="file";i.accept="image/*";
    i.onchange=()=>{const f=i.files[0];if(!f||!isPicture(f))return;const u=URL.createObjectURL(f);load(u).finally(()=>URL.revokeObjectURL(u));};i.click();
  };
  view.body.querySelector(".pe-tools").onclick=e=>{const t=e.target.closest("[data-tool]")?.dataset.tool;if(t)choose(t);};
  undo.onclick=()=>{if(shown!==now)return choose(tool);now=past.pop();undo.disabled=!past.length;reset();};
  view.actions.querySelector("[data-save]").onclick=async()=>{settle();const u=toURL(now);await kit.saveBlob(await blobOf(u),"xeroyo-picture."+(u.startsWith("data:image/png")?"png":"jpg"));};
  view.actions.querySelector("[data-use]").onclick=()=>{settle();const u=toURL(now);view.close();if(use)use(u);else kit.tray.picture(u);};
  view.el.addEventListener("close",()=>view.el.remove());
  view.open();if(url)load(url);
}
export const blobOf=async url=>{const [head,data]=url.split(",");return new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:/data:([^;]+)/.exec(head)[1]});};
kit.editPicture=openEditor;
hooks.acts["edit-picture"]=m=>openEditor(m.image.url);
hooks.message.push((el,m)=>{
  if(!m.image||!/^data:image\//.test(m.image.url))return;
  const b=document.createElement("button");b.className="icon-btn";b.dataset.act="edit-picture";b.title="Edit picture";b.setAttribute("aria-label","Edit picture");b.innerHTML=kit.icon("pencil");
  el.querySelector('[data-act="download-img"]')?.after(b);
});
const entry={id:"edit-picture",icon:"pencil",title:"Edit a picture",text:"Crop, turn, light, text, remove the background",run:()=>openEditor()};
hooks.plus.push(entry);
hooks.features.push({...entry,group:"Pictures"},{id:"remove-background",group:"Pictures",icon:"wand-sparkles",title:"Remove a background",text:"Cuts out what stands before a plain background",run:()=>openEditor("",null,"background")});
