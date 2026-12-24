// Runs generated pages. The code is untrusted: it only ever executes inside preview-frame.html, in a frame
// sandboxed without allow-same-origin, so it has no access to this app's pages, storage or native bridge.
const JS=/^(js|javascript|mjs)$/,HTML=/^(html?|code)$/;
const FRAME="preview-frame.html",$=id=>document.getElementById(id);

export function isPage(lang,code){
  if(/^(html?|svg|xml)$/.test(lang))return /<(!doctype|html|head|body|div|svg|section|main|canvas|script|style|button|form|table|ul|p|h[1-6])\b/i.test(code);
  // Small models often leave the language out.
  return (!lang||lang==="code")&&/^\s*<(!doctype html|html)\b/i.test(code);
}
export const hasScript=code=>/<script\b|\son[a-z]+\s*=/i.test(code);

// Returns one page from an answer that may keep its HTML, CSS and JavaScript in separate code blocks.
export function combine(blocks,index){
  const html=blocks[index].code;
  if(!HTML.test(blocks[index].lang))return html;
  const kind=b=>b.lang==="css"?"css":JS.test(b.lang)&&!/\brequire\s*\(|\bmodule\.exports\b/.test(b.code)?"js":"";
  const parts=blocks.filter(kind);
  if(!parts.length)return html;
  // With several pages in one answer, each page owns the blocks that follow it.
  const pages=blocks.flatMap((b,i)=>HTML.test(b.lang)&&isPage(b.lang,b.code)?[i]:[]),at=pages.indexOf(index);
  const near=blocks.slice(at>0?index:0,pages[at+1]??blocks.length).filter(kind);
  const doc=new DOMParser().parseFromString(html,"text/html"),used=new Set();
  const local=url=>!/^\s*([a-z][a-z0-9+.-]*:|\/\/)/i.test(url);
  const find=(type,url)=>{
    const file=url.split(/[?#]/)[0].split("/").pop(),free=list=>list.filter(b=>kind(b)===type&&!used.has(b));
    const b=free(parts).find(b=>file&&b.code.trimStart().split("\n",1)[0].includes(file))||free(near)[0]||free(parts)[0];
    if(b)used.add(b);
    return b;
  };
  const style=code=>{
    const el=doc.createElement("style");
    el.textContent=code.replace(/<\/(style)/gi,"<\\/$1");return el;
  };
  const script=(code,module)=>{
    const el=doc.createElement("script");
    if(module||/^\s*(import|export)\s/m.test(code))el.type="module";
    el.textContent=code.replace(/<\/(script)/gi,"<\\/$1").replace(/<!--/g,"<\\!--");return el;
  };
  const ownStyle=doc.querySelector("style"),ownScript=doc.querySelector("script:not([src])");
  let linked=false,sourced=false;
  for(const el of doc.querySelectorAll('link[rel~="stylesheet" i][href]')){
    const b=local(el.getAttribute("href"))&&find("css",el.getAttribute("href"));
    if(b){linked=true;el.replaceWith(style(b.code));}
  }
  for(const el of doc.querySelectorAll("script[src]")){
    const b=local(el.getAttribute("src"))&&find("js",el.getAttribute("src"));
    if(!b)continue;
    sourced=true;
    const next=script(b.code,el.type==="module");
    // Inline scripts ignore defer, so a deferred one moves to the end of the page.
    if(el.defer||el.async){el.remove();doc.body.append(next);}else el.replaceWith(next);
  }
  // Without a reference, add the blocks only to a page that has none of its own. Otherwise they are usually
  // short excerpts that explain the page.
  if(!linked&&!ownStyle)for(const b of near.filter(b=>kind(b)==="css")){linked=true;doc.head.append(style(b.code));}
  if(!sourced&&!ownScript)for(const b of near.filter(b=>kind(b)==="js")){sourced=true;doc.body.append(script(b.code));}
  return linked||sourced?"<!DOCTYPE html>\n"+doc.documentElement.outerHTML:html;
}

// Hands a page to the frame file each time that it starts, and listens to that frame alone.
// Returns a function that ends the connection.
function connect(frame,{page,test=false,kept=()=>"",started=()=>{},heard}){
  let port=null;
  const drop=()=>{port?.close();port=null;};
  function hello(e){
    if(!e.source||e.source!==frame.contentWindow||e.origin!=="null"||e.data?.xeroyoPreview!=="ready")return;
    drop();
    const channel=new MessageChannel();
    port=channel.port1;port.onmessage=e=>heard(e.data||{});
    const html=/^\s*(<!--[\s\S]*?-->\s*)*<!doctype/i.test(page)?page:"<!DOCTYPE html>"+page;
    // An isolated frame has no origin to name here. The app's frame-src policy keeps other sites out of it.
    e.source.postMessage({html,kept:kept(),test},"*",[channel.port2]);
    started();
  }
  // The page we started answers on its port. Another page in its place does not.
  const loaded=()=>port?.postMessage("ping");
  addEventListener("message",hello);frame.addEventListener("load",loaded);
  return {active:()=>!!port,ping:loaded,play:()=>port?.postMessage("play"),end(){removeEventListener("message",hello);frame.removeEventListener("load",loaded);drop();}};
}

// Runs a page out of sight and resolves with {ok, loaded, errors}. errors holds plain text from untrusted
// code: show it with textContent only. It never rejects. Pass the result of combine() for split code blocks.
// loaded is false when the page did not start, navigated away or got stuck. play: also press Start, buttons and
// keys, and look for errors after that.
export function testPage(html,ms=1500,{play=false}={}){
  return new Promise(resolve=>{
    const frame=$("previewFrame").cloneNode(false),errors=[];
    let link,timer,here=false,pressed=false,asked=false;
    frame.removeAttribute("id");frame.title="Page check";frame.tabIndex=-1;
    // inert keeps the page from taking the keyboard. It stays inside the window because browsers pause
    // animation in frames that are off screen or not displayed.
    frame.inert=true;frame.setAttribute("aria-hidden","true");
    frame.allow+="; autoplay 'none'";
    // It is played at the width of a phone, where the edges of a game are closest.
    frame.style.cssText="position:fixed;left:0;top:0;width:min(100vw,"+(play?390:800)+"px);height:min(100vh,600px);border:0;opacity:0;pointer-events:none;z-index:-1";
    const done=()=>{
      clearTimeout(timer);link.end();frame.remove();
      if(!here)errors.push(link.begun?"The page left the preview or got stuck.":"The page check could not start.");
      resolve({ok:here&&!errors.length,loaded:here,errors});
    };
    const finish=()=>{
      // Ask once more at the end: an endless loop or a page that went away gives no answer.
      here=false;link.ping();timer=setTimeout(done,1500);link.last=true;
    };
    // Pressing things takes a few seconds. A page that hangs while it is played is found by finish().
    const next=()=>{
      if(!play||errors.length)return finish();
      // Only a page that still answers is worth playing.
      play=false;here=false;asked=true;link.ping();timer=setTimeout(done,1500);
    };
    link=connect(frame,{page:String(html),test:play,
      started(){
        if(link.begun)return;
        link.begun=true;clearTimeout(timer);timer=setTimeout(next,ms);
      },
      heard(data){
        if(data.here){
          here=true;
          if(link.last)done();
          else if(asked){asked=false;pressed=true;clearTimeout(timer);link.play();timer=setTimeout(finish,6000);}
        }
        else if(data.played){if(!link.last){clearTimeout(timer);finish();}}
        // Trying every button also finds links and downloads, which do nothing wrong.
        else if(typeof data.issue==="string"&&errors.length<20&&!(pressed&&/^(?:Links to other pages|The preview is offline)/.test(data.issue)))errors.push(data.issue.slice(0,300));
      }});
    timer=setTimeout(done,8000);
    frame.src=FRAME;document.body.append(frame);
  });
}

export function previewPane(){
  const pane=$("preview"),issues=$("previewIssues"),list=$("previewIssueList");
  let html=null,kept="",link=null,timer,opener=null;
  function say(text){
    text=text.slice(0,300);
    if(list.children.length>=5||[...list.children].some(x=>x.textContent===text))return;
    const row=document.createElement("div");row.textContent=text;
    list.append(row);issues.hidden=false;
  }
  function clear(){list.replaceChildren();issues.hidden=true;}
  // A new element ends the old page completely, with its timers and sound, even if it is stuck.
  function renew(){
    clearTimeout(timer);link?.end();link=null;clear();
    const old=$("previewFrame"),frame=old.cloneNode(false);
    frame.removeAttribute("src");old.replaceWith(frame);
    return frame;
  }
  function start(){
    const at=document.activeElement,frame=renew();let first=true;
    timer=setTimeout(()=>say("The preview could not start. Check your connection, then press Reload."),8000);
    frame.addEventListener("load",()=>{
      if(!link?.active())return;
      clearTimeout(timer);timer=setTimeout(()=>say("The page left the preview or is busy. Press Reload to start it again."),4000);
    });
    link=connect(frame,{page:html,kept:()=>kept,
      started(){
        clearTimeout(timer);
        // Not when someone went on typing or pressed something else meanwhile
        if(first&&[at,document.body,null].includes(document.activeElement))frame.focus({preventScroll:true});
        first=false;
      },
      heard(data){
        if(data.here)clearTimeout(timer);
        else if(typeof data.issue==="string")say(data.issue);
        // What the page saved. It is only ever handed back to the same page.
        else if(typeof data.keep==="string"&&data.keep.length<1e6)kept=data.keep;
      }});
    frame.src=FRAME;
  }
  $("previewReload").onclick=start;
  $("previewIssuesClose").onclick=clear;
  return {
    open(page){html=page;kept="";opener=document.activeElement;pane.hidden=false;start();},
    close(){
      if(html===null)return;
      const inside=pane.contains(document.activeElement);
      html=null;kept="";pane.hidden=true;renew();
      if(inside&&opener?.isConnected)opener.focus({preventScroll:true});
      opener=null;
    }
  };
}
