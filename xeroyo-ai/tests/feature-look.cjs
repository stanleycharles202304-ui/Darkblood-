// Browser checks for the look: themes, text size, sounds, pictures, loading and long chats. No external calls.
// Run from xeroyo-ai with: node tests/feature-look.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.webp':'image/webp'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type','Access-Control-Expose-Headers':'Retry-After'};
const stream=(...packets)=>({headers:{...cors,'content-type':'text/event-stream'},body:packets.map(p=>'data: '+JSON.stringify({choices:[p]})+'\n\n').join('')+'data: [DONE]\n\n'});
const sse=(text,end='stop')=>{
  const out=stream({delta:{content:text}},...(end?[{delta:{},finish_reason:end}]:[]));
  if(!end)out.body=out.body.replace('data: [DONE]\n\n','');
  return out;
};
const picture=()=>({headers:{...cors,'content-type':'image/jpeg'},body:fs.readFileSync('tests/pictures/fox.jpg')});
let failed=0,browser;
async function check(name,run){
  try{await run();console.log('PASS',name);}
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,500),e.stack?.split('\n').find(x=>x.includes('feature-look.cjs')));}
}
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');
  const site='http://127.0.0.1:'+web.address().port,password=crypto.randomUUID(),errors=[];
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
  // reply(model, body, callNumber) answers for the AI, other(url) for every other service.
  async function open(reply,{other=()=>'offline',...options}={}){
    const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',...options}),calls=[],outside=[];
    const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',async r=>{
      const url=r.request().url();
      if(url.startsWith(site+'/'))return r.continue();
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
      let out;
      if(/chat\/completions$/.test(url)){const body=r.request().postDataJSON();calls.push({url,...body});out=await reply(body.model,body,calls.length);}
      else{outside.push(url);out=await other(url,outside.length);}
      return out==='offline'?r.abort():r.fulfill(typeof out==='number'?{status:out,headers:cors,body:'{}'}:out);
    });
    await p.goto(site);await p.waitForSelector('#authForm:visible');
    assert.match(await p.innerText('#authNotice'),/online AI services.+passwords/s);
    await p.fill('#email','studio@example.org');await p.fill('#username','Studio');
    await p.fill('#password',password);await p.fill('#repeatPassword',password);
    await p.click('#enterBtn');await p.waitForSelector('#app:visible');
    return {p,calls,outside};
  }
  const send=async(p,text)=>{
    await p.fill('#input',text);await p.click('#sendBtn');
    await p.waitForFunction(()=>document.querySelector('.assistant .md')&&document.getElementById('stopBtn').hidden,null,{timeout:20000});
    return p.locator('.assistant .md').last().innerText();
  };

  // The lowest contrast of the text on the screen against the plain colour behind it. Text on photos is left out.
  const contrast=p=>p.evaluate(()=>{
    const rgb=c=>{const m=c.match(/[\d.]+/g).map(Number);return [m[0],m[1],m[2],m[3]??1];},mix=(a,b)=>a.slice(0,3).map((x,i)=>x*a[3]+b[i]*(1-a[3]));
    const lum=c=>{const v=c.slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;});return .2126*v[0]+.7152*v[1]+.0722*v[2];};
    let worst=[99,''],seen=0;
    for(const el of document.querySelectorAll('body *')){
      if(![...el.childNodes].some(n=>n.nodeType===3&&n.data.trim())||!el.checkVisibility({opacityProperty:true,visibilityProperty:true})||el.closest('.card,.showcase,.call,:disabled,option,.welcome,.topbar,.toast:not(.show)'))continue;
      const r=el.getBoundingClientRect();if(!r.width||r.bottom<0||r.top>innerHeight)continue;
      if(document.querySelector('dialog[open]')&&!el.closest('dialog[open]'))continue;
      const layers=[];let photo=false;
      for(let n=el;n;n=n.parentElement){const s=getComputedStyle(n);if(/url/.test(s.backgroundImage)&&n!==el)photo=true;const c=rgb(s.backgroundColor);if(c[3])layers.push(c);if(c[3]===1)break;}
      if(photo)continue;
      let back=[255,255,255];for(const c of layers.reverse())back=mix(c,back);
      const fore=mix(rgb(getComputedStyle(el).color),back),[a,b]=[lum(fore),lum(back)].sort((x,y)=>y-x),v=(a+.05)/(b+.05);seen++;
      if(v<worst[0])worst=[v,(el.id||el.className||el.tagName)+' "'+el.textContent.trim().slice(0,30)+'"'];
    }
    return {worst:+worst[0].toFixed(2),what:worst[1],seen};
  });
  const ANSWER='Here is **the answer** with `code`, [a link](https://example.com/) and $E = mc^2$.\n\n> A quote\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```js\nconst a = 1; // note\nlet b = "text";\n```\n';
  const phone={viewport:{width:393,height:852},isMobile:true,hasTouch:true};

  await check('opens with a loading screen that goes away, without the heavy parts',async()=>{
    const context=await browser.newContext({viewport:{width:1300,height:860}}),p=await context.newPage(),asked=[];
    p.on('request',r=>asked.push(r.url().slice(site.length)));p.on('pageerror',e=>errors.push(e.message));
    await p.goto(site,{waitUntil:'commit'});
    await p.waitForSelector('#splash .logo');
    assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).backgroundColor),'rgb(15, 19, 21)');
    await p.waitForSelector('#authForm:visible');await p.waitForSelector('#splash',{state:'detached'});
    assert.ok(!asked.some(u=>/highlight|katex/.test(u)),'heavy parts were loaded at the start');
    assert.equal(await p.locator('img[src*=icon-192]').count(),0);
    await context.close();
  });
  await check('themes, colours and text size: chosen, readable, remembered',async()=>{
    for(const options of [{},phone]){
      const {p}=await open(()=>sse(ANSWER),options);
      await send(p,'show me');
      for(const theme of ['dark','light'])for(const accent of ['coral','amber','sage','sky','lilac','rose']){
        await p.evaluate(()=>document.getElementById('settingsBtn').click());
        await p.check(`[name=look-theme][value=${theme}]`,{force:true});await p.check(`[name=look-accent][value=${accent}]`,{force:true});
        const inside=await contrast(p);await p.click('#saveSettings');
        await p.waitForFunction(()=>!document.querySelector('dialog[open]'));
        const chat=await contrast(p);
        for(const c of [inside,chat])assert.ok(c.worst>=4.5&&c.seen>8,theme+' '+accent+': '+JSON.stringify(c));
        assert.equal(await p.getAttribute('html','data-theme'),theme);
      }
      await p.evaluate(()=>document.getElementById('settingsBtn').click());
      const size=()=>p.evaluate(()=>[parseFloat(getComputedStyle(document.querySelector('.md')).fontSize),document.documentElement.scrollWidth-innerWidth]);
      const before=await size();await p.check('[name=look-text][value=huge]',{force:true});const after=await size();
      assert.ok(after[0]>before[0]*1.28,'text did not grow');assert.ok(after[1]<=0,'page got too wide');
      await p.evaluate(()=>document.getElementById('settings').close());
      await p.reload();await p.waitForSelector('#authForm:visible');
      assert.deepEqual(await p.evaluate(()=>({...document.documentElement.dataset})),{theme:'light',accent:'rose',text:'huge'});
      await p.context().close();
    }
  });
  await check('"same as this device" follows the device while the app is open',async()=>{
    const {p}=await open(()=>sse('ok'),{colorScheme:'light'});
    assert.equal(await p.getAttribute('html','data-theme'),'dark');
    await p.evaluate(()=>document.getElementById('settingsBtn').click());await p.check('[name=look-theme][value=device]',{force:true});
    assert.equal(await p.getAttribute('html','data-theme'),'light');
    await p.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    await p.context().close();
  });
  await check('sounds are off until they are turned on',async()=>{
    const {p}=await open(()=>sse('ok'));
    await p.evaluate(()=>{window.tones=0;const start=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(...a){window.tones++;return start.apply(this,a);};});
    await send(p,'one');assert.equal(await p.evaluate(()=>window.tones),0);
    await p.evaluate(()=>document.getElementById('settingsBtn').click());await p.check('#set-sounds');await p.click('#saveSettings');
    const tried=await p.evaluate(()=>window.tones);assert.ok(tried>0);
    await send(p,'two');assert.equal(await p.evaluate(()=>window.tones)-tried,8);
    await p.context().close();
  });
  await check('pictures: painting frame, gallery, big view, swipe, download, make another',async()=>{
    for(const options of [{},phone]){
      let free;const wait=new Promise(r=>free=r);
      const {p,outside}=await open((m,b)=>sse(/Look at the picture/.test(JSON.stringify(b.messages))?'OK':'a small fox with a book, warm light'),{...options,acceptDownloads:true,other:async()=>{await wait;return picture();}});
      await p.fill('#input','Make a picture of a fox reading');await p.click('#sendBtn');
      await p.waitForSelector('.painting .logo.think');const frame=await p.locator('.painting').boundingBox();assert.ok(Math.abs(frame.width/frame.height-1)<.03);
      assert.equal(await p.locator('.msg.assistant .msg-actions').evaluate(e=>getComputedStyle(e).visibility),'hidden');
      free();await p.waitForFunction(()=>document.getElementById('stopBtn').hidden&&document.querySelector('.gen img'));
      await p.setInputFiles('#fileInput','tests/pictures/car.jpg');await p.waitForSelector('.thumb img');await send(p,'what is this?');
      await p.evaluate(()=>document.getElementById('picturesBtn').click());await p.waitForSelector('#gallery[open] .shot');
      assert.equal(await p.locator('.shot').count(),2);
      await p.click('[data-show=made]');assert.equal(await p.locator('.shot').count(),1);await p.click('[data-show=all]');
      await p.locator('.shot').first().click();await p.waitForSelector('.lightbox[open] img[src]');
      assert.equal(await p.innerText('#bigCount'),'1 of 2');
      await p.evaluate(()=>{const s=document.querySelector('.big-strip');s.scrollLeft=s.clientWidth;});
      await p.waitForFunction(()=>document.getElementById('bigCount').textContent==='2 of 2');
      await p.keyboard.press('ArrowLeft');await p.waitForFunction(()=>document.getElementById('bigCount').textContent==='1 of 2');await p.keyboard.press('ArrowRight');
      await p.waitForFunction(()=>document.getElementById('bigText').textContent.includes('fox'));
      const [file]=await Promise.all([p.waitForEvent('download'),p.click('[data-big=save]')]);
      assert.match(file.suggestedFilename(),/fox.*\.jpg$/);assert.ok(fs.statSync(await file.path()).size>10000);
      const asked=outside.length;await p.click('[data-big=again]');
      await p.waitForFunction(()=>document.querySelectorAll('.gen img').length===2&&document.getElementById('stopBtn').hidden);
      assert.ok(outside.length>asked);assert.equal(await p.locator('dialog[open]').count(),0);
      await p.locator('.gen img').first().click();await p.waitForSelector('.lightbox[open]');await p.keyboard.press('Escape');await p.waitForSelector('.lightbox[open]',{state:'detached'}).catch(()=>{});
      assert.equal(await p.locator('.lightbox[open]').count(),0);
      await p.context().close();
    }
  });
  await check('long chats open at the end and fill up in order; code and formulas get their look late',async()=>{
    const {p}=await open(()=>sse(ANSWER));
    await p.evaluate(async text=>{const {kit}=await import('./kit.js'),c={id:'long',title:'Long',messages:[],updated:Date.now()};for(let i=0;i<60;i++)c.messages.push({role:'user',content:'Question '+i,time:1},{role:'assistant',content:text,time:1});kit.chats().unshift(c);kit.openChat('long');},ANSWER);
    const s=await p.evaluate(()=>{const s=document.getElementById('scroll');return [document.querySelectorAll('.msg').length,s.scrollHeight-s.scrollTop-s.clientHeight];});
    assert.ok(s[0]<60&&s[1]<3,'start '+s);
    await p.evaluate(async()=>(await import('./kit.js')).kit.wholeThread());assert.equal(await p.locator('.msg').count(),120);
    const all=await p.evaluate(()=>{const s=document.getElementById('scroll');return {order:[...document.querySelectorAll('.msg')].every((m,i)=>+m.dataset.index===i),away:s.scrollHeight-s.scrollTop-s.clientHeight};});
    assert.ok(all.order);assert.ok(all.away<3,'moved by '+all.away);
    await p.waitForFunction(()=>document.querySelectorAll('.msg .hljs-keyword').length===120&&document.querySelectorAll('.msg math').length===60&&!document.querySelector('[data-code],[data-tex]'));
    await p.evaluate(async()=>{const {kit}=await import('./kit.js');kit.renderAll();kit.wholeThread();if(document.querySelectorAll('.msg').length!==120)throw Error('wholeThread');});
    await p.context().close();
  });
  await check('the preview leaves room for the chat, and its width can be changed',async()=>{
    const {p}=await open(()=>sse('```html\n<!doctype html><html><body><h1>Hi</h1></body></html>\n```'));
    await send(p,'make a page');await p.click('.preview-btn');
    const wide=()=>p.evaluate(()=>[document.querySelector('.main').clientWidth,document.getElementById('preview').clientWidth,document.getElementById('sidebar').checkVisibility({visibilityProperty:true})]);
    const [chat,side,bar]=await wide();assert.ok(chat>=600&&side>=600&&!bar,'chat '+chat+' preview '+side);
    await p.focus('.preview-grip');await p.keyboard.press('ArrowRight');{const now=await wide();assert.ok(now[0]>chat+20,'chat '+chat+' -> '+now+', focus on '+await p.evaluate(()=>document.activeElement.className||document.activeElement.id));}
    const box=await p.locator('.preview-grip').boundingBox();await p.mouse.move(box.x+6,300);await p.mouse.down();await p.mouse.move(box.x-150,300,{steps:4});await p.mouse.up();
    assert.ok((await wide())[1]>side+60);
    await p.click('#menuBtn');assert.ok((await wide())[2]);await p.click('#scrim',{position:{x:900,y:400}});
    await p.click('#previewClose');assert.ok((await wide())[2]);
    // A page that starts slowly does not take the keyboard from someone who is typing.
    await p.evaluate(()=>{document.querySelector('.preview-btn').click();document.getElementById('input').focus();});await p.keyboard.type('still typing',{delay:60});
    await p.waitForTimeout(700);assert.equal(await p.inputValue('#input'),'still typing');
    await p.context().close();
  });
  await check('odd things kept on the device, and a part that does not arrive, never lock the app',async()=>{
    for(const kept of ['"text"','[1,2]','{"theme":"__proto__","accent":7,"text":null,"sounds":"yes"}','{broken']){
      const context=await browser.newContext(),p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(v=>localStorage.setItem('xeroyo.look',v),kept);await p.goto(site);await p.waitForSelector('#authForm:visible');
      assert.deepEqual(await p.evaluate(()=>[{...document.documentElement.dataset},window.xeroyoLook.get()]),[{theme:'dark',accent:'coral',text:'normal'},{theme:'dark',accent:'coral',text:'normal',sounds:false}]);
      await context.close();
    }
    const context=await browser.newContext(),p=await context.newPage();await p.clock.install();let cut=true;
    await p.route('**/brain.js*',r=>cut?r.abort():r.continue());await p.goto(site);await p.waitForSelector('#splash .logo');
    await p.clock.fastForward(16000);await p.waitForSelector('#retry');cut=false;await p.click('#retry');await p.waitForSelector('#authForm:visible');
    assert.equal(await p.locator('#retry').count(),0);await context.close();
  });
  await check('code and formulas stay readable when their parts do not load, and get their look the next time',async()=>{
    const {p}=await open(()=>sse(ANSWER),{serviceWorkers:'block'});let cut=true;await p.route(/vendor\/(highlight|katex)\.js/,r=>cut?r.abort():r.continue());
    await send(p,'show me');await p.waitForTimeout(300);
    assert.match(await p.innerText('.assistant .md'),/E = mc\^2[\s\S]*const a = 1; \/\/ note/);
    cut=false;await p.reload();await p.waitForSelector('#authForm:visible');await p.context().close();
  });
  await check('pictures with odd texts are safe, a draft stays when making another, 200 pictures open fast',async()=>{
    const {p}=await open((m,b)=>sse(/Look at the picture/.test(JSON.stringify(b.messages))?'OK':'a fox'),{other:async()=>picture()});
    const src='data:image/jpeg;base64,'+fs.readFileSync('tests/pictures/fox.jpg').toString('base64');
    await p.evaluate(async src=>{const {kit}=await import('./kit.js');kit.settings.noticeSeen=true;
      kit.current().messages.push({role:'user',content:'<img src=x onerror=window.bad=1>',time:1,images:[src,'javascript:alert(1)','https://example.com/x.png']},{role:'assistant',content:'',time:2,image:{url:src,prompt:''}},{role:'assistant',content:'',time:2,image:{url:src,prompt:'"><script>window.bad=1</script>'}});},src);
    await p.click('#picturesBtn');await p.waitForSelector('.shot img.in');assert.equal(await p.locator('.shot').count(),3);
    await p.locator('.shot').nth(1).click();await p.waitForSelector('.lightbox[open]');assert.equal(await p.innerText('#bigCount'),'2 of 3');
    await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.querySelector('.lightbox[open]'));assert.equal(await p.locator('#gallery[open]').count(),1);
    await p.keyboard.press('Escape');assert.equal(await p.evaluate(()=>window.bad),undefined);
    await p.fill('#input','My draft');await p.click('#picturesBtn');await p.locator('.shot').first().click();await p.click('[data-big=again]');
    await p.waitForFunction(()=>document.getElementById('stopBtn').hidden&&document.querySelector('.gen img'));assert.equal(await p.inputValue('#input'),'My draft');
    const took=await p.evaluate(async src=>{const {kit}=await import('./kit.js');for(let i=0;i<200;i++)kit.current().messages.push({role:'user',content:'Photo '+i,time:1,images:[src]});const t=performance.now();document.getElementById('picturesBtn').click();await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));return performance.now()-t;},src);
    assert.ok(took<1500,'gallery took '+Math.round(took));
    await p.locator('.shot').first().click();for(let i=0;i<5;i++)await p.keyboard.press('ArrowRight');assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.big-cell img')].filter(i=>i.src).length)<=3);
    await p.context().close();
  });
  await check('the message box and its buttons stay on the screen, on every size, also with attachments',async()=>{
    for(const viewport of [{width:320,height:568},{width:393,height:852},{width:852,height:393},{width:820,height:1180},{width:900,height:560}]){
      const {p}=await open(()=>sse('ok'),{viewport,isMobile:viewport.width!==900,hasTouch:true});
      const seen=async what=>{const r=await p.evaluate(()=>['input','sendBtn','attachBtn'].map(i=>{const b=document.getElementById(i).getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight+1&&b.left>=0&&b.right<=innerWidth;}));assert.deepEqual(r,[true,true,true],what+' '+viewport.width+'x'+viewport.height);};
      await seen('empty');await p.setInputFiles('#fileInput',['tests/pictures/car.jpg','tests/pictures/fox.jpg','tests/files/report.pdf','tests/files/sales.xlsx']);
      await p.waitForFunction(()=>document.querySelectorAll('#attachments>*').length===4&&!document.querySelector('#attachments .spinner'));await seen('attached');
      await p.click('#attachBtn');const m=await p.locator('#plusMenu').boundingBox();assert.ok(m.y>=0&&m.y+m.height<=viewport.height+1,'+ menu '+JSON.stringify(m));
      await p.context().close();
    }
  });
  await check('one privacy text; dialogs opened many times leave nothing behind',async()=>{
    const {p}=await open(()=>sse('ok'));assert.equal((await p.locator('#settings').evaluate(e=>e.textContent)).split('Kilo Gateway').length,2);
    const round=()=>p.evaluate(async()=>{for(const id of ['settingsBtn','accountBtn','picturesBtn','exploreBtn']){document.getElementById(id).click();await new Promise(r=>setTimeout(r));const d=document.querySelector('dialog[open]');if(!d)throw Error(id+' did not open');d.close();}return document.querySelectorAll('*').length;});
    await round();const first=await round();for(let i=0;i<25;i++)await round();assert.ok(await round()<=first+5,'more and more elements');
    await p.context().close();
  });
  await check('no page errors',async()=>assert.deepEqual(errors.filter(e=>!/sandboxed/.test(e)),[]));
  await browser.close();web.close();process.exit(failed?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
