// Walks through the whole app by itself and reports what looks or works wrong. It has no list of screens: it clicks
// every control it finds, follows whatever that opens, and comes back. New features are covered the day they are added.
// Run from xeroyo-ai with: node tests/crawl.cjs
//   PART=2/8      only this share of the work (each part does all four sizes)     SIZE=pc|iphone|landscape|ipad   one size
//   ONLY=word     start only at controls with this word in their name            OUT=file.json    everything found, not only the short list
//   LIST=1        also prints every control that was used                        SHOTS=dir        a picture of every screen that opened
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.json':'application/json'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':decodeURIComponent(req.url.split('?')[0])));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const phone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const SIZES={pc:{viewport:{width:1300,height:860}},iphone:{viewport:{width:393,height:852},hasTouch:true,isMobile:true,userAgent:phone},
  landscape:{viewport:{width:852,height:393},hasTouch:true,isMobile:true,userAgent:phone},ipad:{viewport:{width:820,height:1180},hasTouch:true,isMobile:true,userAgent:phone.replace('iPhone; CPU iPhone OS','iPad; CPU OS')}};
const [part,parts]=(process.env.PART||'1/1').split('/').map(Number),LIMIT=+process.env.LIMIT||150;
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'},password='crawl-only-'+Math.random().toString(36).slice(2)+'-x';
// Never confirmed. The controls are still pressed, to see that they ask or offer Undo.
// Everything typed, answered and named here carries it. If it ever runs, something was not escaped.
const EVIL='<img src=x onerror="window.__hit=1">';
const DANGER=/\b(?:delete|erase|discard|sign out|log out|remove all|clear all|reset|forget)\b/i;
const found=new Map(),used=[];let site,browser,skipped=0;
const report=(kind,what,where,size)=>{const key=kind+'|'+what,f=found.get(key)||{kind,what,where,sizes:new Set()};f.sizes.add(size);found.set(key,f);};

