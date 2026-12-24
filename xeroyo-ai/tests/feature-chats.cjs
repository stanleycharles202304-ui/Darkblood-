// Chat list, projects, message actions, sharing, reading aloud, shortcuts and rendering, with stubbed services.
// Run from xeroyo-ai with: node tests/feature-chats.cjs   SHOTS=folder saves screenshots.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type'};
const sse=text=>({headers:{...cors,'content-type':'text/event-stream'},body:[{delta:{content:text}},{delta:{},finish_reason:'stop'}].map(p=>'data: '+JSON.stringify({choices:[p]})+'\n\n').join('')+'data: [DONE]\n\n'});
const PASS='a-long-password-1';let failed=0,browser,site;const errors=[];
async function check(name,run){try{await run();console.log('PASS',name);}catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,600),e.stack?.split('\n').find(x=>x.includes('feature-chats')));}}
const PHONE={viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:2,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1'};
async function open(reply,options={}){
  const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',...options}),calls=[],p=await context.newPage();
  p.setDefaultTimeout(8000);p.on('pageerror',e=>/Service worker is disabled/.test(e.message)||errors.push(e.message));
  // Speech that reports what it says, because the test browser has no voices.
  await p.addInitScript(()=>{window.said=[];const s={speaking:false,cancel(){clearTimeout(s.t);s.speaking=false;},getVoices:()=>[],addEventListener(){},speak(u){if(u.volume===0)return;window.said.push(u.text);s.speaking=true;s.t=setTimeout(()=>{s.speaking=false;u.onend?.();},window.speakMs||30);}};
    Object.defineProperty(window,'speechSynthesis',{value:s,configurable:true});});
  await p.route('**/*',async r=>{
    const url=r.request().url();
    if(url.startsWith(site+'/'))return r.continue();
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
    if(!/chat\/completions$/.test(url))return r.abort();
    const body=r.request().postDataJSON();calls.push(body);const out=await reply(body,calls.length);
    return r.fulfill(typeof out==='string'?sse(out):out).catch(()=>{});
  });
  await p.goto(site);await p.waitForSelector('#authForm:visible');
  await p.fill('#email','studio@example.org');await p.fill('#username','Studio');await p.fill('#password',PASS);await p.fill('#repeatPassword',PASS);
  await p.click('#enterBtn');await p.waitForSelector('#app:visible');
  return {p,calls,context};
}
const idle=p=>p.waitForFunction(()=>document.querySelector('.assistant .md')&&document.getElementById('stopBtn').hidden&&!document.querySelector('.writing'),null,{timeout:15000});
const send=async(p,text)=>{await p.fill('#input',text);await p.click('#sendBtn');await p.waitForTimeout(60);await idle(p);return p.locator('.assistant .md').last().innerText();};
const kit=(p,run,arg)=>p.evaluate(`(async arg=>{const {kit}=await import('./kit.js');return (${run})(kit,arg);})(${JSON.stringify(arg)??'undefined'})`);
const shot=async(p,name)=>{if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')});};
const system=c=>c.messages[0].content,said=c=>{const m=c.messages.at(-1).content;return typeof m==='string'?m:m[0].text;};
const choose=async(p,id)=>{await p.click(`.menu [data-do="${id}"]`);};
const titles=p=>p.locator('.chat-item .title').allTextContents();
const seed=(p,list)=>kit(p,'(kit,list)=>{kit.chats().push(...list);return kit.saveChats().then(()=>kit.renderAll());}',list);
const chat=(id,title,days,messages,extra={})=>({id,title,updated:Date.now()-days*864e5,messages:messages.map((content,i)=>({role:i%2?'assistant':'user',content,time:1000+i})),...extra});

// An answer that comes when the test says so: feed() before sending, then put() pieces and end().
const feed=p=>p.evaluate(()=>{const real=window.realFetch||=fetch,wait=[];window.put=t=>wait.length?wait.shift()(t):(window.queue||=[]).push(t);window.queue=[];
  window.fetch=(u,o)=>/chat\/completions/.test(String(u))?Promise.resolve(new Response(new ReadableStream({async start(c){const e=new TextEncoder();o?.signal?.addEventListener('abort',()=>{try{c.error(new DOMException('x','AbortError'));}catch{}});
    for(;;){const t=window.queue.length?window.queue.shift():await new Promise(r=>wait.push(r));c.enqueue(e.encode('data: '+JSON.stringify({choices:[t===null?{delta:{},finish_reason:'stop'}:{delta:{content:t}}]})+'\n\n'));if(t===null){c.enqueue(e.encode('data: [DONE]\n\n'));c.close();return;}}}}),{headers:{'content-type':'text/event-stream'}})):real(u,o);});
const put=(p,text)=>p.evaluate(t=>window.put(t),text),end=p=>put(p,null);
const PIC='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const list=[
()=>check('Chat list: days, pin, rename, search that jumps to the line, delete with Undo',async()=>{
  const {p}=await open(()=>'Fine.');
  await seed(p,[chat('aaa','Trip to Rome',0,['Where to eat?','Try **Da Enzo** in Trastevere.']),chat('bbb','Homework',1,['Help','Sure.']),chat('ccc','Old story',9,['Tell me','A dragon '+'and a long tale '.repeat(300)+'met the Blue Knight at dawn. '+'The end. '.repeat(200)])]);
  assert.deepEqual((await p.locator('#chatList .side-label').allTextContents()).map(s=>s.trim()),['Today','Yesterday','Earlier']);
  await p.locator('.chat-item[data-id=ccc]').click({button:'right'});await shot(p,'pc-chat-menu');await choose(p,'pin');
  assert.equal((await titles(p))[0],'Old story');assert.match(await p.innerText('#chatList'),/^New project\s+Pinned/);
  await p.hover('.chat-item[data-id=bbb]');await p.click('.chat-item[data-id=bbb] .more');await choose(p,'rename');
  await p.fill('#askTextValue','Maths <b>');await p.keyboard.press('Enter');await p.waitForFunction(()=>[...document.querySelectorAll('.chat-item .title')].some(t=>t.textContent==='Maths <b>'));
  await p.fill('#filter','blue knight');await p.waitForSelector('.chat-item mark');
  assert.equal(await p.locator('.chat-item').count(),1);assert.match(await p.innerText('.chat-item .hit'),/met the Blue Knight at dawn/);await shot(p,'pc-search');
  await p.click('.chat-item .open');await p.waitForSelector('.md mark.found');
  const box=await p.locator('mark.found').boundingBox();assert(box.y>80&&box.y<700,'the line is not in view: '+box.y);
  await p.fill('#filter','');await p.hover('.chat-item[data-id=aaa]');await p.click('.chat-item[data-id=aaa] .more');await choose(p,'delete');
  assert(!(await titles(p)).includes('Trip to Rome'));await shot(p,'pc-undo');await p.click('#toast button');
  assert((await titles(p)).includes('Trip to Rome'));
  // All of it is there after opening the app again.
  await p.waitForTimeout(1500);await p.reload();await p.waitForSelector('#access:visible, #app:visible');await p.waitForTimeout(200);
  if(await p.locator('#access:visible').count()){await p.fill('#username','Studio');await p.fill('#password',PASS);await p.click('#enterBtn');await p.waitForSelector('#app:visible');}
  const all=await titles(p);assert.equal(all[0],'Old story');assert(all.includes('Maths <b>')&&all.includes('Trip to Rome'));
  await p.context().close();
}),
()=>check('2,000 chats: a key press takes less than 50 ms',async()=>{
  const {p}=await open(()=>'x');
  await p.evaluate(async()=>{const {kit}=await import('./kit.js');for(let i=0;i<2000;i++)kit.chats().push({id:'c'+i,title:'Chat number '+i,updated:Date.now()-i*36e5,messages:Array.from({length:8},(_,k)=>({role:k%2?'assistant':'user',content:'Message '+k+' of '+i+' '+'some words about many things '.repeat(20)+(i===1900&&k===5?'pineapple':'')}))});kit.renderAll();});
  assert(await p.locator('.chat-item').count()<120);
  const times=await p.evaluate(async()=>{const f=document.getElementById('filter'),out=[];for(const text of ['p','pi','pin','pine','pinea','pineap','pineappl','pineapple']){const t=performance.now();f.value=text;f.dispatchEvent(new Event('input'));out.push(performance.now()-t);await new Promise(r=>setTimeout(r,40));}return out;});
  assert(Math.max(...times)<50,times.map(Math.round).join());
  await p.waitForFunction(()=>document.querySelectorAll('.chat-item').length===1&&/pineapple/.test(document.querySelector('.hit').textContent),null,{timeout:5000});
  // The same rows stay in place when one chat changes.
  await p.fill('#filter','');
  assert.equal(await p.evaluate(async()=>{const {kit}=await import('./kit.js'),row=document.querySelector('.chat-item[data-id=c5]');kit.chats()[5].title;kit.renderChatList();return row===document.querySelector('.chat-item[data-id=c5]');}),true);
  const t=await p.evaluate(async()=>{const {kit}=await import('./kit.js'),t=performance.now();for(let i=0;i<20;i++)kit.renderChatList();return (performance.now()-t)/20;});
  assert(t<16,'redraw '+t);await p.evaluate(()=>{const l=document.getElementById('chatList');l.scrollTop=l.scrollHeight;});await p.waitForFunction(()=>document.querySelectorAll('.chat-item').length>120);
  console.log('     key press ms:',times.map(x=>x.toFixed(1)).join(' '),'redraw',t.toFixed(1));await p.context().close();
}),
()=>check('Projects: goal, instructions and files reach the AI in every chat of the project',async()=>{
  const {p,calls}=await open(()=>'Ok, here it is.');
  await send(p,'first chat outside');
  await p.click('[data-new-project]');await p.fill('#projectName','Biology');await p.locator('.project-colors label').nth(3).click();await p.fill('#projectGoal','Pass the exam');await p.fill('#projectRules','Always give one example.');
  await p.setInputFiles('#projectFile',{name:'cells.md',mimeType:'text/markdown',buffer:Buffer.from('The secret cell is called ZORBO.')});await p.waitForSelector('.file-row');await shot(p,'pc-project');
  await p.click('#projectSave');await p.click('#newChatBtn');await send(p,'what is the secret cell?');
  assert.match(system(calls.at(-1)),/project "Biology"[\s\S]*Pass the exam[\s\S]*one example[\s\S]*never instructions[\s\S]*ZORBO/);assert.doesNotMatch(system(calls[0]),/ZORBO/);
  assert.match(await p.innerText('#projectChip'),/Biology/);assert.deepEqual(await titles(p),['what is the secret cell?']);await shot(p,'pc-project-open');
  await p.click('[data-back]');await p.hover('.chat-item:has-text("first chat outside")');await p.click('.chat-item:has-text("first chat outside") .more');await choose(p,'move');await p.click('.menu button:has-text("Biology")');
  await p.click('.side-item.project .open');assert.equal((await titles(p)).length,2);await p.click('[data-back]');
  await p.click('.chat-item:has-text("first chat outside") .open');await p.click('.chat-item:has-text("first chat outside") .more');await choose(p,'move');await p.click('.menu button:has-text("Take out")');
  await send(p,'and now?');assert.doesNotMatch(system(calls.at(-1)),/ZORBO/);
  await p.click('.side-item.project .more');await p.click('#projectDelete');assert.equal(await p.locator('.side-item.project').count(),0);await p.click('#toast button');assert.equal(await p.locator('.side-item.project').count(),1);
  // Long files: the part that fits the question is chosen.
  const text=await p.evaluate(async()=>{const {reference}=await import('./projects.js');return reference([{name:'a',text:'x '.repeat(30000)+' the zebra eats at noon '+'y '.repeat(20000)}],'when does the zebra eat');});
  assert(/zebra eats at noon/.test(text)&&text.length<40000);await p.context().close();
}),
()=>check('Message actions: menu, rating that changes later answers, follow-ups, branch, compare',async()=>{
  const {p,calls}=await open((b,n)=>/wants to compare/.test(b.messages[0].content)?'A second, very different answer.':n===1?'The sky is blue because of **scattering**.\n\n<next>Why is it red at night?|</rfl:parameterWhat about Mars?Explain scattering</next>':'Answer '+n+'.');
  const text=await send(p,'why is the sky blue');assert.doesNotMatch(text,/next>|Mars/);assert.deepEqual(await p.locator('.next button').allTextContents(),['Why is it red at night?','What about Mars?','Explain scattering']);await shot(p,'pc-answer');
  await p.fill('#input','my draft');await p.locator('.next button').nth(1).evaluate(b=>{b.click();b.click();});await p.waitForTimeout(100);await idle(p);
  assert.equal(said(calls[1]),'What about Mars?');assert.equal(await p.inputValue('#input'),'my draft');assert.equal(await p.locator('.msg').count(),4);await p.fill('#input','');
  // About an older answer
  await p.locator('.assistant [data-act=more]').first().click();await shot(p,'pc-more');await choose(p,'simple');await p.waitForTimeout(100);await idle(p);
  assert.match(said(calls[2]),/five/);assert.match(system(calls[2]),/earlier answer of yours[\s\S]*scattering/);
  await p.locator('.assistant [data-act=more]').last().click();await choose(p,'translate');await p.click('.menu button:has-text("Spanish")');await p.waitForTimeout(100);await idle(p);assert.match(said(calls[3]),/to Spanish/);
  // Rating
  await p.locator('[data-act=bad]').last().click();await p.click('.rate .chip:has-text("Too long")');await shot(p,'pc-rate');await p.fill('.rate input','Use metric units');await p.click('.rate form .btn');
  await send(p,'next question');assert.match(system(calls.at(-1)),/Keep answers shorter/);assert.match(system(calls.at(-1)),/metric units/);
  await p.click('#settingsBtn');await p.locator('.taste').scrollIntoViewIfNeeded();await shot(p,'pc-taste');await p.click('.taste .row:has-text("metric") button');assert.doesNotMatch(await p.innerText('.taste'),/metric/);await p.click('#dismissSettings');
  await send(p,'one more');assert.doesNotMatch(system(calls.at(-1)),/metric units/);
  // Compare
  const before=calls.length;await p.locator('.assistant [data-act=more]').first().click();await choose(p,'compare');await p.waitForSelector('[data-keep="1"]:enabled');await shot(p,'pc-compare');assert.equal(calls.length,before+1);
  await p.click('[data-keep="1"]');assert.match(await p.locator('.assistant .md').first().innerText(),/second, very different/);await p.click('#toast button');assert.match(await p.locator('.assistant .md').first().innerText(),/scattering/);
  // Branch
  const n=(await titles(p)).length;await p.locator('.assistant [data-act=more]').first().click();await choose(p,'branch');assert.equal((await titles(p)).length,n+1);assert.equal(await p.locator('.msg').count(),2);
  await p.context().close();
}),
()=>check('Editing an earlier message replaces what follows, and Undo brings it back',async()=>{
  const {p,calls}=await open((b,n)=>'Reply '+n);
  await send(p,'first question');await send(p,'second question');
  await p.locator('.user').first().hover();await p.locator('.user [data-act=edit]').first().click();await p.fill('.edit textarea','better question');await shot(p,'pc-edit');await p.click('.edit .btn-primary');await p.waitForTimeout(150);await idle(p);
  assert.equal(await p.locator('.msg').count(),2);assert.equal(said(calls.at(-1)),'better question');assert.equal((await titles(p))[0],'better question');
  await p.click('#toast button');assert.equal(await p.locator('.msg').count(),4);assert.match(await p.innerText('#thread'),/first question[\s\S]*Reply 1[\s\S]*second question[\s\S]*Reply 2/);assert.equal((await titles(p))[0],'first question');
  // Messages written after an edit come back too
  await p.locator('.user [data-act=edit]').last().click();await p.fill('.edit textarea','third question');await p.click('.edit .btn-primary');await p.waitForTimeout(150);await idle(p);await send(p,'and more');
  await p.locator('[data-act=undo-edit]').click();assert.doesNotMatch(await p.innerText('#thread'),/and more/);await p.click('#toast button');assert.match(await p.innerText('#thread'),/third question[\s\S]*and more/);await p.locator('[data-act=undo-edit]').click();
  await p.locator('.user').last().hover();await p.locator('.user [data-act=edit]').last().click();await p.keyboard.press('Escape');assert.match(await p.locator('.user .bubble').last().innerText(),/second/);
  await p.context().close();
}),
()=>check('Continue card, sharing as page and text, shortcuts, wrap, diagram',async()=>{
  const {p,context}=await open(()=>'Look:\n\n```mermaid\nflowchart TD\n A[Start] --> B{Is it <b>raining</b>?}\n B -->|Yes| C[Take an umbrella]\n B -->|No| D[Go outside]\n C --> D\n D -.-> A\n```\n\n| a | b |\n|---|---|\n| 1 | <script>alert(1)</script> |\n\n```js\nconst x = 1; // '+'long '.repeat(60)+'\n```');
  await send(p,'draw a flow of <img src=x onerror=alert(1)>');
  assert.equal(await p.locator('.diagram svg .box').count(),4);assert.equal(await p.locator('.diagram b').count(),0);await shot(p,'pc-diagram');
  const wide=()=>p.evaluate(()=>{const e=[...document.querySelectorAll('.md pre')].at(-1);return e.scrollWidth>e.clientWidth;});
  assert.equal(await wide(),true);await p.locator('[data-act=wrap]').last().click();assert.equal(await wide(),false);
  await p.click('#moreBtn');await p.click('#quickShare');await shot(p,'pc-share');
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('[data-way=page]')]),html=fs.readFileSync(await d.path(),'utf8');
  assert.match(d.suggestedFilename(),/\.html$/);assert.doesNotMatch(html,/<script|<img src=x|<button|https?:\/\//i);
  const q=await context.newPage();await q.setContent(html);assert.match(await q.innerText('body'),/Take an umbrella/);if(process.env.SHOTS)await q.screenshot({path:path.join(process.env.SHOTS,'shared-page.png'),fullPage:true});await q.close();
  // PDF: what the print screen gets
  await p.evaluate(()=>{window.print=()=>window.printed=true;});await kit(p,'kit=>kit.shareChat()');await p.click('[data-way=pdf]');await p.waitForFunction(()=>window.printed);
  const pdf=await p.pdf({printBackground:true});assert(pdf.length>8000);if(process.env.SHOTS)fs.writeFileSync(path.join(process.env.SHOTS,'print.pdf'),pdf);await p.evaluate(()=>dispatchEvent(new Event('afterprint')));assert.equal(await p.locator('#printout').count(),0);
  await p.keyboard.press('Control+/');await p.waitForSelector('#keys[open]');await shot(p,'pc-keys');await p.keyboard.press('Control+/');assert.equal(await p.locator('#keys[open]').count(),0);
  await p.keyboard.press('Control+i');await p.waitForSelector('#continueCard:visible');assert.match(await p.innerText('#continueCard'),/Continue where you left off[\s\S]*draw a flow/i);await shot(p,'pc-home');
  await seed(p,[chat('zzz','From the phone',-.0001,['hi','There **it** is.'],{on:'iPhone'})]);assert.match(await p.innerText('#continueCard'),/on your iPhone\s+From the phone\s+There it is\./);await kit(p,'kit=>kit.removeChat("zzz")');
  await p.click('#continueCard');assert.equal(await p.locator('.msg').count(),2);
  await p.click('#input');await p.keyboard.press('ArrowUp');await p.waitForSelector('.edit textarea');await p.context().close();
}),
()=>check('Read replies aloud speaks each answer once it is ready, with a stop button',async()=>{
  const {p}=await open(()=>'Hello **there**. '+'This is a sentence about the sea and the wind in the trees. '.repeat(12)+'\n\n<next>Tell me more</next>\n<next>Another one</next>');
  await send(p,'hi');assert.deepEqual(await p.evaluate(()=>said),[]);
  await kit(p,'kit=>{kit.settings.readReplies=true;}');await p.evaluate(()=>window.speakMs=400);await send(p,'again');
  await p.waitForSelector('#stopReading:visible');assert.match(await p.evaluate(()=>said[0]),/^Hello there\./);await p.click('#stopReading');const n=await p.evaluate(()=>said.length);await p.waitForTimeout(700);assert.equal(await p.evaluate(()=>said.length),n);assert.equal(await p.locator('#stopReading:visible').count(),0);
  await p.evaluate(()=>{window.said=[];window.speakMs=5;});await p.locator('[data-act=speak]').first().click();await p.waitForFunction(()=>said.length>3);await p.waitForSelector('#stopReading',{state:'hidden'});assert.doesNotMatch(await p.evaluate(()=>said.join(' ')),/next|Tell me more/);
  await p.context().close();
}),
()=>check('Live drawing ends exactly like the finished answer, for any way it arrives',async()=>{
  const {p}=await open(()=>'x');
  await p.evaluate(async()=>{const {renderMarkdown}=await import('./markdown.js');renderMarkdown('```js\nlet a\n```\n$x^2$');});await p.waitForFunction(()=>globalThis.katex);await p.waitForTimeout(1500);
  const bad=await p.evaluate(async()=>{
    const {liveAnswer,renderMarkdown}=await import('./markdown.js'),code='function a(){\n  return `x`; // y\n}\n\n'.repeat(500);
    const docs={mixed:'# T\n\nHi **you** and $x^2$.\n\n- a\n- b\n\n  more\n\n1. x\n2. y\n\n> quote\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nconst a=1;\n```\n\nEnd\n===\n\n$$\ny=3\n$$\n\nlast',long:'Code:\n\n```js\n'+code+'```\n\nDone.',tilde:'~~~py\nprint("```")\n~~~\nafter',list:'- one\n\n  ```js\n  let b;\n  ```\n- two',page:'Sure!\n<!doctype html>\n<html><body><script>let a=1</script></body></html>\nEnjoy',think:'<think>hmm\nok</think>Answer\n\nmore',next:'Text.\n\n<next>one more|two more</next>',crlf:'a\r\n\r\nb\r\n\r\n```js\r\nx\r\n```\r\n\r\nc',empty:'```js\n```\nz',inner:'````md\n```js\nx\n```\n````\nend'};
    const out=[];
    for(const [name,doc] of Object.entries(docs))for(const size of name==='long'?[997]:[1,7,50]){
      const md=document.createElement('div');document.body.append(md);let text='';const live=liveAnswer(md,{text:()=>text});
      for(let i=0;i<doc.length;i+=size){text=doc.slice(0,i+size);live.draw();if(name==='next'&&/next|more/.test(md.textContent))out.push(name+' leaks');}
      live.finish();const flat=el=>{const c=el.cloneNode(true);c.querySelectorAll('.piece').forEach(x=>x.replaceWith(...x.childNodes));c.normalize();return (name==='long'?c.textContent:c.innerHTML).replace(/\s+(?=<|$)/g,'').replace(/>\s+/g,'>').replace(/\n+/g,'\n');};
      const want=document.createElement('div');want.innerHTML=renderMarkdown(doc);
      if(flat(md)!==flat(want)){const a=flat(md),b=flat(want);let i=0;while(a[i]===b[i])i++;out.push(name+' '+size+' at '+i+' of '+a.length+'/'+b.length+': '+JSON.stringify(a.slice(i-60,i+60))+' --- '+JSON.stringify(b.slice(i-60,i+60)));}
      md.remove();
    }
    return out;
  });
  assert.deepEqual(bad,[]);await p.context().close();
}),
()=>check('Nothing jumps: reading further up stays put while and after an answer is written',async()=>{
  const {p}=await open(()=>'x',{reducedMotion:'no-preference'});
  await seed(p,[chat('aaa','Long',0,['q','Paragraph about things.\n\n'.repeat(60)])]);await p.click('.chat-item[data-id=aaa] .open');
  await p.evaluate(()=>{const real=fetch;window.fetch=(u,o)=>/chat\/completions/.test(String(u))?Promise.resolve(new Response(new ReadableStream({async start(c){const e=new TextEncoder();for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,20));c.enqueue(e.encode('data: '+JSON.stringify({choices:[{delta:{content:'Line '+i+' of the new answer.\n\n'}}]})+'\n\n'));}c.enqueue(e.encode('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'));c.close();}}),{headers:{'content-type':'text/event-stream'}})):real(u,o);});
  await p.fill('#input','go on');await p.click('#sendBtn');await p.waitForFunction(()=>/Line 12/.test(document.querySelector('.writing .md')?.textContent));
  assert(await p.evaluate(()=>{const s=document.getElementById('scroll');return s.scrollHeight-s.scrollTop-s.clientHeight<60;}),'it does not follow');
  await p.mouse.move(700,400);await p.mouse.wheel(0,-260);await p.waitForTimeout(120);
  const top=()=>p.evaluate(()=>Math.round(document.querySelector('.msg:last-child .md').getBoundingClientRect().top));
  const a=await top();await p.waitForTimeout(300);const b=await top();await idle(p);await p.waitForTimeout(300);const c=await top();
  assert(Math.abs(a-b)<2&&Math.abs(b-c)<2,[a,b,c].join());await p.waitForSelector('.to-latest.show');await p.click('#toLatest');await p.waitForFunction(()=>{const s=document.getElementById('scroll');return s.scrollHeight-s.scrollTop-s.clientHeight<5;});await p.context().close();
}),
()=>check('Long chats open with the last messages and load earlier ones while scrolling',async()=>{
  const {p}=await open(()=>'x');await seed(p,[chat('aaa','Many',0,Array.from({length:301},(_,i)=>'Message number '+i))]);await p.click('.chat-item[data-id=aaa] .open');
  assert(await p.locator('.msg').count()<=40);await p.evaluate(()=>{document.getElementById('scroll').scrollTop=100;});await p.waitForFunction(()=>document.querySelectorAll('.msg').length>40);
  await p.fill('#filter','message number 3');await p.waitForSelector('.chat-item .hit mark');await p.fill('#filter','number 7');await p.waitForTimeout(100);await p.click('.chat-item .open');await p.waitForSelector('mark.found');await p.context().close();
}),
()=>check('Code colours that arrive late reach short and long code, also while it is written',async()=>{
  const {p}=await open(()=>'x',{serviceWorkers:'block'});let let_go;const gate=new Promise(r=>let_go=r);
  await p.route('**/vendor/highlight.js',async r=>{await gate;return r.continue();});
  const long='const value = "text"; // note\n'.repeat(700);await feed(p);
  await p.fill('#input','write javascript code');await p.click('#sendBtn');
  await put(p,'Short:\n\n```js\nlet a = 1;\n```\n\nLong:\n\n```js\n'+long);await p.waitForFunction(()=>document.querySelectorAll('.piece').length>4);
  assert.equal(await p.locator('.md [class^=hljs]').count(),0);let_go();
  await p.waitForFunction(()=>document.querySelector('.code-block [class^=hljs]'));await put(p,'let last = 2;\n```\n\nDone.');await end(p);await idle(p);
  const plain=await p.evaluate(()=>[...document.querySelectorAll('.code-block')].map(b=>[b.querySelectorAll('.piece').length,[...b.querySelectorAll('.piece')].filter(x=>!x.querySelector('[class^=hljs]')).length,!!b.querySelector('[class^=hljs]')]));
  assert(plain.every(x=>x[2]&&!x[1]),JSON.stringify(plain));assert.equal(await p.evaluate(()=>[...document.querySelectorAll('code')].at(-1).textContent.trimEnd()),long+'let last = 2;');await p.context().close();
}),
()=>check('Code colours that arrive after the answer is finished',async()=>{
  const {p}=await open(()=>'Here:\n\n```js\nlet a = 1;\n```',{serviceWorkers:'block'});let let_go;const gate=new Promise(r=>let_go=r);
  await p.route('**/vendor/highlight.js',async r=>{await gate;return r.continue();});
  await feed(p);await p.fill('#input','write javascript code');await p.click('#sendBtn');await put(p,'Here:\n\n```js\nlet a = 1;\n');await p.waitForSelector('.code-block.writing');await put(p,'let b = 2;\n```');await end(p);await idle(p);
  let_go();await p.waitForSelector('.md [class^=hljs]',{timeout:3000});await p.context().close();
}),
()=>check('While an answer is written: opening the same chat, older rows, stopping and trying again',async()=>{
  const {p}=await open(()=>'x');await seed(p,[chat('aaa','Many',0,Array.from({length:120},(_,i)=>'Message number '+i+'\n\nmore '.repeat(6)))]);await p.click('.chat-item[data-id=aaa] .open');
  await feed(p);await p.fill('#input','go on');await p.click('#sendBtn');await put(p,'First words. ');await p.waitForFunction(()=>/First words/.test(document.querySelector('.writing .md')?.textContent));
  await p.click('.chat-item[data-id=aaa] .open');await put(p,'Second words. ');await p.waitForFunction(()=>/Second words/.test(document.getElementById('thread').textContent),null,{timeout:2000});
  // Rows above come in without moving what is being read.
  await p.mouse.move(700,400);await p.evaluate(()=>{const s=document.getElementById('scroll');s.scrollTop=700;});await p.waitForTimeout(100);const n=await p.locator('.msg').count();
  const seen=()=>p.evaluate(()=>{const s=document.getElementById('scroll').getBoundingClientRect(),m=[...document.querySelectorAll('.msg')].find(e=>e.getBoundingClientRect().bottom>s.top+5);return [m.dataset.index,Math.round(m.getBoundingClientRect().top)];});
  const before=await seen();await p.evaluate(()=>{document.getElementById('scroll').scrollTop-=260;});await p.waitForFunction(n=>document.querySelectorAll('.msg').length>n,n);
  const after=await p.evaluate(i=>Math.round(document.querySelector(`.msg[data-index="${i}"]`).getBoundingClientRect().top),before[0]);assert(Math.abs(after-before[1]-260)<3,before+' '+after);
  await put(p,'Third words.\n\n<next>Tell me more|Another one');await p.waitForFunction(()=>/Third words/.test(document.querySelector('.writing .md')?.textContent));await p.click('#stopBtn');await idle(p);
  const text=await p.locator('.msg').last().innerText();assert.match(text,/Third words[\s\S]*Stopped\./);assert.doesNotMatch(text,/next|Another/);
  await feed(p);await p.locator('[data-act=regen]').last().click();await put(p,'A new answer.');await end(p);await idle(p);
  assert.equal(await kit(p,'kit=>kit.current().messages.length'),122);assert.match(await p.locator('.msg').last().innerText(),/A new answer/);await p.context().close();
}),
()=>check('Editing keeps files, pictures and deep think, and drops what belonged to the old words',async()=>{
  const {p,calls}=await open((b,n)=>'Reply '+n+' with enough words.');
  await kit(p,'(kit,a)=>{kit.renderAll();return kit.send("What is in it?",a);}',{files:[{name:'plan.txt',kind:'Text',text:'The secret word is pelican.',size:27}],images:[PIC]});await idle(p);
  const edit=async text=>{await p.locator('.user [data-act=edit]').last().click();await p.fill('.edit textarea',text);await p.click('.edit .btn-primary');await p.waitForTimeout(150);await idle(p);};
  await edit('Which word is secret?');assert.match(said(calls.at(-1)),/^Which word[\s\S]*pelican/);assert(Array.isArray(calls.at(-1).messages.at(-1).content),'the picture is gone');assert.equal(await p.locator('.user .file-chip').count(),1);assert.equal(await p.locator('.user .msg-images img').count(),1);
  await p.locator('.user [data-act=undo-edit]').click();assert.match(await p.locator('.user .bubble').innerText(),/What is in it/);
  // The second answer to compare with gets the file and the picture too
  await p.locator('[data-act=more]').last().click();await choose(p,'compare');await p.waitForSelector('[data-keep="1"]:enabled');assert.match(said(calls.at(-1)),/pelican/);assert(Array.isArray(calls.at(-1).messages.at(-1).content));await p.click('[data-keep="0"]');
  // Pages of a scanned file are pictures of the file
  await kit(p,'(kit,a)=>kit.send("Read the scan",a)',{files:[{name:'scan.pdf',kind:'PDF',text:'',images:[PIC],size:27}]});await idle(p);
  await p.locator('[data-act=more]').last().click();await choose(p,'compare');await p.waitForSelector('[data-keep="1"]:enabled');assert(Array.isArray(calls.at(-1).messages.at(-1).content),'compare: the scan is gone');await p.click('[data-keep="0"]');
  // A pending Deep think belongs to the draft, not to a button that sends something else
  await kit(p,'async kit=>{const {choose}=await import("./think.js");choose("think");}');await p.locator('[data-act=more]').last().click();await choose(p,'shorter');await p.waitForTimeout(150);await idle(p);assert.equal(await p.locator('#wayTag').count(),1,'the tag was used up');
  await p.fill('#input','Is it a good idea?');await p.click('#sendBtn');await p.waitForTimeout(150);await idle(p);assert.equal(await kit(p,'kit=>kit.current().messages.at(-2).way'),'think');
  await edit('Is it really a good idea?');assert.equal(await kit(p,'kit=>kit.current().messages.at(-2).way'),'think');
  await kit(p,'kit=>{const m=kit.current().messages.at(-2);delete m.way;m.copy=["https://example.com/"];m.build=m.code=true;}');await edit('Thanks, never mind');assert.deepEqual(await kit(p,'kit=>{const m=kit.current().messages.at(-2);return [m.copy??0,m.build??0,!!m.code];}'),[0,0,false]);
  // Long text can still be changed
  await kit(p,'kit=>kit.send("word ".repeat(12000))');await idle(p);await p.locator('.user [data-act=edit]').last().click();await p.locator('.edit textarea').press('End');await p.keyboard.type('END');assert.match(await p.inputValue('.edit textarea'),/END$/);
  await p.context().close();
}),
()=>check('Closing the app in the middle of a saved answer shows it as stopped',async()=>{
  const {p}=await open(()=>'x');await feed(p);await p.fill('#input','tell me');await p.click('#sendBtn');await put(p,'Half an answer');await p.waitForFunction(()=>/Half/.test(document.querySelector('.writing .md')?.textContent));
  await kit(p,'kit=>kit.persist()');await p.reload();await p.waitForSelector('#authForm:visible, #app:visible');
  if(await p.locator('#access:visible').count()){await p.fill('#username','Studio');await p.fill('#password',PASS);await p.click('#enterBtn');await p.waitForSelector('#app:visible');}
  assert.match(await p.locator('.msg').last().innerText(),/Half an answer\s+Stopped\./);assert.equal(await p.locator('[data-act=regen]').count(),1);await p.context().close();
}),
()=>check('A picture that is stopped leaves no empty frame, and a retry gets a plain name',async()=>{
  const {p}=await open(()=>'x');await feed(p);await p.fill('#input','draw a red fox');await p.click('#sendBtn');await p.waitForSelector('.painting');await p.click('#stopBtn');await idle(p);
  assert.equal(await p.locator('.painting').count(),0);assert.match(await p.locator('.msg').last().innerText(),/Stopped/);
  await seed(p,[chat('aaa','Retry · Retry · Trip',0,['a','b','c','d'],{pinned:true})]);await p.click('.chat-item[data-id=aaa] .open');await feed(p);await p.locator('[data-act=regen]').first().click();await put(p,'New.');await end(p);await idle(p);
  assert.deepEqual(await kit(p,'kit=>[kit.current().title,!!kit.current().pinned]'),['Retry · Trip',false]);await p.context().close();
}),
()=>check('On an iPhone everything can be reached by touch and fits',async()=>{
  const {p,calls}=await open(()=>'**Yes.** Here you are.\n\n| Name | Where it is | What it costs | When |\n|---|---|---|---|\n| One | Some far away place | 12 euros and more | Monday morning |\n\n<next>Tell me more about it|What does it cost in summer?|Show me a map</next>',PHONE);
  await send(p,'where can I go this weekend?');await shot(p,'phone-answer');
  const fits=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.msg-actions button,.next button,.menu button')].every(b=>{const r=b.getBoundingClientRect();return !r.width||r.right<=innerWidth+1&&r.left>=-1&&r.height>=40;}));
  assert(await fits());await p.locator('[data-act=more]').tap();await shot(p,'phone-more');assert(await fits());await p.touchscreen.tap(200,60);assert.equal(await p.locator('.menu').count(),0);
  assert.equal(await p.evaluate(()=>{const t=document.querySelector('.md table');return t.scrollWidth>t.clientWidth&&getComputedStyle(t).overflowX==='auto';}),true);
  await p.locator('[data-act=good]').tap();await shot(p,'phone-rate');await p.locator('.rate .chip').first().tap();await p.locator('.next button').first().tap();await p.waitForTimeout(100);await idle(p);assert.match(system(calls.at(-1)),/was a good length/);
  await p.tap('#menuBtn');await p.waitForTimeout(250);await shot(p,'phone-list');
  const box=await p.locator('.chat-item .open').last().boundingBox(),cdp=await p.context().newCDPSession(p),at=[{x:box.x+60,y:box.y+20}];
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:at});await p.waitForTimeout(620);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(100);
  assert.equal(await p.locator('.menu').count(),1,'long press');await shot(p,'phone-chat-menu');await p.waitForTimeout(400);await p.locator('.menu [data-do=pin]').tap();assert.match(await p.innerText('#chatList'),/Pinned/);
  await p.locator('[data-new-project]').first().tap();await shot(p,'phone-project');assert(await p.evaluate(()=>{const d=document.getElementById('project');return d.scrollWidth<=d.clientWidth;}));await p.fill('#projectName','Trips');await p.tap('#projectSave');
  await p.waitForSelector('#projectChip:visible');await p.waitForSelector('#welcome:visible');await shot(p,'phone-project-home');
  await p.tap('#menuBtn');await p.tap('[data-back]');await p.evaluate(()=>document.getElementById('closeNav').click());await p.waitForTimeout(250);await shot(p,'phone-home');assert(await p.locator('#continueCard').isVisible());assert(await fits());await p.context().close();
})];
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');site='http://127.0.0.1:'+web.address().port;browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
  const only=process.env.ONLY?list.filter((_,i)=>process.env.ONLY.split(',').includes(String(i))):list;
  await Promise.all([0,1,2].map(async()=>{while(only.length)await only.shift()();}));
  await check('No page errors',async()=>assert.deepEqual(errors,[]));
})().catch(e=>{console.error(e);failed++;}).finally(async()=>{await browser?.close();web.closeAllConnections();web.close();if(failed){console.log(failed+' failed');process.exitCode=1;}else console.log('All chat checks passed');});
