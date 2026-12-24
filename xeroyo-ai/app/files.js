// Reads what people attach, on the device: PDF, Office, OpenDocument, EPUB, RTF, archives, code and text.
// Nothing leaves the phone or PC until the message is sent.
import {hooks} from "./kit.js";
import {openZip,openTar,gunzip} from "./zip.js";
import {KEEP,size} from "./attachments.js";
const ext=f=>(/\.([a-z0-9_+-]+)$/i.exec(f.name)?.[1]||"").toLowerCase();
const bytesOf=async f=>new Uint8Array(await f.arrayBuffer());
const PLAIN=/^(?:md|markdown|txt|text|csv|tsv|log|srt|vtt|tex|bib|ics|vcf|eml|rst|org|nfo)$/;
export const isCodeName=name=>/\.[a-z0-9_+-]+$/i.test(name)?!PLAIN.test(ext({name})):/^(?:dockerfile|makefile|gemfile|rakefile|procfile)$/i.test(name);
const xml=bytes=>{
  // A document type in Office files is never needed and could be used to blow up the parser.
  const doc=new DOMParser().parseFromString(new TextDecoder().decode(bytes).replace(/<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?[^>]*>/i,""),"text/xml");
  if(doc.getElementsByTagName("parsererror").length)throw new Error("This file is damaged and can’t be read.");
  return doc;
};
const all=(node,name)=>[...node.getElementsByTagName(name)];
const kids=(node,name)=>[...node.children].filter(c=>c.nodeName===name);
const tidy=t=>t.replace(/\u00ad/g,"").replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
const cell=t=>tidy(t).replace(/\n+/g," ").replace(/\|/g,"/");
const pause=()=>new Promise(r=>setTimeout(r));