// ---------------------------------------------------------------- runs inside the page
function helpers(){
  const seen=new Map(),brush=document.createElement('canvas').getContext('2d',{willReadFrequently:true});brush.canvas.width=brush.canvas.height=1;
  const tone=c=>{if(!seen.has(c)){brush.clearRect(0,0,1,1);brush.fillStyle='#000';brush.fillStyle=c;brush.fillRect(0,0,1,1);const d=brush.getImageData(0,0,1,1).data;seen.set(c,[d[0],d[1],d[2],d[3]/255]);}return seen.get(c);};
  const over=(a,b)=>{const k=a[3]+b[3]*(1-a[3]);return k?[0,1,2].map(i=>(a[i]*a[3]+b[i]*b[3]*(1-a[3]))/k).concat(k):[0,0,0,0];};
  const lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
  const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
  const shown=el=>{if(!el.isConnected||!el.checkVisibility?.({checkOpacity:true,checkVisibilityCSS:true}))return false;const r=el.getBoundingClientRect();return r.width>1&&r.height>1;};
  const words=t=>(t||'').replace(/\s+/g,' ').trim();
  const name=el=>{
    const by=el.getAttribute('aria-labelledby');
    return words(el.getAttribute('aria-label')||by&&by.split(' ').map(i=>document.getElementById(i)?.textContent).join(' ')||[...(el.labels||[])].map(l=>l.textContent).join(' ')||(/^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName)?'':el.innerText||el.textContent)||el.title||el.querySelector?.('img[alt],[aria-label]')?.getAttribute('aria-label')||el.querySelector?.('img')?.alt||(el.type==='submit'?el.value:''));
  };
  const box=el=>el.closest('dialog,[role=dialog],[role=menu],.pop,aside,[id]')?.closest('dialog,[role=dialog],[role=menu],.pop,aside')||document.body;
  const boxName=el=>{const b=box(el);return b===document.body?'page':b.id||words(b.querySelector('h1,h2,h3')?.textContent)||b.className.split(' ')[0]||b.tagName.toLowerCase();};
  // What a control is, without counts and times, so that it can be found again.
  const mark=el=>{
    const data=[...el.attributes].filter(a=>/^(?:data-(?!crawl)|href$|type$|value$)/.test(a.name)&&a.value.length<60).map(a=>a.name+'='+a.value.replace(/\d{4,}|[0-9a-f]{8}-[\w-]+/g,'#')).join(',');
    return el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+'['+data+']'+(/^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName)?'':words(el.innerText||el.textContent||el.getAttribute('aria-label')||el.title).slice(0,40).replace(/\d+/g,'#'));
  };
  const family=el=>boxName(el)+'|'+el.tagName+'|'+el.className.toString().replace(/\b(?:on|active|selected|open|now)\b/g,'').trim()+'|'+(el.parentElement?.className||'')+'|'+[...el.attributes].filter(a=>a.name.startsWith('data-')).map(a=>a.name).join();
  const SELECT='button,a[href],input,select,textarea,summary,[role=button],[role=menuitem],[role=tab],[role=switch],[role=option],[tabindex="0"]';
  const target=el=>/^(?:checkbox|radio|file)$/.test(el.type||'')&&!shownBig(el)&&el.labels?.[0]||el,shownBig=el=>{const r=el.getBoundingClientRect();return r.width>=20&&r.height>=20&&getComputedStyle(el).opacity!=='0';};
  const hits=(el,x,y)=>{const h=document.elementFromPoint(x,y);return !!h&&(el===h||el.contains(h)||h.contains(el)&&h.tagName==='LABEL'||[...(el.labels||[])].some(l=>l.contains(h)));};
  const W=()=>window.__crawl;
  function controls(){
    const list=[],count=new Map(),covered=[];W().els=[];
    for(const raw of document.querySelectorAll(SELECT)){
      if(raw.closest('[inert],iframe,[role=img]')||raw.type==='hidden'||getComputedStyle(raw).pointerEvents==='none'&&raw.type!=='checkbox'&&raw.type!=='radio')continue;
      const el=target(raw);if(!shown(el))continue;
      let r=el.getBoundingClientRect();
      const mid=()=>{r=el.getBoundingClientRect();return [Math.min(innerWidth-1,Math.max(0,r.left+r.width/2)),Math.min(innerHeight-1,Math.max(0,r.top+r.height/2))];};
      let at=mid();
      if(!hits(el,...at)){el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});at=mid();}
      if(!hits(el,...at)){
        const h=document.elementFromPoint(...at),top=[...document.querySelectorAll('dialog[open]')].pop();
        // Behind a window or a menu is normal. Behind something else in the same place is not.
        const big=h?.getBoundingClientRect();
        if(h&&!(big.width>innerWidth*.9&&big.height>innerHeight*.9)&&raw.tagName!=='CANVAS'&&box(h)===box(el)&&(!top||top.contains(el))&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&!h.closest('[class*=scrim],[class*=overlay],#liveBars,.toast,[role=status],[role=alert]')&&getComputedStyle(h).pointerEvents!=='none')covered.push((name(raw)||mark(raw)).replace(/\d+/g,'#')+' (by '+h.tagName.toLowerCase()+'.'+h.className+' '+words(h.textContent).slice(0,30)+')');
        continue;
      }
      const m=boxName(raw)+'|'+mark(raw),n=count.get(m)||0;count.set(m,n+1);
      const selected=raw.getAttribute('aria-pressed')==='true'||raw.getAttribute('aria-selected')==='true'||raw.getAttribute('aria-current')&&raw.getAttribute('aria-current')!=='false'||raw.type==='radio'&&raw.checked||/(?:^|\s)(?:on|active|selected|current)(?:\s|$)/.test(raw.className);
      list.push({key:m+(n?'~'+n:''),name:name(raw)||mark(raw),family:family(raw),box:boxName(raw),tag:raw.tagName,type:raw.type||'',selected:!!selected,off:raw.disabled||raw.getAttribute('aria-disabled')==='true'||raw.readOnly===true,group:raw.type==='radio'?raw.name:'',code:!!raw.dataset.code,at:W().els.length});
      W().els.push(raw);
    }
    return {list,covered};
  }
  function audit(touch){
    const out=[],add=(kind,what)=>out.push([kind,what]),say=el=>'“'+words(el.innerText||el.textContent||name(el)).slice(0,50)+'” in '+boxName(el),top=[...document.querySelectorAll('dialog[open]')].pop();
    const inside=el=>(!top||top.contains(el))&&!el.closest('iframe,[role=img],.katex,math,svg,[aria-hidden=true]');
    if(document.documentElement.scrollWidth>innerWidth+1)add('wider than the screen','the page is '+document.documentElement.scrollWidth+' wide, the screen '+innerWidth);
    const texts=[];
    for(const el of document.querySelectorAll('body *')){
      if(!inside(el)||!shown(el))continue;
      const own=[...el.childNodes].filter(n=>n.nodeType===3&&n.nodeValue.trim());
      const r=el.getBoundingClientRect(),css=getComputedStyle(el),control=el.matches(SELECT);
      if((own.length||control)&&(r.right>innerWidth+2||r.left<-2)&&r.bottom>0&&r.top<innerHeight){
        let p=el.parentElement,free=true;
        for(;p&&p!==document.body;p=p.parentElement)if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)){const q=p.getBoundingClientRect();free=q.right>innerWidth+2||q.left<-2;if(!free)break;}
        // Panels that wait outside the screen are fine.
        if(free&&r.left<innerWidth-4&&r.right>4)add('wider than the screen',say(el));
      }
      if(control&&css.pointerEvents!=='none'&&!/^(?:hidden|file)$/.test(el.type)&&!name(el)&&!el.placeholder)add('control without a name',mark(el)+' in '+boxName(el));
      if(touch&&control&&css.pointerEvents!=='none'&&!el.disabled&&!el.closest('.md p,.md li,.md td,p,.x-board')&&el.type!=='file'){
        const t=target(el),q=t.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2,lab=el.labels?.[0]?.getBoundingClientRect();
        const w=Math.max(q.width,lab?.width||0),h=Math.max(q.height,lab?.height||0);
        if(y>22&&y<innerHeight-22&&x>0&&x<innerWidth&&hits(t,x,y)){
          const wide=w>=43.5||hits(t,x-21,y)&&hits(t,x+21,y),high=h>=43.5||hits(t,x,y-21)&&hits(t,x,y+21);
          if(!wide||!high)add('touch target under 44 px',(name(el)||mark(el)).slice(0,50)+' ('+Math.round(w)+'×'+Math.round(h)+') in '+boxName(el));
        }
      }
      if(!own.length||/^(?:SCRIPT|STYLE|OPTION|TITLE)$/.test(el.tagName))continue;
      const clipX=/hidden|clip/.test(css.overflowX),clipY=/hidden|clip/.test(css.overflowY),clamp=css.webkitLineClamp!=='none',data=el.closest('[data-raw],.title,.md,.chat-item,.file-chip');
      if(css.display!=='inline'){
        if(clipX&&el.scrollWidth>el.clientWidth+1&&!(css.textOverflow==='ellipsis'&&(data||!control&&!el.closest('button'))))add('text cut off',say(el));
        else if(clipY&&!clamp&&el.scrollHeight>el.clientHeight+3&&r.height>4)add('text cut off',say(el));
      }
      // Colours: everything behind the text is mixed as the screen does it. Text on photos and gradients is left to the eye.
      let back=[0,0,0,0],fade=1,photo=false;
      for(let p=el;p;p=p.parentElement){
        const c=getComputedStyle(p);if(back[3]<.99){if(c.backgroundImage!=='none'||['::before','::after'].some(x=>getComputedStyle(p,x).backgroundImage!=='none'))photo=true;back=over(back,tone(c.backgroundColor));}
        fade*=+c.opacity;if(c.filter!=='none'||c.backgroundClip==='text'||c.webkitTextFillColor==='rgba(0, 0, 0, 0)')photo=true;
        if(back[3]>=.99)break;
      }
      for(let p=el;p;p=p.parentElement)if(p.disabled||p.getAttribute('aria-disabled')==='true')photo=true;
      if(back[3]<.99&&getComputedStyle(el).position==='fixed')photo=true;
      const range=document.createRange();range.selectNodeContents(own[0]);const rects=[...range.getClientRects()].filter(q=>q.width>2&&q.height>2);
      if(!rects.length)continue;
      const q=rects[0],hit=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2),visible=hit&&(el===hit||el.contains(hit)||hit.contains(el));
      if(visible&&!photo&&!document.elementsFromPoint(q.left+q.width/2,q.top+q.height/2).some(e=>/^(?:IMG|VIDEO|CANVAS)$/.test(e.tagName))&&![...document.images].some(i=>{const b=i.getBoundingClientRect();return b.width>150&&b.left<=q.left&&b.right>=q.left+4&&b.top<=q.top&&b.bottom>=q.bottom&&shown(i);})&&back[3]>=.99){
        const ink=tone(css.color),k=ratio(over([ink[0],ink[1],ink[2],ink[3]*fade],back),back),size=parseFloat(css.fontSize),large=size>=24||size>=18.6&&+css.fontWeight>=700;
        if(k<(large?2.95:4.45))add('contrast under '+(large?3:4.5),say(el)+', '+k.toFixed(1)+(document.documentElement.dataset.theme?' ('+document.documentElement.dataset.theme+')':''));
      }
      if(visible)for(const q of rects)if(q.top>=0&&q.bottom<=innerHeight)texts.push({el,q});
    }
    // Two texts in the same place, with nothing solid between them.
    for(let i=0;i<texts.length&&i<700;i++)for(let j=i+1;j<texts.length&&j<700;j++){
      const a=texts[i],b=texts[j];if(a.el===b.el||a.el.contains(b.el)||b.el.contains(a.el))continue;
      const w=Math.min(a.q.right,b.q.right)-Math.max(a.q.left,b.q.left),h=Math.min(a.q.bottom,b.q.bottom)-Math.max(a.q.top,b.q.top);
      if(w<4||h<Math.max(5,Math.min(a.q.height,b.q.height)*.3))continue;
      const stack=document.elementsFromPoint(Math.max(a.q.left,b.q.left)+w/2,Math.max(a.q.top,b.q.top)+h/2),ia=stack.indexOf(a.el),ib=stack.indexOf(b.el);
      if(ia<0||ib<0)continue;
      const [from,to]=[Math.min(ia,ib),Math.max(ia,ib)];
      if(stack.slice(from,to).some(e=>tone(getComputedStyle(e).backgroundColor)[3]>.8))continue;
      add('texts overlap',say(a.el)+' and '+say(b.el));
    }
    return [...new Map(out.map(o=>[o.join('|'),o])).values()];
  }
  const w=window.__crawl={els:[],did:0,why:'',controls,audit,
    note(why){w.did++;w.why=why;},
    arm(){w.did=0;w.why='';w.quiet=new Set(w.noise);},
    noise:new Set(),learn:false};
  const patch=(o,k,why)=>{const old=o?.[k];if(typeof old==='function')try{o[k]=function(...a){w.note(why);return old.apply(this,a);};}catch{}};
  try{Object.defineProperty(navigator.clipboard,'writeText',{value:async()=>w.note('copied')});}catch{}
  try{Object.defineProperty(navigator,'share',{value:undefined});}catch{}
  patch(window.speechSynthesis,'speak','spoke');patch(window.speechSynthesis,'cancel','spoke');patch(HTMLMediaElement.prototype,'play','played');patch(window,'open','opened a window');patch(HTMLInputElement.prototype,'click','picker');patch(HTMLInputElement.prototype,'showPicker','picker');
  addEventListener('change',()=>w.note('changed'),true);addEventListener('input',()=>w.note('typed'),true);
  addEventListener('focusin',e=>{if(/^(?:INPUT|TEXTAREA)$/.test(e.target.tagName))w.note('moved to a field');},true);
  addEventListener('scroll',()=>w.note('scrolled'),true);
  new MutationObserver(list=>{for(const m of list){const t=m.target.nodeType===1?m.target:m.target.parentElement;if(!t)continue;if(w.learn)w.noise.add(t);else if(!w.noise.has(t))w.note('changed the page');}}).observe(document,{subtree:true,childList:true,attributes:true,characterData:true});
}

