// Browser checks for the AI with stubbed services. No external calls.
// Run from xeroyo-ai with: node tests/smart.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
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
const use=(name,args,text='')=>{
  const whole=JSON.stringify(args),half=Math.ceil(whole.length/2);
  return stream({delta:{content:text,tool_calls:[{index:0,id:'c1',function:{name,arguments:whole.slice(0,half)}}]}},{delta:{tool_calls:[{index:0,function:{arguments:whole.slice(half)}}]}},{delta:{},finish_reason:'tool_calls'});
};
const json=body=>({headers:{...cors,'content-type':'application/json'},body:JSON.stringify(body)});
const plain=body=>({headers:{...cors,'content-type':'text/plain'},body});
const picture=()=>({headers:{...cors,'content-type':'image/png'},body:fs.readFileSync('app/icons/favicon-32.png')});
const lastText=b=>{const c=b.messages.at(-1).content;return typeof c==='string'?c:c.map(x=>x.text||'').join('');};
let failed=0,browser;
async function check(name,run){
  try{await run();console.log('PASS',name);}
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,500),e.stack?.split('\n').find(x=>x.includes('smart.cjs')));}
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
  const signIn=async p=>{
    await p.reload();await p.waitForSelector('#access:visible, #app:visible');await p.waitForTimeout(200);
    if(await p.locator('#access:visible').count()){await p.fill('#username','Studio');await p.fill('#password',password);await p.click('#enterBtn');await p.waitForSelector('#app:visible');}
  };

  // A few at a time, so a slow machine does not turn into false failures.
  const list=[
  ()=>check('A new account chats at once, with no download and no question',async()=>{
    const {p,calls,outside}=await open(()=>sse('Doing great! How about you?'));
    assert.match(await send(p,'how are you?'),/How about you/);
    assert.equal(calls.length,1);assert.equal(calls[0].stream,true);assert.deepEqual(outside,[]);
    const system=calls[0].messages[0].content;
    assert.match(system,/talks naturally/);assert.match(system,/exactly what was asked/);assert.match(system,/ask before you change the plan/);
    assert.match(await p.innerText('.work.finished .work-now'),/^Worked for \d+s$/);
    await p.context().close();
  }),
  ()=>check('A busy or broken service is skipped without waiting',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?429:n===2?503:sse('Answered by the third'));
    const start=Date.now();assert.match(await send(p,'Tell me a joke'),/Answered by the third/);
    assert.equal(calls.length,3);assert.equal(new Set(calls.map(c=>c.model)).size,3);assert(Date.now()-start<5000);
    await send(p,'Another one');assert(!calls.slice(0,2).some(c=>c.model===calls[3].model),'busy models rest for a minute');await p.context().close();
  }),
  ()=>check('A silent service is replaced within seconds',async()=>{
    const {p}=await open((m,b,n)=>n===1?new Promise(()=>{}):sse('Here I am'));
    const start=Date.now();assert.match(await send(p,'Tell me a joke'),/Here I am/);const spent=Date.now()-start;assert(spent<14000,'took '+spent);await p.context().close();
  }),
  ()=>check('Long code that hits the output limit is finished',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?sse('```html\n<h1>Snake</h1>\n<p>first half','length'):sse(' second half</p>\n```\nOpen it in a browser.'));
    await send(p,'Make me a snake game');
    assert.match(await p.locator('.assistant pre code').innerText(),/first half second half<\/p>/);
    assert.equal(await p.locator('.assistant pre').count(),1);assert.equal(calls.length,2);
    assert.match(calls[0].messages[0].content,/complete, working program/);
    assert.equal(calls[1].messages.at(-2).role,'assistant');
    await send(p,'the button doesnt work');assert.match(calls[2].messages[0].content,/complete, working program/);
    assert.match(JSON.stringify(calls[2].messages),/first half second half/);await p.context().close();
  }),
  ()=>check('A dropped connection is picked up by the next service',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?sse('The sky is ',''):sse('blue.'));
    assert.match(await send(p,'Why is the sky blue'),/The sky is blue\./);assert.notEqual(calls[0].model,calls[1].model);await p.context().close();
  }),
  ()=>check('With no connection the error is clear and can be retried',async()=>{
    let up=false;const {p}=await open(()=>up?sse('Back online'):'offline');
    assert.match(await send(p,'Tell me a story'),/couldn’t reach the internet/);
    up=true;await p.locator('[data-act=regen]').last().click();await p.waitForFunction(()=>/Back online/.test(document.querySelector('.assistant:last-child .md').innerText));await p.context().close();
  }),
  ()=>check('It searches by itself, reads pages, cites them and shows the steps',async()=>{
    const results=[1,2,3].map(n=>({url:'https://site'+n+'.example.com/story',title:'Story '+n,snippet:'Snippet '+n,published_at:'2026-12-20'}));
    const {p,calls,outside}=await open((m,b,n)=>n===1?use('web_search',{query:'rocket launch December 2026'},'Let me check.'):sse('It launched on Tuesday [2]. Use list[1] in code: `a[1]`.'),
      {other:url=>/freeserp/.test(url)?plain(JSON.stringify({ok:true,results})):/r\.jina\.ai/.test(url)?plain('Full article text about the launch.'):'offline'});
    const text=await send(p,'did that rocket go up yet');
    assert.match(text,/launched on Tuesday 2/);assert.doesNotMatch(text,/Let me check/);
    assert.equal(calls[0].tools.some(t=>t.function.name==='web_search'),true);
    const result=calls[1].messages.at(-1);assert.equal(result.role,'tool');assert.match(result.content,/Full article text/);
    assert.equal(await p.locator('.assistant .cite').first().getAttribute('href'),'https://site2.example.com/story');
    assert.equal(await p.locator('.assistant code a').count(),0);
    assert.match(await p.innerText('.sources'),/site2\.example\.com/);
    const steps=await p.locator('.work-steps li').allTextContents();
    assert.match(steps[0],/^Searched the web for “rocket launch/);assert(steps.filter(s=>/^Read site[123]\.example\.com/.test(s)).length>=2,steps.join(' / ')); // It goes on when two of the three pages are there.
    assert(outside.some(u=>/freeserp/.test(u)));await p.context().close();
  }),
  ()=>check('With search off it never searches',async()=>{
    const {p,calls,outside}=await open(()=>sse('Okay'));
    await p.click('#settingsBtn');await p.uncheck('#webSearch');await p.click('#saveSettings');await p.waitForSelector('#settings',{state:'hidden'});
    await send(p,'latest space news');assert.equal(calls[0].tools.some(t=>t.function.name==='web_search'),false);assert.deepEqual(outside,[]);await p.context().close();
  }),
  ()=>check('A search query with private details is not sent',async()=>{
    const {p,calls,outside}=await open((m,b,n)=>n===1?use('web_search',{query:'my password is hunter2'}):sse('Okay'));
    await send(p,'look into it');assert.match(calls[1].messages.at(-1).content,/private details/);assert.deepEqual(outside,[]);await p.context().close();
  }),
  ()=>check('Pictures are made at once, checked, and repainted when something is missing',async()=>{
    let checks=0;
    const {p,calls,outside}=await open((m,b)=>/asked for this picture/.test(lastText(b))?sse(++checks===1?'a golden dog':'OK'):sse('A golden dog and a red car on a sunny beach, both large and fully visible.'),{other:picture});
    await send(p,'draw a red car and a golden dog on a beach');
    assert.equal(await p.locator('#ask[open]').count(),0);assert.equal(await p.locator('.assistant .gen img').count(),1);
    const painted=outside.filter(u=>/pollinations/.test(u)).map(decodeURIComponent);
    assert.equal(painted.length,2);assert.match(painted[0],/golden dog and a red car/);assert.match(painted[1],/Large in front: a golden dog/);
    assert.equal(checks,2);assert(calls.filter(c=>JSON.stringify(c.messages).includes('image_url')).every(c=>/particle|omni|super-vl|openrouter|^Qwen3/.test(c.model)));
    assert.match((await p.locator('.work-steps li').allTextContents()).join('|'),/Missing: a golden dog\|Painted it again/);await p.context().close();
  }),
  ()=>check('A busy picture maker is waited for, with a countdown',async()=>{
    const {p}=await open((m,b)=>/asked for this picture/.test(lastText(b))?sse('OK'):sse('A fluffy cat, large and fully visible.'),{other:(u,n)=>n===1?{status:402,headers:cors,body:'{"error":{"message":"Free limit reached. Retry after 2s, or wait."}}'}:picture()});
    await p.fill('#input','draw a cat');await p.click('#sendBtn');await p.waitForFunction(()=>/Waiting for the picture maker, \d+s left/.test(document.querySelector('.work-now')?.textContent));
    await p.waitForSelector('.assistant .gen img');await p.context().close();
  }),
  ()=>check('The AI can make a picture in the middle of a chat',async()=>{
    const {p}=await open((m,b,n)=>n===1?use('create_picture',{prompt:'A tiny blue dragon'}):/asked for this picture/.test(lastText(b))?sse('OK'):sse('Here is your dragon!'),{other:picture});
    assert.match(await send(p,'surprise me with a dragon'),/Here is your dragon/);assert.equal(await p.locator('.assistant .gen img').count(),1);await p.context().close();
  }),
  ()=>check('Attached pictures only go to models that can see, also for follow-ups',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?429:sse('A small logo'));
    await p.setInputFiles('#fileInput','app/icons/favicon-32.png');await p.waitForSelector('.thumb');
    assert.match(await send(p,'What is this'),/logo/);await send(p,'what colour is it');
    assert(calls.every(c=>/particle|omni|super-vl|openrouter|^Qwen3/.test(c.model)&&JSON.stringify(c.messages).includes('image_url')));await p.context().close();
  }),
  ()=>check('It knows where things are and opens them',async()=>{
    const {p,calls}=await open((m,b,n)=>use('open_screen',{screen:'password'},'Open Account from your name at the bottom of the sidebar, then “Change password”. Type your current password, then the new one twice, and press “Update password”.'));
    assert.match(await send(p,'where do i change my password'),/bottom of the sidebar/);assert.equal(calls.length,1);
    await p.waitForSelector('#account[open]');assert.equal(await p.locator('#pwDetails').getAttribute('open'),'');
    const guide=await p.evaluate(async()=>{
      const {GUIDE,PLACES}=await import('./guide.js'),gone=Object.values(PLACES).flatMap(([,...ids])=>ids).filter(id=>!document.getElementById(id));
      // Every quoted or listed control in the guide has to exist on a screen.
      const page=document.body.textContent+[...document.querySelectorAll('[title],[placeholder],[aria-label]')].map(e=>[e.title,e.placeholder,e.ariaLabel].join(' ')).join(' ');
      return {gone,missing:[...GUIDE.matchAll(/"([^"]+)"/g)].map(m=>m[1]).filter(t=>!page.includes(t))};
    });
    assert.deepEqual(guide,{gone:[],missing:[]});await p.context().close();
  }),
  ()=>check('Settings are kept, and changing them needs no Save',async()=>{
    const {p,calls}=await open(()=>sse('Hi!'));
    await p.click('#settingsBtn');await p.selectOption('#style','short');await p.fill('#persona','Call me Captain.');await p.keyboard.press('Escape');
    await p.waitForSelector('#settings',{state:'hidden'});await p.waitForFunction(()=>/Settings saved/.test(document.getElementById('toast').textContent));await signIn(p);
    await send(p,'hello');assert.match(calls[0].messages[0].content,/Keep answers short.+Call me Captain\./s);
    await p.click('#settingsBtn');await p.click('#deleteChats');await p.click('#yes');await p.waitForFunction(()=>!document.querySelector('.chat-item'));
    await p.context().close();
  }),
  ()=>check('Code is run before it is shown as finished, and repaired when it fails',async()=>{
    const page=script=>'```html\n<!doctype html><html><body><h1>Counter</h1><script>'+script+'</script></body></html>\n```\nTap the button.';
    const {p,calls}=await open((m,b,n)=>n===1?sse(page('const total;')):n===2?sse(page('missingThing()')):sse(page('document.title="ok"')));
    await send(p,'make me a counter app');assert.equal(calls.length,3);
    assert.match(calls[1].messages.at(-1).content,/Missing initializer/);assert.match(calls[2].messages.at(-1).content,/missingThing/);
    assert.match(await p.locator('.assistant pre code').innerText(),/document\.title/);
    assert.match((await p.locator('.work-steps li').allTextContents()).join('|'),/Found an error: .+Fixed it\|.+Tested it again: no errors$/);await p.context().close();
  }),
  ()=>check('A program is written, not painted, when the model reaches for a picture',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?use('create_picture',{prompt:'A modern app interface mockup'}):sse('```html\n<!doctype html><h1>Splitter</h1><script>1</script>\n```'));
    await send(p,'yo i wanna split bills with my friends easily');assert.equal(calls.length,2);
    assert.match(calls[1].messages.at(-1).content,/No picture was made/);assert.equal(await p.locator('.gen img').count(),0);await p.context().close();
  }),
  ()=>check('Formulas are drawn, prices stay text, and a page without code marks can be run',async()=>{
    const {p}=await open((m,b,n)=>n===1?sse('Area:\n\n$$A = \\pi r^2$$\n\nInline \\(x^2\\) and $\\frac{1}{2}$. It costs $5 or $10. Broken: $$\\nope{$$'):sse('Here it is:\n<!DOCTYPE html>\n<html><body><h1>Hi</h1><script>1</script></body></html>\nEnjoy!'));
    await send(p,'explain the area of a circle to me');
    await p.waitForFunction(()=>document.querySelectorAll('.msg math').length>=3);assert.equal(await p.locator('.msg math').count(),3);const text=await p.locator('.msg').last().innerText();
    assert.match(text,/It costs \$5 or \$10/);assert.ok(!text.includes('\\pi'));
    await send(p,'make me a hello page in html');
    assert.equal(await p.locator('[data-act="preview"]').count(),1);assert.match(await p.locator('.msg').last().innerText(),/Enjoy!/);await p.context().close();
  }),
  ()=>check('The + menu and Explore open and close',async()=>{
    const {p}=await open(()=>sse('Hi!'));
    await p.click('#attachBtn');assert.match(await p.innerText('#plusMenu'),/Photos and videos[\s\S]*Files/);await p.keyboard.press('Escape');assert.equal(await p.locator('#plusMenu').count(),0);
    await p.click('#exploreBtn');await p.waitForSelector('#explore[open]');await p.keyboard.press('Escape');await p.waitForSelector('#explore',{state:'hidden'});await p.context().close();
  }),
  ()=>check('Two open windows keep each other’s messages',async()=>{
    const {p}=await open(()=>sse('Noted.'));await send(p,'first window start');
    const q=await p.context().newPage();q.setDefaultTimeout(9000);
    await q.route(u=>/chat\/completions/.test(u.href),r=>r.request().method()==='OPTIONS'?r.fulfill({status:204,headers:cors}):r.fulfill(sse('Noted.')));
    await q.goto(site);await q.waitForSelector('#authForm:visible');await q.fill('#username','Studio');await q.fill('#password',password);await q.click('#enterBtn');await q.waitForSelector('#app:visible');
    await q.click('#newChatBtn');await send(q,'second window message');await send(p,'first window again');await send(q,'second window again');
    await p.waitForTimeout(300);await p.close();await signIn(q);const all=()=>q.locator('.chat-item .title').allTextContents();
    assert.deepEqual((await all()).sort(),['first window start','second window message']);
    await q.click('.chat-item:has-text("first window start")');assert.match(await q.innerText('#thread'),/first window again/);
    await q.click('.chat-item:has-text("second window message")');assert.match(await q.innerText('#thread'),/second window again/);await q.context().close();
  }),
  ()=>check('Stopping keeps what was written and shows the time',async()=>{
    const {p}=await open(()=>new Promise(()=>{}));
    await p.fill('#input','Tell me a long story');await p.click('#sendBtn');await p.waitForSelector('.work[open] .work-dot',{state:'attached'});
    await p.waitForFunction(()=>document.querySelector('.work-time').textContent.replace(/\D/g,'')>=2);
    await p.click('#stopBtn');assert.match(await p.locator('.assistant .md').innerText(),/Stopped/);assert.match(await p.innerText('.work-now'),/^Stopped after/);await p.context().close();
  }),
  ()=>check('Settings fit on an iPhone',async()=>{
    const {p}=await open(()=>sse('x'),{viewport:{width:375,height:667},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});
    await p.evaluate(()=>document.getElementById('settingsBtn').click());await p.waitForSelector('#settings[open]');
    assert.equal(await p.evaluate(()=>{const d=document.getElementById('settings');return d.scrollWidth<=d.clientWidth&&[...d.querySelectorAll('select,input,textarea,button')].every(e=>e.getBoundingClientRect().right<=innerWidth);}),true);await p.context().close();
  })];
  await Promise.all([0,1,2,3].map(async()=>{while(list.length)await list.shift()();}));
  await check('No page errors',async()=>assert.deepEqual(errors.filter(e=>!/Missing initializer|missingThing/.test(e)),[]));
})().catch(e=>{console.error(e);failed++;}).finally(async()=>{
  await browser?.close();web.closeAllConnections();web.close();
  if(failed){console.log(failed+' failed');process.exitCode=1;}else console.log('All AI checks passed');
});