export function decode(bytes){
  if(bytes[0]===255&&bytes[1]===254)return new TextDecoder("utf-16le").decode(bytes);
  if(bytes[0]===254&&bytes[1]===255)return new TextDecoder("utf-16be").decode(bytes);
  // Text has no zero bytes and hardly any control characters.
  const look=bytes.subarray(0,65536);let odd=0;
  for(const b of look){if(!b)return null;if(b<32&&b!==9&&b!==10&&b!==13&&b!==12&&b!==27)odd++;}
  if(odd>look.length/100)return null;
  try{return new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return new TextDecoder("windows-1252").decode(bytes);}
}
// ---------------------------------------------------------------- web pages, also inside EPUB
export function htmlText(html,type="text/html"){
  const doc=new DOMParser().parseFromString(html,type),out=[];
  doc.querySelectorAll("script,style,noscript,svg,template,iframe,head>:not(title)").forEach(n=>n.remove());
  const walk=node=>{
    for(const n of node.childNodes){
      if(n.nodeType===3){out.push(n.nodeValue.replace(/\s+/g," "));continue;}
      if(n.nodeType!==1)continue;
      const tag=n.localName;
      if(tag==="br"){out.push("\n");continue;}
      if(tag==="tr"){out.push("\n"+[...n.children].map(c=>cell(c.textContent.replace(/\s+/g," "))).join(" | "));continue;}
      const head=/^h([1-6])$/.exec(tag),block=/^(?:p|div|section|article|header|footer|main|nav|ul|ol|table|blockquote|pre|figure|title|dl|dt|dd|form)$/.test(tag);
      if(head)out.push("\n\n"+"#".repeat(head[1])+" ");else if(tag==="li")out.push("\n- ");else if(block)out.push("\n");
      if(tag==="pre")out.push(n.textContent);else walk(n);
      if(head||block)out.push("\n");
    }
  };
  walk(doc.documentElement);
  return tidy(out.join("").replace(/\n +/g,"\n"));
}
// ---------------------------------------------------------------- Word
function word(zip){
  const main=zip.read("word/document.xml");
  if(!main)throw new Error("This Word file is damaged and can’t be read.");
  const styles=new Map(),lists=new Set(),stylesFile=zip.read("word/styles.xml");
  if(stylesFile)for(const s of all(xml(stylesFile),"w:style")){
    const name=all(s,"w:name")[0]?.getAttribute("w:val")||"",level=/^heading (\d)/i.exec(name)?.[1]||(/^title$/i.test(name)?1:0);
    if(level)styles.set(s.getAttribute("w:styleId"),Math.min(6,+level));else if(/^list (?:bullet|number)/i.test(name))lists.add(s.getAttribute("w:styleId"));
  }
  const run=node=>{
    let t="";
    for(const n of node.children)switch(n.nodeName){
      case "w:t":t+=n.textContent;break;
      case "w:tab":t+="\t";break;
      case "w:br":case "w:cr":t+="\n";break;
      case "w:noBreakHyphen":t+="-";break;
      case "w:del":case "w:moveFrom":case "mc:Fallback":case "w:pPr":case "w:rPr":break;
      case "w:footnoteReference":t+="[note "+n.getAttribute("w:id")+"]";break;
      case "w:p":t+=run(n)+"\n";break;
      default:t+=run(n);
    }
    return t;
  };
  const block=node=>{
    let t="";
    for(const n of node.children){
      if(n.nodeName==="w:p"){
        const p=kids(n,"w:pPr")[0],style=p&&kids(p,"w:pStyle")[0]?.getAttribute("w:val"),level=styles.get(style),list=p&&kids(p,"w:numPr")[0]||lists.has(style)&&p,text=run(n);
        t+=text.trim()?(level?"\n"+"#".repeat(level)+" ":list?"  ".repeat(+all(list,"w:ilvl")[0]?.getAttribute("w:val")||0)+"- ":"")+text+"\n":"\n";
      }else if(n.nodeName==="w:tbl"){
        const rows=all(n,"w:tr").filter(r=>r.closest("tbl")===n);
        t+="\n"+rows.map(r=>"| "+kids(r,"w:tc").map(c=>cell(block(c))).join(" | ")+" |").join("\n")+"\n\n";
      }else if(!/^w:(?:sectPr|del|moveFrom)$/.test(n.nodeName))t+=block(n);
    }
    return t;
  };
  let text=block(all(xml(main),"w:body")[0]);
  for(const [file,tag,title] of [["footnotes","w:footnote","Footnotes"],["endnotes","w:endnote","Endnotes"],["comments","w:comment","Comments"]]){
    const data=zip.read("word/"+file+".xml");
    if(!data)continue;
    const notes=all(xml(data),tag).filter(n=>!n.hasAttribute("w:type")).map(n=>"["+(n.getAttribute("w:author")||n.getAttribute("w:id"))+"] "+cell(block(n))).filter(n=>/\] \S/.test(n));
    if(notes.length)text+="\n\n## "+title+"\n"+notes.join("\n");
  }
  return {text:tidy(text),pictures:zip.list.filter(e=>/^word\/media\/.+\.(?:png|jpe?g|webp|gif)$/i.test(e.name))};
}
// ---------------------------------------------------------------- Excel
const DAY=86400000;
function excelDate(n,old,time,day){
  const d=new Date(Math.round((n-(old?24107:25569))*DAY)),iso=d.toISOString();
  return isNaN(d)?String(n):(day?iso.slice(0,10):"")+(day&&time?" ":"")+(time?iso.slice(11,19):"");
}
const links=(zip,path)=>{
  const at=path.lastIndexOf("/"),data=zip.read(path.slice(0,at+1)+"_rels/"+path.slice(at+1)+".rels"),map=new Map();
  if(data)for(const r of all(xml(data),"Relationship")){
    const to=r.getAttribute("Target")||"",parts=(to.startsWith("/")?to.slice(1):path.slice(0,at+1)+to).split("/"),out=[];
    for(const p of parts)if(p==="..")out.pop();else if(p!==".")out.push(p);
    map.set(r.getAttribute("Id"),{path:out.join("/"),type:r.getAttribute("Type")||""});
  }
  return map;
};
const REL="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rid=n=>n.getAttributeNS(REL,"id")||n.getAttribute("r:id");
async function excel(zip,progress){
  const book=zip.read("xl/workbook.xml");
  if(!book)throw new Error("This Excel file is damaged and can’t be read.");
  const doc=xml(book),rels=links(zip,"xl/workbook.xml"),old=/^(?:1|true)$/.test(all(doc,"workbookPr")[0]?.getAttribute("date1904")||"");
  const strings=[],shared=zip.read("xl/sharedStrings.xml");
  if(shared)for(const si of all(xml(shared),"si"))strings.push(all(si,"t").filter(t=>t.parentNode.nodeName!=="rPh").map(t=>t.textContent).join(""));
  const formats=[],styles=zip.read("xl/styles.xml");
  if(styles){
    const s=xml(styles),own=new Map(all(s,"numFmt").map(f=>[f.getAttribute("numFmtId"),f.getAttribute("formatCode")||""]));
    for(const xf of all(all(s,"cellXfs")[0]||s,"xf")){
      const id=+xf.getAttribute("numFmtId"),code=(own.get(String(id))||"").replace(/"[^"]*"|\[[^\]]*\]|\\./g,"");
      const day=id>=14&&id<=17||id===22||/[yd]/i.test(code),time=id>=18&&id<=22||id>=45&&id<=47||/h|s/i.test(code);
      formats.push(day||time?{day,time}:/%/.test(code)||id===9||id===10?{percent:true}:null);
    }
  }
  const out=[],sheets=all(doc,"sheet");let length=0;
  for(const sheet of sheets){
    progress("Reading sheet "+(out.length+1)+" of "+sheets.length);await pause();
    const path=rels.get(rid(sheet))?.path,data=path&&zip.read(path);
    if(!data||length>KEEP)continue;
    const rows=[];
    for(const row of all(xml(data),"row")){
      const line=[];
      for(const c of kids(row,"c")){
        const letters=/^[A-Z]+/.exec(c.getAttribute("r")||"")?.[0],col=letters?[...letters].reduce((n,l)=>n*26+l.charCodeAt(0)-64,0)-1:line.length;
        if(col>16383)continue;
        const type=c.getAttribute("t"),raw=kids(c,"v")[0]?.textContent??"",f=kids(c,"f")[0]?.textContent,format=formats[+c.getAttribute("s")];
        let v=type==="s"?strings[+raw]??"":type==="inlineStr"?all(c,"t").map(t=>t.textContent).join(""):type==="b"?(raw==="1"?"TRUE":"FALSE"):raw;
        if(!type||type==="n")if(raw!==""&&format&&isFinite(raw))v=format.percent?+(raw*100).toFixed(6)+"%":excelDate(+raw,old,format.time,format.day);
          else if(raw!==""&&isFinite(raw))v=String(+(+raw).toPrecision(15));
        while(line.length<col)line.push("");
        line[col]=cell(v)+(f?" (="+f+")":"");
      }
      if(line.some(Boolean))rows.push((row.getAttribute("r")||rows.length+1)+" | "+line.join(" | "));
    }
    const hidden=/hidden/i.test(sheet.getAttribute("state")||"")?", hidden":"";
    const text="## Sheet: "+sheet.getAttribute("name")+" ("+rows.length+" rows"+hidden+"; each line starts with its row number, then column A, B, C…)\n"+rows.join("\n");
    length+=text.length;out.push(text);
  }
  return {text:out.join("\n\n"),detail:sheets.length+(sheets.length===1?" sheet":" sheets")};
}
// ---------------------------------------------------------------- PowerPoint
function powerpoint(zip){
  const main=zip.read("ppt/presentation.xml");
  if(!main)throw new Error("This PowerPoint file is damaged and can’t be read.");
  const rels=links(zip,"ppt/presentation.xml"),slides=all(xml(main),"p:sldId").map(s=>rels.get(rid(s))?.path).filter(Boolean);
  const text=node=>all(node,"a:p").map(p=>{
    const t=[...p.getElementsByTagName("*")].map(n=>n.nodeName==="a:t"?n.textContent:n.nodeName==="a:br"?"\n":"").join("");
    const level=+kids(p,"a:pPr")[0]?.getAttribute("lvl")||0;
    return t.trim()?"  ".repeat(level)+t:"";
  }).filter(Boolean).join("\n");
  const out=slides.map((path,i)=>{
    const data=zip.read(path);if(!data)return "";
    const doc=xml(data),parts=[];
    for(const shape of [...(all(doc,"p:spTree")[0]?.getElementsByTagName("*")||[])]){
      if(shape.nodeName==="p:sp"){
        const title=/^(?:title|ctrTitle)$/.test(all(shape,"p:ph")[0]?.getAttribute("type")||""),t=text(shape);
        if(t)parts.push((title?"### ":"")+t);
      }else if(shape.nodeName==="a:tbl")parts.push(all(shape,"a:tr").map(r=>"| "+kids(r,"a:tc").map(c=>cell(text(c))).join(" | ")+" |").join("\n"));
    }
    const notes=[...links(zip,path).values()].find(r=>/notesSlide$/.test(r.type)),said=notes&&zip.read(notes.path);
    if(said){const t=all(xml(said),"p:sp").filter(s=>all(s,"p:ph")[0]?.getAttribute("type")==="body").map(text).join("\n");if(t)parts.push("Speaker notes: "+t);}
    return "## Slide "+(i+1)+"\n"+(parts.join("\n")||"(no text, maybe only a picture)");
  });
  return {text:out.join("\n\n"),detail:slides.length+(slides.length===1?" slide":" slides"),pictures:zip.list.filter(e=>/^ppt\/media\/.+\.(?:png|jpe?g|webp|gif)$/i.test(e.name))};
}
// ---------------------------------------------------------------- OpenDocument
function openDocument(zip){
  const data=zip.read("content.xml");
  if(!data)throw new Error("This document is damaged and can’t be read.");
  const body=all(xml(data),"office:body")[0];let pages=0;
  const inline=node=>{
    let t="";
    for(const n of node.childNodes){
      if(n.nodeType===3){t+=n.nodeValue.replace(/\s+/g," ");continue;}
      if(n.nodeType!==1)continue;
      if(n.nodeName==="text:s")t+=" ".repeat(Math.min(100,+n.getAttribute("text:c")||1));
      else if(n.nodeName==="text:tab")t+="\t";
      else if(n.nodeName==="text:line-break")t+="\n";
      else if(n.nodeName==="office:annotation")t+=" [comment: "+cell(inline(n))+"] ";
      else if(!/^text:(?:tracked-changes|page-number)$/.test(n.nodeName))t+=inline(n)+(n.nodeName==="text:p"?"\n":"");
    }
    return t;
  };
  const block=(node,depth=0)=>{
    let t="";
    for(const n of node.children){
      const name=n.nodeName;
      if(name==="text:h")t+="\n"+"#".repeat(Math.min(6,+n.getAttribute("text:outline-level")||1))+" "+inline(n)+"\n";
      else if(name==="text:p")t+=inline(n)+"\n";
      else if(name==="text:list-item")t+="  ".repeat(depth-1)+"- "+block(n,depth).trim()+"\n";
      else if(name==="text:list")t+=block(n,depth+1);
      else if(name==="draw:page")t+="\n## Slide "+(++pages)+"\n"+block(n);
      else if(name==="presentation:notes"){const s=tidy(block(n));if(s)t+="Speaker notes: "+s+"\n";}
      else if(name==="table:table"){
        const rows=[];
        for(const r of all(n,"table:table-row")){
          const line=[];
          for(const c of r.children){
            if(!/table-cell$/.test(c.nodeName))continue;
            const f=(c.getAttribute("table:formula")||"").replace(/^of:/,"").replace(/\[\.([A-Z]+\d+)(?::\.([A-Z]+\d+))?\]/g,(_,a,b)=>b?a+":"+b:a),v=cell(block(c))+(f?" ("+f+")":"");
            // Empty cells to the edge of the sheet are written as one cell repeated thousands of times.
            for(let i=Math.min(v?1000:line.length<200?50:0,+c.getAttribute("table:number-columns-repeated")||1);i>0;i--)line.push(v);
          }
          while(line.length&&!line.at(-1))line.pop();
          if(line.length)for(let i=Math.min(1000,+r.getAttribute("table:number-rows-repeated")||1);i>0;i--)rows.push("| "+line.join(" | ")+" |");
        }
        const sheet=n.parentNode.nodeName==="office:spreadsheet";
        if(rows.length||sheet)t+="\n"+(sheet?"## Sheet: "+n.getAttribute("table:name")+" ("+rows.length+" rows)\n":"")+rows.join("\n")+"\n";
      }
      else if(!/^(?:text:tracked-changes|office:forms|table:shapes)$/.test(name))t+=block(n,depth);
    }
    return t;
  };
  return {text:tidy(block(body)),pictures:zip.list.filter(e=>/^Pictures\/.+\.(?:png|jpe?g|webp|gif)$/i.test(e.name))};
}
// ---------------------------------------------------------------- EPUB
async function epub(zip,progress){
  const box=zip.read("META-INF/container.xml"),path=box&&all(xml(box),"rootfile")[0]?.getAttribute("full-path"),data=path&&zip.read(path);
  if(!data)throw new Error("This book is damaged or protected and can’t be read.");
  if(zip.read("META-INF/encryption.xml")&&zip.read("META-INF/rights.xml"))throw new Error("This book is copy protected, so Xeroyo can’t read it.");
  const doc=xml(data),dir=path.slice(0,path.lastIndexOf("/")+1),items=new Map([...doc.getElementsByTagNameNS("*","item")].map(i=>[i.getAttribute("id"),i.getAttribute("href")]));
  const spine=[...doc.getElementsByTagNameNS("*","itemref")],out=[];let length=0,total=0;
  for(const [i,ref] of spine.entries()){
    if(i%10===0){progress("Reading chapter "+(i+1)+" of "+spine.length);await pause();}
    const href=items.get(ref.getAttribute("idref")),page=href&&zip.read(dir+decodeURIComponent(href.split("#")[0]));
    if(!page)continue;
    const text=htmlText(new TextDecoder().decode(page));
    total+=text.length;
    if(length<KEEP&&text){out.push(text);length+=text.length;}
  }
  const title=doc.getElementsByTagNameNS("*","title")[0]?.textContent,by=doc.getElementsByTagNameNS("*","creator")[0]?.textContent;
  return {text:(title?"Book: "+title+(by?" by "+by:"")+"\n\n":"")+out.join("\n\n"),total,detail:spine.length+" parts"};
}
// ---------------------------------------------------------------- RTF
export function rtfText(source){
  const page=/\\ansicpg(\d+)/.exec(source)?.[1]||"1252";
  let decoder;try{decoder=new TextDecoder("windows-"+page);}catch{decoder=new TextDecoder("windows-1252");}
  const skip=/^(?:fonttbl|colortbl|stylesheet|info|pict|header[lrf]?|footer[lrf]?|themedata|datastore|listtable|listoverridetable|rsidtbl|generator|xmlnstbl|latentstyles|object|fldinst)$/;
  const signs={par:"\n",line:"\n",sect:"\n\n",page:"\n\n",tab:"\t",cell:" | ",row:"\n",emdash:"—",endash:"–",lquote:"‘",rquote:"’",ldblquote:"“",rdblquote:"”",bullet:"•",emspace:" ",enspace:" "};
  const stack=[];let out="",state={hide:false,uc:1},drop=0,first=true;
  const token=/\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
  for(let m;(m=token.exec(source));){
    const [,name,value,hex,symbol,brace,text]=m;
    if(brace==="{"){stack.push({...state});first=true;continue;}
    if(brace==="}"){state=stack.pop()||{hide:false,uc:1};drop=0;first=false;continue;}
    if(name){
      if(first&&skip.test(name))state.hide=true;
      else if(name==="bin"){token.lastIndex+=Math.max(0,+value||0);}
      else if(name==="uc")state.uc=+value||0;
      else if(name==="u"&&!state.hide){out+=String.fromCharCode((+value+65536)%65536);drop=state.uc;}
      else if(signs[name]&&!state.hide)out+=signs[name];
      first=false;continue;
    }
    if(symbol==="*"){state.hide=true;continue;}
    first=false;
    if(state.hide)continue;
    if(hex){if(drop)drop--;else out+=decoder.decode(new Uint8Array([parseInt(hex,16)]));}
    else if(symbol)out+=symbol==="~"?" ":symbol==="_"?"-":/[\\{}]/.test(symbol)?symbol:/[\r\n]/.test(symbol)?"\n":"";
    else if(text){out+=text.slice(drop);drop=Math.max(0,drop-text.length);}
  }
  return tidy(out);
}
// ---------------------------------------------------------------- pictures inside documents
async function shrink(blob,most=1500){
  const url=URL.createObjectURL(blob);
  try{
    const img=new Image();
    await new Promise((ok,bad)=>{img.onload=ok;img.onerror=bad;img.src=url;});
    const s=Math.min(1,most/Math.max(img.width,img.height)),c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(img.width*s));c.height=Math.max(1,Math.round(img.height*s));
    const pen=c.getContext("2d");pen.fillStyle="#fff";pen.fillRect(0,0,c.width,c.height);pen.drawImage(img,0,0,c.width,c.height);
    return c.toDataURL("image/jpeg",.8);
  }finally{URL.revokeObjectURL(url);}
}
// A document that is mostly pictures (a scan pasted into Word, slides made of pictures) is shown as pictures.
async function withPictures(zip,out){
  const {pictures=[],...rest}=out;
  if(!pictures.length||rest.text.replace(/## Slide \d+|\(no text[^)]*\)|\s/g,"").length>400)return rest;
  const images=[];
  for(const e of pictures.filter(e=>e.size>8000).sort((a,b)=>a.name.localeCompare(b.name,"en",{numeric:true}))){
    if(images.length===8)break;
    try{images.push(await shrink(new Blob([zip.read(e.name)])));}catch{/* a picture kind this device can't show */}
  }
  return {...rest,images};
}
// ---------------------------------------------------------------- PDF
let pdfjs;
async function pdf(file,{progress,signal}){
  pdfjs||=import("./vendor/pdf.js").then(lib=>{lib.GlobalWorkerOptions.workerSrc=new URL("vendor/pdf.worker.js",import.meta.url).href;return lib;}).catch(e=>{pdfjs=null;throw e;});
  const lib=await pdfjs,job=lib.getDocument({data:await bytesOf(file),isEvalSupported:false,enableXfa:false,verbosity:0,useSystemFonts:true});
  const stop=()=>job.destroy();signal?.addEventListener("abort",stop,{once:true});
  let doc;
  try{doc=await job.promise;}
  catch(e){throw new Error(e.name==="PasswordException"?"This PDF has a password. Save a copy without the password and attach that.":"This PDF is damaged and can’t be read.");}
  try{
    const pages=[],scans=[];let length=0,total=0;
    for(let n=1;n<=doc.numPages;n++){
      if(n%5===1)progress("Reading page "+n+" of "+doc.numPages);
      signal?.throwIfAborted();
      const page=await doc.getPage(n),items=(await page.getTextContent()).items;
      let text="",y=null;
      for(const i of items){
        if(i.str===undefined)continue;
        const line=i.transform[5];
        // A jump in height is a new line even when the PDF does not say so.
        if(y!==null&&text&&!text.endsWith("\n")&&Math.abs(line-y)>Math.max(3,i.height*.6))text+="\n";
        text+=i.str+(i.hasEOL?"\n":"");if(i.str.trim())y=line;
      }
      text=tidy(text);total+=text.length;
      if(text.replace(/\s/g,"").length<25)scans.push(n);
      if(length<KEEP){pages.push({n,text});length+=text.length;}
      page.cleanup();
    }
    const images=[],shown=[];
    // Pages without text are scans or drawings: the AI looks at them instead.
    for(const n of scans.slice(0,8)){
      progress("Looking at page "+n);signal?.throwIfAborted();
      const page=await doc.getPage(n),base=page.getViewport({scale:1}),view=page.getViewport({scale:Math.min(3,1500/Math.max(base.width,base.height))});
      const c=document.createElement("canvas");c.width=Math.max(1,Math.round(view.width));c.height=Math.max(1,Math.round(view.height));
      const pen=c.getContext("2d");
      try{await page.render({canvasContext:pen,viewport:view,background:"#fff"}).promise;}catch{continue;}
      const dots=pen.getImageData(0,0,c.width,c.height).data;let blank=true;
      for(let i=0;i<dots.length&&blank;i+=4*97)if(dots[i]<235||dots[i+1]<235||dots[i+2]<235)blank=false;
      if(!blank){images.push(c.toDataURL("image/jpeg",.75));shown.push(n);}
      page.cleanup();c.width=c.height=0;
    }
    const left=scans.slice(8);
    let text=pages.map(p=>"--- Page "+p.n+" ---\n"+(p.text||(shown.includes(p.n)?"(this page is a picture, attached as picture "+(shown.indexOf(p.n)+1)+" of this file)":left.includes(p.n)?"(this page is a picture that was not read)":"(empty page)"))).join("\n\n");
    let note="";
    if(left.length){note=left.length+" scanned pages not read";text="Only the first 8 scanned pages could be attached as pictures. "+left.length+" more were not read; tell the user.\n\n"+text;}
    return {text,total:Math.max(total,text.length),images,detail:doc.numPages+(doc.numPages===1?" page":" pages"),note};
  }finally{signal?.removeEventListener("abort",stop);job.destroy();}
}
// ---------------------------------------------------------------- archives of source code
const SKIP=/(?:^|\/)(?:node_modules|\.git|\.svn|\.hg|dist|build|out|target|bin|obj|vendor|\.next|\.nuxt|\.cache|\.venv|venv|__pycache__|Pods|\.gradle|\.idea|\.vs|coverage|__MACOSX|DerivedData)\/|(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|composer\.lock|Gemfile\.lock|\.DS_Store|Thumbs\.db)$|\.min\.(?:js|css)$|\.map$/i;
const BINARY=/\.(?:png|jpe?g|gif|webp|ico|bmp|tiff?|heic|avif|psd|mp[34]|m4[av]|mov|avi|mkv|webm|wav|ogg|flac|aac|woff2?|ttf|otf|eot|exe|dll|so|dylib|a|o|obj|class|jar|war|pyc|wasm|zip|gz|7z|rar|tar|iso|dmg|bin|dat|db|sqlite3?|glb|fbx|blend|rbxl|rbxm|keystore|p12)$/i;
const first=name=>/(?:^|\/)readme[^/]*$/i.test(name)?0:/(?:^|\/)(?:package\.json|pyproject\.toml|requirements\.txt|cargo\.toml|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|composer\.json|gemfile|default\.project\.json|manifest\.json|dockerfile|makefile)$/i.test(name)?1:/(?:^|\/)(?:index|main|app|server|init)\.[a-z]+$/i.test(name)?2:/(?:test|spec|example|fixture|\.github)/i.test(name)?6:/(?:^|\/)src\//i.test(name)?3:4;
export const usefulFirst=list=>list.filter(e=>!SKIP.test(e.name)&&!BINARY.test(e.name)&&e.size>0&&e.size<400000)
  .sort((a,b)=>first(a.name)-first(b.name)||a.name.split("/").length-b.name.split("/").length||a.name.localeCompare(b.name));
export const treeText=list=>{
  const shown=list.filter(e=>!SKIP.test(e.name)),lines=shown.slice(0,400).map(e=>e.name+" ("+size(e.size)+")");
  if(shown.length>400)lines.push("… and "+(shown.length-400)+" more files");
  if(list.length>shown.length)lines.push("("+(list.length-shown.length)+" generated or library files not listed)");
  return lines.join("\n");
};
async function archive(zip,name,{progress,signal}){
  const good=usefulFirst(zip.list),docs=zip.list.filter(e=>READ_INSIDE.test(e.name)&&!SKIP.test(e.name)).slice(0,10),out=[],images=[],unread=[];
  let length=0,done=0;
  for(const e of good.filter(e=>!READ_INSIDE.test(e.name))){
    if(length>KEEP*.8){unread.push(e.name);continue;}
    if(done%20===0){progress("Reading file "+(done+1)+" of "+good.length);await pause();signal?.throwIfAborted();}
    const data=zip.read(e.name,2e6),text=data&&decode(data);
    if(!text?.trim())continue;
    done++;length+=text.length;out.push("=== "+e.name+" ===\n"+text.trimEnd());
  }
  for(const e of docs){
    if(length>KEEP*.8){unread.push(e.name);continue;}
    try{
      const inner=await readFile(new File([zip.read(e.name)],e.name.split("/").pop()),{progress,signal},true);
      out.push("=== "+e.name+" ===\n"+inner.text);length+=inner.text.length;done++;images.push(...(inner.images||[]).slice(0,8-images.length));
    }catch(x){signal?.throwIfAborted();out.push("=== "+e.name+" ===\n(could not be read: "+x.message+")");}
  }
  const photos=zip.list.filter(e=>/\.(?:png|jpe?g|webp)$/i.test(e.name)&&!SKIP.test(e.name));
  if(!done)for(const e of photos.slice(0,8))try{images.push(await shrink(new Blob([zip.read(e.name)])));}catch{/* not a picture this device can show */}
  if(!done&&!images.length)throw new Error(zip.list.some(e=>e.size>=400000&&!BINARY.test(e.name))?"The files in "+name+" are too large to read. Attach the one you need by itself.":"There is nothing in "+name+" that Xeroyo can read.");
  return {text:"Files in "+name+":\n"+treeText(zip.list)+(unread.length?"\n\nNot read, because the archive is long: "+unread.slice(0,100).join(", "):"")+"\n\n"+out.join("\n\n"),
    images,code:good.some(e=>isCodeName(e.name)&&!READ_INSIDE.test(e.name)),detail:zip.list.length+(zip.list.length===1?" file":" files")+(done<zip.list.length?", "+done+" read":""),note:unread.length?unread.length+" files not read":""};
}
const READ_INSIDE=/\.(?:pdf|docx|xlsx|xlsm|pptx|odt|ods|odp|epub|rtf)$/i;
const OLD={doc:"Word",xls:"Excel",ppt:"PowerPoint"};
const NEED={pages:"Pages. Open it in Pages and export it as PDF or Word",numbers:"Numbers. Open it in Numbers and export it as Excel",key:"Keynote. Open it in Keynote and export it as PDF or PowerPoint",rar:"a RAR archive. Attach it as a ZIP","7z":"a 7z archive. Attach it as a ZIP",xlsb:"a binary Excel file. Save it as .xlsx",mobi:"a Kindle book. Attach it as EPUB or PDF",azw3:"a Kindle book. Attach it as EPUB or PDF"};

// Reads any file that is not a photo, video or sound. inner: it comes out of an archive.
export async function readFile(file,{progress=()=>{},signal}={},inner=false){
  let kind=ext(file);
  if(!file.size)throw new Error(file.name+" is empty"+(kind?"":" or a folder. To attach a folder, make a ZIP of it")+".");
  if(file.size>150e6)throw new Error(file.name+" is "+size(file.size)+". Files can be up to 150 MB.");
  if(OLD[kind])throw new Error(file.name+" is in an old "+OLD[kind]+" format. Open it in "+OLD[kind]+", save it as ."+kind+"x and attach that.");
  if(NEED[kind])throw new Error(file.name+" is "+NEED[kind]+".");
  if(kind==="pdf"||file.type==="application/pdf")return finish(await pdf(file,{progress,signal}),"PDF");
  progress("Opening "+file.name);
  const bytes=await bytesOf(file);
  if(bytes[0]===0x50&&bytes[1]===0x4b){
    const zip=openZip(bytes),has=name=>zip.list.some(e=>e.name===name);
    // The content decides, so a wrong ending does no harm.
    if(has("word/document.xml"))return finish(await withPictures(zip,word(zip)),"Word document");
    if(has("xl/workbook.xml"))return finish(await excel(zip,progress),"Excel file");
    if(has("ppt/presentation.xml"))return finish(await withPictures(zip,powerpoint(zip)),"Presentation");
    if(has("META-INF/container.xml")&&zip.list.some(e=>/\.opf$/i.test(e.name)))return finish(await epub(zip,progress),"Book");
    if(has("content.xml")&&has("META-INF/manifest.xml"))return finish(await withPictures(zip,openDocument(zip)),"Document");
    if(inner)throw new Error("an archive inside an archive");
    return finish(await archive(zip,file.name,{progress,signal}),"ZIP");
  }
  if(bytes[0]===31&&bytes[1]===139){
    const open=gunzip(bytes);
    if(/\.(?:tgz|tar\.gz)$/i.test(file.name)||String.fromCharCode(...open.subarray(257,262))==="ustar")return finish(await archive(openTar(open),file.name,{progress,signal}),"Archive");
    return readFile(new File([open],file.name.replace(/\.gz$/i,"")),{progress,signal},true);
  }
  if(kind==="tar")return finish(await archive(openTar(bytes),file.name,{progress,signal}),"Archive");
  const text=decode(bytes);
  if(text===null){
    if(bytes[0]===0xd0&&bytes[1]===0xcf)throw new Error(file.name+" is in an old or password protected Office format. Save it again without a password in the new format.");
    throw new Error("Xeroyo can’t read "+(kind?"."+kind+" files":"this file")+" yet. Photos, videos, sound, PDF, Office files, books, ZIP and any text or code work.");
  }
  if(/^\s*\{\\rtf/.test(text))return finish({text:rtfText(text)},"Document");
  if(/^(?:html?|xhtml|mhtml)$/.test(kind)){
    // Pictures inside the page are long and say nothing.
    const page=text.replace(/(data:[\w/+.-]+;base64,)[A-Za-z0-9+/=\s]{200,}/g,"$1…");
    return finish(page.length>300000?{text:"(The page is long, so this is its text without the code.)\n"+htmlText(page)}:{text:page,code:true},"Web page");
  }
  return finish({text,code:isCodeName(file.name)},isCodeName(file.name)?"Code":"Text");
}
function finish(out,kind){
  const text=(out.text||"").replace(/\0/g,"");
  if(!text.trim()&&!out.images?.length)throw new Error("There is no text in this file.");
  const total=Math.max(out.total||0,text.length);
  return {...out,kind,text:text.slice(0,KEEP),...(total>KEEP?{total,note:[out.note,"first "+(KEEP/1e6)+" million of "+total.toLocaleString("en")+" characters kept"].filter(Boolean).join(", ")}:{total:undefined})};
}
export const isPicture=f=>/^image\/(?!svg)/.test(f.type)||/\.(?:png|jpe?g|gif|webp|bmp|avif|heic|heif)$/i.test(f.name);
export const isMedia=f=>/^(?:video|audio)\//.test(f.type)&&!/\.(?:ts|mts|cts|m3u8?)$/i.test(f.name)||/\.(?:mp4|m4v|mov|webm|mkv|avi|mp3|m4a|wav|ogg|oga|opus|flac|aac|3gp)$/i.test(f.name);
hooks.files.push({accept:"",match:f=>!isPicture(f)&&!isMedia(f),read:readFile});