// ---------------------------------------------------------------- one person at one size
async function visitor(size){
  const context=await browser.newContext({...SIZES[size],reducedMotion:'reduce',permissions:['microphone'],acceptDownloads:true}),touch=size!=='pc';
  await context.addInitScript(()=>{navigator.mediaDevices&&(navigator.mediaDevices.getDisplayMedia=async()=>{const c=document.createElement('canvas');c.width=640;c.height=360;c.getContext('2d').fillRect(0,0,640,360);return c.captureStream(5);});});
  // The iPad and the lying phone use the light look, the others the dark one.
  if(/ipad|landscape/.test(size))await context.addInitScript(()=>{try{localStorage.getItem('xeroyo.look')||localStorage.setItem('xeroyo.look','{"theme":"light"}');}catch{}});
  let p,where='start',broken=false;
  const live=async()=>{
    p=await context.newPage();p.setDefaultTimeout(6000);
    p.on('pageerror',e=>report('page error',String(e.message).slice(0,200),where,size));
    p.on('console',m=>{const at=m.location().url||'';if(m.type()==='error'&&(!at||at.startsWith(site)||/Content Security/.test(m.text()))&&!/Failed to load resource/.test(m.text()))report('console error',m.text().slice(0,200),where,size);});
    p.on('response',r=>{if(r.url().startsWith(site)&&r.status()>=400)report('missing file',r.status()+' '+r.url().slice(site.length),where,size);});
    p.on('requestfailed',r=>{if(r.url().startsWith(site)&&!/ABORTED/.test(r.failure()?.errorText))report('missing file',r.url().slice(site.length)+' '+r.failure()?.errorText,where,size);});
    p.on('download',d=>{p.evaluate(()=>window.__crawl?.note('download')).catch(()=>{});d.cancel().catch(()=>{});});p.on('filechooser',()=>p.evaluate(()=>window.__crawl?.note('picker')).catch(()=>{}));
    p.on('dialog',d=>{report('browser dialog','alert or confirm: '+d.message().slice(0,80),where,size);d.dismiss().catch(()=>{});});
    p.on('popup',w=>{p.evaluate(()=>window.__crawl?.note('opened a window')).catch(()=>{});w.close().catch(()=>{});});p.on('crash',()=>{broken=true;});
    await p.addInitScript(helpers);
    await p.route('**/*',r=>{
      const url=r.request().url();
      if(url.startsWith(site+'/')||/^(?:blob|data):/.test(url))return r.continue();
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
      if(/chat\/completions$/.test(url)){
        const b=r.request().postDataJSON(),text='This is a short answer from the test. It has **bold** words and a list:\n\n- one\n- two\n\n'+EVIL;
        return b.stream===false?r.fulfill({headers:{...cors,'content-type':'application/json'},body:JSON.stringify({choices:[{message:{content:text}}]})})
          :r.fulfill({headers:{...cors,'content-type':'text/event-stream'},body:'data: '+JSON.stringify({choices:[{delta:{content:text}}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
      }
      if(/pollinations/.test(url))return r.fulfill({headers:{...cors,'content-type':'image/png'},body:fs.readFileSync('app/icons/icon-192.png')});
      return r.abort();
    });
  };
  const settle=async(ms=120)=>{await p.waitForTimeout(ms);await p.waitForFunction(()=>{const s=document.getElementById('stopBtn');return !s||s.hidden||!s.offsetParent;},null,{timeout:6000}).catch(()=>{});};
  const learn=async()=>{await p.evaluate(()=>{__crawl.noise.clear();__crawl.learn=true;});await p.waitForTimeout(700);await p.evaluate(()=>{__crawl.learn=false;});};
  const signIn=async()=>{
    await p.waitForSelector('#authForm:visible, #app:visible');await p.waitForTimeout(150);
    if(await p.locator('#app:visible').count())return;
    if(await p.locator('#email:visible').count()){await p.fill('#email','crawl@example.org');await p.fill('#username','Crawler');await p.fill('#password',password);await p.fill('#repeatPassword',password);}
    else{await p.fill('#username','Crawler');await p.fill('#password',password);}
    await p.click('#enterBtn');await p.waitForSelector('#app:visible');
  };
  const fixture=async()=>{
    const photo='data:image/jpeg;base64,'+fs.readFileSync('tests/files/mug.jpg').toString('base64');
    await p.evaluate(async([photo,EVIL])=>{
      const {kit}=await import('/kit.js');kit.settings.noticeSeen=true;
      const md='## A heading\n\nPlain words with **bold**, `code`, a [link](https://example.org/page) and a fact [1].\n\n- first\n- second\n\n| Fruit | Price |\n|---|---|\n| Apple | 2 |\n| Averyveryverylongwordwithoutanyspacesinsideofit | 3 |\n\n```html\n<!doctype html><title>Hi</title><button onclick="this.textContent=1">Press</button>\n```\n\n```python\nprint("hello")\n```\n\nA formula: $$x^2+1$$\n\n> A quote.';
      const t=Date.now(),make=(id,title,messages,n)=>({id,title,messages,updated:t-n*36e5});
      const full=[{role:'user',content:'Show me everything you can write',images:[],time:t-9e5},{role:'assistant',content:md,time:t-8e5,took:4200,steps:['Searched the web for “fruit”'+EVIL,'Read example.org'],sources:[{url:'https://example.org/a',title:EVIL+'An example page'}]},
        {role:'user',content:'What is in these?',images:[photo],files:[{name:'a-rather-long-file-name-for-a-small-chip-2026.pdf',kind:'PDF',detail:'3 pages',size:20000,text:'Some text'}],time:t-7e5},{role:'assistant',content:'A mug.',time:t-6e5,took:2000,steps:[]},
        {role:'user',content:'draw a mug',images:[],picture:true,time:t-5e5},{role:'assistant',content:'',image:{url:photo,w:900,h:700,prompt:EVIL+'a mug',plan:EVIL+'a red mug',seed:1},time:t-4e5,took:9000,steps:['Painted the picture']},
        {role:'user',content:'and now?',images:[],time:t-3e5},{role:'assistant',content:'Every AI model is busy right now. Tap Try again in a moment.',failed:true,time:t-2e5,took:3000,steps:[]},
        {role:'user',content:'Thanks',images:[],time:t-1e5},{role:'assistant',content:'You’re welcome!',time:t,took:1000,steps:[]}];
      const list=kit.chats();
      if(!list.some(c=>c.id==='crawl-full')){list.push(make('crawl-full','Everything in one chat',full,0),make('crawl-two','A second chat with quite a long title to see how it is shortened',[{role:'user',content:'Hi',images:[],time:t},{role:'assistant',content:'Hello!',time:t,took:900,steps:[]}],30),make('crawl-old',EVIL+'Old plans',[{role:'user',content:EVIL+'Plan',images:[],time:t-9e9},{role:'assistant',content:'A plan.',time:t-9e9,took:900,steps:[]}],24*90));}
      await kit.persist();
    },[photo,EVIL]);
  };
  // Back to a known place. A reload is the last resort.
  const base=async(root,hard=false)=>{
    if(broken){await p.close().catch(()=>{});broken=false;await live();hard=true;}
    if(root==='sign-in'){await p.goto(site);await p.waitForSelector('#authForm:visible');await settle();return;}
    for(let i=0;i<4&&!hard;i++){
      if(!await p.evaluate(()=>!!document.querySelector('dialog[open],[role=menu],.pop:not([hidden]),.lightbox')))break;
      await p.keyboard.press('Escape');await p.waitForTimeout(60);
    }
    if(hard||!await p.locator('#app:visible').count()||await p.evaluate(()=>!!document.querySelector('dialog[open]'))){await p.goto(site);await signIn();await fixture();}
    await p.evaluate(async root=>{
      const {kit}=await import('/kit.js');document.getElementById('stopBtn')?.click();kit.closeNav?.();kit.tray?.clear();document.getElementById('previewClose')?.click();
      if(!kit.chats().some(c=>c.id==='crawl-full'))throw Error('lost');
      if(root==='chat')kit.openChat('crawl-full');else kit.newChat();
    },root).catch(async()=>{await fixture();await p.evaluate(async r=>{const {kit}=await import('/kit.js');if(r==='chat')kit.openChat('crawl-full');else kit.newChat();},root);});
    await settle(140);
  };
  const look=async trail=>{
    where=trail.join(' › ');
    if(await p.evaluate(()=>{const h=window.__hit;delete window.__hit;return h;}))report('text is run as HTML','an injected picture ran its script',where,size);
    for(const [kind,what] of await p.evaluate(t=>__crawl.audit(t),touch))report(kind,what,where,size);
    const {list,covered}=await p.evaluate(()=>__crawl.controls());
    for(const c of covered)report('control covered by something else',c,where,size);
    if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,(size+' '+where).replace(/[^\w› -]+/g,'').slice(0,120)+'.png')}).catch(()=>{});
    return list;
  };
  const press=async key=>{
    const at=await p.evaluate(key=>{const c=__crawl.controls().list.find(c=>c.key===key);if(!c)return -1;__crawl.els[c.at].scrollIntoView({block:'center',behavior:'instant'});return c.at;},key);
    if(at<0)return false;
    const h=(await p.evaluateHandle(i=>{const el=__crawl.els[i];return /^(?:checkbox|radio)$/.test(el.type)&&el.getBoundingClientRect().width<20&&el.labels?.[0]||el;},at)).asElement();
    await p.waitForTimeout(30);await p.evaluate(()=>__crawl.arm());
    try{await h.click({timeout:1500});}catch(e){
      if(!await h.evaluate(e=>e.isConnected).catch(()=>false))return true;
      try{await h.click({timeout:1200,position:{x:6,y:6}});}catch(e){if(await h.evaluate(e=>!e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||getComputedStyle(e).pointerEvents==='none'||e.disabled).catch(()=>true))return false;const why=/<[^\n]*intercepts[^\n]*|outside of[^\n]*/.exec(e.message)?.[0];if(why)report('control can’t be clicked',key.split('|').pop().slice(0,80)+' ('+why.slice(0,120)+')',where,size);return false;}
    }
    return true;
  };
  const effect=async()=>{for(let i=0;i<14;i++){const n=await p.evaluate(()=>window.__crawl?[__crawl.did,__crawl.why]:[1,'left the page']).catch(()=>[1,'left the page']);if(n[0])return n[1];await p.waitForTimeout(60);}return '';};
  const visited=new Set(),planned=new Set(),plainFamilies=new Map();let ends=0;
  const keysOf=list=>new Set(list.map(c=>c.key));
  // Walks the given controls. `path` is how to get here again from the root.
  async function walk(root,trail,path,todo){
    const back=async()=>{
      await base(root);
      for(const key of path){await press(key);await settle(160);}
    };
    let here=keysOf(await p.evaluate(()=>__crawl.controls().list));for(const c of todo)planned.add(c.key);
    for(const c of todo){
      if(Date.now()>ends){skipped++;continue;}
      if(visited.has(c.key)||c.off||c.selected||c.code)continue; // one language is enough here: tests/feature-languages.cjs has the others
      const [tries,opened,windows]=plainFamilies.get(c.family)||[0,0,0],twin=trail.length>1&&/~\d+$/.test(c.key);
      if((tries>=3&&!opened||tries>=9&&!windows||twin)&&c.tag!=='SELECT'){skipped++;continue;} // the fourth of a kind that only ticks something
      visited.add(c.key);
      where=[...trail,c.name.slice(0,40)].join(' › ');
      if(process.env.LIST)used.push(size+': '+where);
      try{
        if(!(await p.evaluate(k=>__crawl.controls().list.some(c=>c.key===k),c.key)))await back();
        if(c.tag==='SELECT'){
          const values=await p.evaluate(k=>{const el=__crawl.els[__crawl.controls().list.find(c=>c.key===k)?.at];return el?[el.value,...[...el.options].filter(o=>!o.disabled).map(o=>o.value)]:[];},c.key),[old,...all]=values;
          for(const v of [...all.filter(v=>v!==old).slice(0,3),old]){
            await p.evaluate(([k,v])=>{const el=__crawl.els[__crawl.controls().list.find(c=>c.key===k)?.at];if(el){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}},[c.key,v]);
            await settle(120);if(v!==old)for(const [kind,what] of await p.evaluate(t=>__crawl.audit(t),touch))report(kind,what,where+' = '+v,size);
          }
          continue;
        }
        if(/^(?:TEXTAREA|INPUT)$/.test(c.tag)&&!/^(?:checkbox|radio|button|submit|file|color|range)$/.test(c.type)){
          if(c.type==='password'||root==='sign-in')continue;
          const h=(await p.evaluateHandle(k=>__crawl.els[__crawl.controls().list.find(c=>c.key===k)?.at],c.key)).asElement();
          if(!h)continue;
          const old=await h.inputValue().catch(()=>null);await h.fill(c.type==='number'?'5':c.type==='date'?'2027-01-02':c.type==='time'?'08:30':c.type==='url'?'https://example.org/a':EVIL+' Ünï “test” & 日本',{timeout:1500}).catch(()=>{});await settle(80);
          if(old!==null)await h.fill(old,{timeout:1500}).catch(()=>{});continue;
        }
        if(/^(?:color|file)$/.test(c.type))continue;
        const group=c.group||c.family,was=c.type==='radio'||todo.some(x=>x.family===c.family&&x.selected)?todo.find(x=>x.selected&&(x.group||x.family)===group)?.key:'';
        if(!await press(c.key))continue;
        if(c.type==='range')await p.keyboard.press('ArrowRight');
        const did=await effect();await settle(140);
        if(!did)report('control does nothing',c.name.slice(0,60)+' in '+c.box,where,size);
        const now=await look([...trail,c.name.slice(0,40)]),fresh=now.filter(x=>!here.has(x.key)&&!planned.has(x.key));
        const modal=await p.evaluate(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();return d?{id:d.id||d.className||'dialog',open:document.querySelectorAll('dialog[open]').length}:null;}),before=trail.modal||'';plainFamilies.set(c.family,[tries+1,opened+(fresh.length?1:0),windows+(modal&&modal.id!==before?1:0)]);
        if(DANGER.test(c.name)&&!modal&&!DANGER.test(trail.join(' '))){
          const undo=now.find(x=>/\bundo\b/i.test(x.name));
          if(undo)await press(undo.key);else if(/\b(?:delete|erase|discard)\b/i.test(c.name)&&did&&!fresh.length)report('deletes without asking or Undo',c.name+' in '+c.box,where,size);
        }
        if(modal&&modal.id!==before){
          // The window itself: Escape, a button to close it, and where the keyboard is afterwards.
          const next=Object.assign([...trail,c.name.slice(0,40)],{modal:modal.id});
          if(modal.id!=='ask')await walk(root,next,[...path,c.key],fresh);
          await back();await press(c.key);await settle(160);
          const open=()=>p.evaluate(n=>document.querySelectorAll('dialog[open]').length>=n,modal.open);
          where=next.join(' › ');
          if(await open()){
            await p.keyboard.press('Escape');await p.waitForTimeout(140);
            if(await open())report('Escape doesn’t close it',modal.id,where,size);
            else if(!touch&&await p.evaluate(()=>document.activeElement===document.body||!document.activeElement))report('focus is lost after closing',modal.id+' (opened by '+c.name.slice(0,40)+')',where,size);
            if(!visited.has('closed '+modal.id)){
              visited.add('closed '+modal.id);await back();await press(c.key);await settle(160);
              const x=(await p.evaluate(()=>__crawl.controls().list)).find(x=>/^(?:close|cancel|done|end|back|not now|no|got it|x)\b/i.test(x.name));
              if(!x)report('no button to close it',modal.id,where,size);
              else{await press(x.key);await p.waitForTimeout(160);if(await open())report('its button doesn’t close it',modal.id+' ('+x.name+')',where,size);}
            }
          }
          await back();
        }else if(before&&!modal)await back(); // it closed the window it is in
        else if(fresh.length&&trail.length<6){
          await walk(root,Object.assign([...trail,c.name.slice(0,40)],{modal:before}),[...path,c.key],fresh);await back();
        }else{
          if(was)await press(was); // put a choice back as it was
          else if(c.type==='checkbox')await press(c.key);
          const keys=keysOf(await p.evaluate(()=>__crawl.controls().list));
          if([...here].filter(k=>!keys.has(k)).length)await back();
        }
        here=keysOf(await p.evaluate(()=>__crawl.controls().list));
      }catch(e){
        if(/closed/.test(e.message)&&!/Timeout/.test(e.message))broken=true;
        if(process.env.LIST)used.push('  ! '+e.message.split('\n')[0].slice(0,160));
        report('the walk got stuck',e.message.split('\n')[0].slice(0,120),where,size);
        await base(root,true).catch(()=>{});for(const key of path){await press(key).catch(()=>{});await settle(160);}
        here=keysOf(await p.evaluate(()=>__crawl.controls().list).catch(()=>[]));
      }
    }
  }
  await live();
  for(const root of ['sign-in','home','chat']){
    where=root;await base(root,root!=='sign-in'&&root==='home');await learn();
    const list=await look([root]);let mine=list.filter(c=>!visited.has(c.key));
    // Every part takes its share of the ways in; what they lead to comes with them.
    for(const c of list)planned.add(c.key);
    ends=Date.now()+LIMIT*1000*({'sign-in':.2,home:.5,chat:.3})[root];
    mine=mine.filter((c,i)=>process.env.ONLY?c.name.toLowerCase().includes(process.env.ONLY.toLowerCase()):i%parts===part-1);
    await walk(root,[root],[],mine);
    if(root==='home'){for(const c of list)visited.add(c.key);}
  }
  // The one time that a deletion is confirmed: all chats go, the app stays usable, and signing out ends at the sign-in screen.
  if(process.env.ONLY?process.env.ONLY==='end':part===parts)try{
    where='the end: delete all chats';await base('chat',true);
    const id=await p.evaluate(()=>{const b=document.getElementById('deleteChats');if(!b)return false;document.getElementById('settingsBtn').click();for(let d=b.closest('details');d;d=d.parentElement.closest('details'))d.open=true;b.click();return true;});
    if(!id)report('not found','Delete all chats',where,size);
    else{
      await p.waitForSelector('#ask[open]');await p.click('#yes');await p.waitForFunction(async()=>!(await import('/kit.js')).kit.chats().some(c=>c.messages.length),null,{timeout:4000}).catch(()=>{});
      const left=await p.evaluate(async()=>(await import('/kit.js')).kit.chats().filter(c=>c.messages.length).length);if(left)report('deletion failed',left+' chats left; on the screen: '+await p.evaluate(()=>[...document.querySelectorAll('dialog[open],.toast.show')].map(d=>(d.id||'toast')+' '+d.innerText.replace(/\s+/g,' ').slice(0,120)).join(' | ')),where,size);
      await p.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close()));await p.fill('#input','hello');await p.keyboard.press('Escape');await p.click('#sendBtn');await settle(500);
      if(!/short answer/.test(await p.innerText('#thread')))report('deletion failed','no answer after deleting all chats',where,size);
    }
  }catch(e){report('the walk got stuck',e.message.split('\n')[0].slice(0,140),where,size);}
  await context.close();
}
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');site='http://127.0.0.1:'+web.address().port;const began=Date.now();
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  if(process.env.SHOTS)fs.mkdirSync(process.env.SHOTS,{recursive:true});
  await Promise.all((process.env.SIZE?process.env.SIZE.split(' '):Object.keys(SIZES)).map(size=>visitor(size).catch(e=>report('the walk ended early',e.message.split('\n')[0].slice(0,200),size,size))));
  const kinds=new Map();for(const f of found.values())kinds.set(f.kind,[...(kinds.get(f.kind)||[]),f]);
  // Three of a kind from the same window say enough.
  const few=list=>{const n=new Map();return list.filter(f=>{const k=/ in (\S+?)(?:,|$)/.exec(f.what)?.[1]||f.where.split(' › ').slice(0,3).join();n.set(k,(n.get(k)||0)+1);return n.get(k)<4;}).slice(0,+process.env.MOST||25);};
  if(process.env.LIST)console.log(used.join('\n')+'\n');
  for(const [kind,list] of [...kinds].sort((a,b)=>a[1].length-b[1].length)){
    console.log(kind.toUpperCase()+' ('+list.length+')');
    for(const f of few(list))console.log('  '+f.what+'  ['+[...f.sizes].join(' ')+']  '+f.where);
    if(list.length>few(list).length)console.log('  … and '+(list.length-few(list).length)+' more like these (OUT=file.json has all)');
  }
  if(process.env.OUT)fs.writeFileSync(process.env.OUT,JSON.stringify([...found.values()].map(f=>({...f,sizes:[...f.sizes]})),null,1));
  console.log((found.size?'FAIL ':'PASS ')+found.size+' findings, part '+part+'/'+parts+', '+Math.round((Date.now()-began)/1000)+' s'+(skipped?', '+skipped+' alike or late controls not pressed':''));
  await browser.close();web.close();process.exit(found.size?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
