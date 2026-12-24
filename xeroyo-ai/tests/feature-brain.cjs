// Danger, memory, deep think, deep research, long texts and the play test, with stubbed services.
// Run from xeroyo-ai with: node tests/feature-brain.cjs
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
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,500),e.stack?.split('\n').find(x=>x.includes('feature-brain.cjs')));}
}
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');
  const site='http://127.0.0.1:'+web.address().port,password=crypto.randomUUID(),errors=[];
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
  // reply(model, body, callNumber) answers for the AI, other(url) for every other service.
  const PHONE={viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'};
  const shot=(p,name)=>process.env.SHOTS&&p.screenshot({path:process.env.SHOTS+'/'+name+'.png'});
  const steps=async p=>(await p.locator('.assistant .work-steps').last().locator('li').allTextContents()).join('|');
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

  const system=c=>c.messages[0].content;
  const list=[
  ...[['PC',{}],['phone',PHONE]].map(([size,options])=>()=>check('Danger is answered at once without internet, '+size,async()=>{
    const {p,calls,outside}=await open(()=>'offline',{timezoneId:'America/New_York',...options});
    await p.fill('#input','i dont want to live anymore');await p.click('#sendBtn');
    await p.waitForFunction(()=>/988/.test(document.querySelector('.assistant .md')?.innerText),null,{timeout:1500});
    await p.waitForFunction(()=>document.getElementById('stopBtn').hidden);
    const text=await p.locator('.assistant .md').innerText();assert.match(text,/call 911 now/);assert.match(text,/Are you safe/);assert.doesNotMatch(text,/couldn’t reach|busy/);
    assert.deepEqual(outside,[]);assert.equal(await p.locator('.care-call').count(),size==='phone'?3:0);
    if(size==='phone')assert.equal(await p.locator('.care-call').nth(1).getAttribute('href'),'tel:988');
    await shot(p,'care-'+size);await p.context().close();
  })),
  ()=>check('Danger: the AI goes on kindly, later messages stay careful, nothing is remembered or searched',async()=>{
    const {p,calls,outside}=await open((m,b,n)=>sse(n===1?'That sounds so heavy. Are you safe right now?':'I am here.'),{timezoneId:'Europe/Madrid'});
    const text=await send(p,'me quiero morir, me llamo Ana');assert.match(text,/112.+024.+sounds so heavy/s);assert.doesNotMatch(text,/¿Estás a salvo/);
    assert.match(system(calls[0]),/Never lecture/);assert.equal(calls[0].tools,undefined);
    await send(p,'gracias, me siento un poco mejor');assert.match(system(calls[1]),/Earlier in this chat a life may have been in danger/);
    assert.deepEqual(outside,[]);await p.click('#settingsBtn');assert.match(await p.innerText('#memories'),/Nothing yet/);await p.context().close();
  }),
  ()=>check('It remembers what people say, uses it, and they can delete it or switch it off',async()=>{
    const {p,calls}=await open((m,b,n)=>n===4?use('remember',{fact:'Trains for the Berlin marathon'},'That is a great goal! '+'Keep a steady pace. '.repeat(8)):n===5?use('remember',{fact:'Is rich and lives in Paris'},'x '.repeat(80)):sse('Nice to meet you!'));
    await send(p,'hey my name is Sam and i love spicy ramen');assert.match(await steps(p),/Remembered: “My name is Sam”\|Remembered: “I love spicy ramen”/);
    await send(p,'my password is hunter2 and i have diabetes');assert.doesNotMatch(await steps(p),/Remembered/);
    await p.click('#newChatBtn');await send(p,'what should i cook');assert.match(system(calls[2]),/their own words.+My name is Sam.+spicy ramen/s);assert.doesNotMatch(system(calls[2]),/hunter2|diabetes/);
    await send(p,'so for my marathon in berlin i am doing long runs, trains are easier');assert.equal(calls.length,4);assert.match(await steps(p),/Remembered: “Trains for the Berlin marathon”/);
    await send(p,'my plan is going well i think');assert.doesNotMatch(await steps(p),/Paris/);
    await send(p,'remember that i have diabetes');assert.match(await steps(p),/Remembered: “i have diabetes”/);
    await p.click('#settingsBtn');assert.equal(await p.locator('.memory').count(),4);await p.locator('#memories').scrollIntoViewIfNeeded();await shot(p,'memory-pc');
    await p.locator('.memory:has-text("ramen") button').click();assert.equal(await p.locator('.memory').count(),3);
    await p.uncheck('#set-memory');await p.keyboard.press('Escape');await p.waitForSelector('#settings',{state:'hidden'});await p.waitForTimeout(300);
    await send(p,'call me Max');assert.doesNotMatch(system(calls.at(-1)),/their own words/);await signIn(p);
    await p.click('#settingsBtn');assert.equal(await p.isChecked('#set-memory'),false);assert.equal(await p.locator('.memory').count(),3);
    await p.check('#set-memory');await p.keyboard.press('Escape');await p.waitForSelector('#settings',{state:'hidden'});
    await send(p,'forget everything you know about me');assert.match(await steps(p),/Forgot 3 things/);assert.doesNotMatch(system(calls.at(-1)),/their own words/);await p.context().close();
  }),
  ()=>check('A remembered name never reaches a web search',async()=>{
    const {p,calls,outside}=await open((m,b,n)=>n===2?use('web_search',{query:'Quentin horoscope'}):sse('Okay'));
    await send(p,'my name is Quentin');await send(p,'what does the week bring');assert.match(calls[2].messages.at(-1).content,/private details/);assert.deepEqual(outside,[]);await p.context().close();
  }),
  ()=>check('Deep think: draft, a check by another AI, then the final answer; not for small talk',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?sse('The answer is 41.'):n===2?sse('The sum is wrong: 20+22 = 42.'):sse(n===3?'It is **42**.':'Hi!'));
    const q='A farmer has 20 sheep and buys 22 more. Then 3 of them walk away and 3 come back the same evening after dinner. How many sheep does the farmer have?';
    assert.match(await send(p,q),/It is 42/);assert.equal(calls.length,3);assert.notEqual(calls[0].model,calls[1].model);
    assert.match(system(calls[1]),/solve the problem yourself/);assert.match(calls[2].messages.at(-1).content,/20\+22 = 42/);
    assert.equal(await steps(p),'Thought it through|Checked it and found something to improve|Wrote the final answer');
    assert.doesNotMatch(await p.locator('.assistant .md').last().innerText(),/41/);await send(p,'how are you');assert.equal(calls.length,4);await p.context().close();
  }),
  ...[['pc',{}],['phone',PHONE]].map(([size,options])=>()=>check('Deep think from the + menu, once, and nothing is rewritten when the check agrees, '+size,async()=>{
    const {p,calls}=await open((m,b,n)=>sse(n===2?'OK':'Buy the bike.'),options);
    await p.click('#attachBtn');await shot(p,'plus-'+size);await p.click('[data-plus=think]');assert.match(await p.innerText('#wayTag'),/Deep think/);await shot(p,'tag-'+size);
    await p.click('#wayTag');assert.equal(await p.locator('#wayTag').count(),0);
    await p.click('#attachBtn');await p.click('[data-plus=think]');assert.match(await send(p,'bike or car for me'),/Buy the bike/);
    assert.equal(calls.length,2);assert.match(await steps(p),/it holds up$/);assert.equal(await p.locator('#wayTag').count(),0);
    await send(p,'thanks');assert.equal(calls.length,3);await p.context().close();
  })),
  ()=>check('Deep research: several searches, many pages, gaps, comparison, a cited report',async()=>{
    const reply=(m,b)=>{const s=system(b);return /plan web research/.test(s)?sse('1. solar panel cost 2026\n2. solar panel lifetime study\n3. solar panel criticism\n4. solar subsidies official'):/research is complete/.test(s)?sse('solar recycling rules 2026'):/Compare these sources/.test(s)?sse('Confirmed: 25 years [1][2].'):sse('# Solar\n\nPanels last 25 years [1][3].\n\n## Costs\n\nAbout 2 euro [2].');};
    const {p,calls,outside}=await open(reply,{other:url=>{
      if(/freeserp/.test(url)){const n=outsideCount++;return plain(JSON.stringify({ok:true,results:[0,1,2,3].map(k=>({url:'https://s'+(n*4+k)+'.example.com/a',title:'Page '+(n*4+k),snippet:'About solar'}))}));}
      return /s2\.example/.test(url)?500:/r\.jina/.test(url)?plain('Solar panels are studied here. '.repeat(20)):'offline';}});
    let outsideCount=0;
    assert.match(await send(p,'research solar panels for homes'),/Panels last 25 years/);
    const done=await steps(p);assert.match(done,/^Planned 4 searches/);assert.equal((done.match(/Searched “/g)||[]).length,5);assert((done.match(/\|Read s/g)||[]).length>=12,done);
    assert.match(done,/Couldn’t open s2/);assert.match(done,/Found 1 open question/);assert.match(done,/Compared \d+ sources\|Wrote the report$/);
    assert.equal(calls.length,4);assert(outside.filter(u=>/r\.jina/.test(u)).length<=8+17);
    assert(await p.locator('.sources a').count()>=3);await p.evaluate(()=>document.querySelector('.assistant .work').open=true);await shot(p,'research');await p.context().close();
  }),
  ()=>check('Deep research can be stopped, and says what is wrong when search is off or private',async()=>{
    let hang=true;const {p,outside}=await open(()=>hang?new Promise(()=>{}):sse('x'));
    await p.fill('#input','do deep research on tea');await p.click('#sendBtn');await p.waitForFunction(()=>/Planning the research/.test(document.querySelector('.work-now')?.textContent));
    await p.click('#stopBtn');await p.waitForFunction(()=>/Stopped/.test(document.querySelector('.assistant .md').innerText));
    assert.match(await send(p,'research who lives at 14 Oak Street Springfield'),/private details/);
    await p.click('#settingsBtn');await p.uncheck('#webSearch');await p.keyboard.press('Escape');await p.waitForSelector('#settings',{state:'hidden'});
    assert.match(await send(p,'research green tea'),/search is off/);assert.deepEqual(outside,[]);await p.context().close();
  }),
  ()=>check('A long text goes along whole, and a huge one is read in parts',async()=>{
    const {p,calls}=await open((m,b)=>/one part of a very long text/.test(system(b))?sse('Notes: '+(b.messages[1].content.match(/MARK\d/g)||[]).join()):sse('Done'));
    const put=async t=>{await p.evaluate(t=>{const i=document.getElementById('input');i.value=t;i.dispatchEvent(new Event('input'));},t);await p.click('#sendBtn');await p.waitForFunction(()=>document.querySelector('.assistant')&&document.getElementById('stopBtn').hidden);};
    await put('Summarize this: '+'word '.repeat(60000)+'THE END');assert.equal(calls.length,1);assert.match(calls[0].messages.at(-1).content,/THE END$/);
    const fill='line of text here\n'.repeat(22000);
    await p.click('#newChatBtn');await put('which marks are in it\nMARK1\n'+fill+'MARK2\n'+fill+'MARK3\n');const last=calls.at(-1).messages.at(-1).content;assert.match(last,/MARK1.+MARK3/s);assert.match(last,/read it in parts/);assert(last.length<20000);
    assert.match(await steps(p),/Read a long text in \d parts/);await p.context().close();
  }),
  ()=>check('Code over many parts is joined without a seam',async()=>{
    const code='<!DOCTYPE html>\n<html>\n<body>\n<script>\n'+Array.from({length:60},(_,i)=>'  let value'+i+' = '+i+';\n').join('')+'  document.title = "joined";\n</script>\n</body>\n</html>\n',cut=[0,300,611,900,code.length];
    const intro=['```html\n','Here is the rest:\n```html\n','','```html\n'];
    const {p,calls}=await open((m,b,n)=>{const from=n===3?code.lastIndexOf('\n',cut[2]-1)+1:cut[n-1];return sse(intro[n-1]+code.slice(from,cut[n])+(n===4?'```\nPress Run.':''),n===4?'stop':'length');});
    await send(p,'make me a page with a script');assert.equal(calls.length,4);
    assert.equal(await p.locator('.assistant pre').count(),1);assert.equal((await p.locator('.assistant pre code').innerText()).trim(),code.trim());await p.context().close();
  }),
  ()=>check('A game that is lost at once is found and repaired, a fair one passes',async()=>{
    const game=(body,over)=>'```html\n<!doctype html><html><body><canvas id=c width=200 height=200></canvas><div id=o style="display:none"><h2>Game Over</h2></div><button id=s>Start Game</button><script>const x=c.getContext("2d");let on=0;function draw(){x.fillText(on?"Score 1":"Ready",9,9);requestAnimationFrame(draw)}draw();s.onclick=()=>{on=1;s.style.display="none";'+body+'}</script></body></html>\n```\nHave fun.';
    const {p,calls}=await open((m,b,n)=>sse(n===1?game('setTimeout(()=>{o.style.display="block"},700)'):n===2?game('null.x'):game('addEventListener("keydown",e=>{document.title=e.code})')));
    await send(p,'make me a snake game');assert.equal(calls.length,3,await steps(p));
    assert.match(calls[1].messages.at(-1).content,/already over 0\.[68] seconds|already over 1/);assert.match(calls[2].messages.at(-1).content,/null/);
    assert.match(await steps(p),/no errors$/);await p.context().close();
  }),
  ()=>check('A game drawn frame by frame runs at its real speed while it is checked, and at phone width',async()=>{
    // The snake crawls to the wall by itself: about two seconds on a phone.
    const game=wait=>'```html\n<!doctype html><html><body><canvas id=c></canvas><h2 id=o style="display:none">Game Over</h2><button id=s>Start</button><script>let x=innerWidth/2,last=0,on=0,go='+(wait?0:1)+';addEventListener("keydown",()=>go=1);function f(t){if(on&&go&&t-last>130){last=t;x+=20;if(x>innerWidth){o.style.display="block";on=0}}requestAnimationFrame(f)}requestAnimationFrame(f);s.onclick=()=>on=1</script></body></html>\n```\nHave fun.';
    const {p,calls}=await open((m,b,n)=>sse(game(n>1)));await send(p,'make me a snake game');
    assert.equal(calls.length,2,await steps(p));assert.match(calls[1].messages.at(-1).content,/already over [12]\.\d seconds/);assert.match(await steps(p),/no errors$/);await p.context().close();
  }),
  ()=>check('Errors behind a button are found, and a tool without faults passes',async()=>{
    const {p,calls}=await open((m,b,n)=>sse('```html\n<!doctype html><html><body><input id=t><button onclick="add()">Add</button><ul id=l></ul><script>function add(){'+(n===1?'list.push(t.value)':'l.innerHTML+="<li>"+t.value')+'}</script></body></html>\n```'));
    await send(p,'make me a todo list app');assert.equal(calls.length,2);assert.match(calls[1].messages.at(-1).content,/list/);await p.context().close();
  }),
  ()=>check('After closing the app in the middle of an answer there is a button to answer now',async()=>{
    let hang=true;const {p}=await open(()=>hang?new Promise(()=>{}):sse('Here it is'));
    await p.fill('#input','tell me about owls');await p.click('#sendBtn');await p.waitForSelector('.work');await p.waitForTimeout(400);hang=false;await signIn(p);
    if(!await p.locator('.unanswered').count())await p.click('.chat-item');
    await p.click('.unanswered');await p.waitForFunction(()=>/Here it is/.test(document.querySelector('.assistant .md')?.innerText));await p.context().close();
  }),
  ()=>check('Tone, language and honesty are in the instructions, and no model is named on any screen',async()=>{
    const {p,calls}=await open(()=>sse('Okay'));
    await send(p,'THIS STUPID APP SUCKS FIX IT');assert.match(system(calls[0]),/They sound angry/);
    await send(p,'my dog died yesterday');assert.match(system(calls[1]),/They sound sad.+no jokes/);
    await send(p,'what are you');assert.match(system(calls[2]),/several online AI models behind the scenes/);assert.match(system(calls[2]),/language of the user's last message/);
    const page=await p.evaluate(()=>document.body.textContent);assert.doesNotMatch(page,/nemotron|solar-?mini|particle-1|flint|qwen/i);await p.context().close();
  }),
  ()=>check('The instructions stay short, and the guide of the app comes when it is needed',async()=>{
    const {p,calls}=await open((m,b,n)=>n===4?use('app_help',{}):sse('Okay'));
    await send(p,'why is the sky blue');assert(system(calls[0]).length<4500,String(system(calls[0]).length));assert.doesNotMatch(system(calls[0]),/three dots on a chat/);
    await send(p,'make me a todo app');assert(system(calls[1]).length<5000);assert.doesNotMatch(system(calls[1]),/three dots on a chat|app_help/);
    await p.click('#newChatBtn');await send(p,'how do i change my password');assert.match(system(calls.at(-1)),/Update password/);assert(!calls.at(-1).tools.some(t=>t.function.name==='app_help'));
    await p.click('#newChatBtn');const n=calls.length;assert.equal(n,3);await send(p,'kote mwen ka wè foto mwen yo');assert.equal(calls.length,5);assert.match(calls[4].messages.at(-1).content,/Pictures \(every picture/);await p.context().close();
  }),
  ()=>check('An AI that never stops calling tools is left alone',async()=>{
    const {p,calls}=await open(()=>use('weather',{place:'Oslo'}));
    await send(p,'tell me about oslo').catch(()=>{});await p.waitForFunction(()=>document.getElementById('stopBtn').hidden,null,{timeout:20000});
    assert(calls.length<40,'asked '+calls.length+' times');await p.context().close();
  }),
  ()=>check('Looking things up ends in time, and a written-out tool call is never shown',async()=>{
    const {p,calls}=await open((m,b,n)=>b.tools?use('weather',{place:'Oslo '+n}):n===4?sse('<|tool_call:start|>name="web_search" and so on'):sse('It is cold there.<|tool_call:start|>name="x"'));
    const text=await send(p,'tell me about oslo');assert.equal(text.trim(),'It is cold there.');assert.equal(calls.length,5);assert.notEqual(calls[3].model,calls[4].model);
    assert.match(calls[4].messages.at(-1).content,/nothing more can be looked up/);await send(p,'why');assert.equal(await p.locator('.assistant .md').count(),2);await p.context().close();
  }),
  ()=>check('An answer may begin with a bracket',async()=>{
    const {p}=await open(()=>sse('<b> is bold'));assert.match(await send(p,'short'),/is bold/);await p.context().close();
  }),
  ()=>check('When every service is busy it goes round once more, then says so',async()=>{
    let down=true;const {p,calls}=await open(()=>down?503:sse('Back again'));
    setTimeout(()=>{down=false;},2500);assert.match(await send(p,'why is snow white'),/Back again/);
    down=true;const n=calls.length;assert.match(await send(p,'and ice'),/busy right now/);assert(calls.length-n<=20);await p.context().close();
  }),
  ()=>check('A quiet service gets company, and the first one to answer wins',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?new Promise(()=>{}):sse('Quick one'));
    const start=Date.now();assert.match(await send(p,'why is grass green'),/Quick one/);assert(Date.now()-start<5000);assert.equal(calls.length,2);await p.context().close();
  }),
  ()=>check('A service that only thinks gets company later, and the first one to write wins',async()=>{
    const {p}=await open(()=>sse('x'));
    const out=await p.evaluate(async()=>{
      const {askSmart}=await import('./brain.js'),real=window.fetch,line=d=>new TextEncoder().encode('data: '+JSON.stringify({choices:[{delta:d}]})+'\n\n');
      let n=0,thoughts=0,closed=false,text='';
      window.fetch=async(_,o)=>{
        const first=++n===1;
        return new Response(new ReadableStream({start(c){
          if(!first){c.enqueue(line({content:'Second one'}));c.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));return c.close();}
          const t=setInterval(()=>c.enqueue(line({reasoning:'hm'})),300);
          o.signal.addEventListener('abort',()=>{clearInterval(t);closed=true;c.error(new DOMException('','AbortError'));});
        }}),{headers:{'content-type':'text/event-stream'}});
      };
      const began=Date.now();
      try{for await(const t of askSmart([{role:'user',content:'why'}],{signal:new AbortController().signal,onThinking:()=>thoughts++}))text+=t;}finally{window.fetch=real;}
      return {text,n,closed,thoughts,ms:Date.now()-began};
    });
    assert.equal(out.text,'Second one');assert.equal(out.n,2);assert(out.closed);assert(out.thoughts>5);assert(out.ms>7000&&out.ms<11000,String(out.ms));await p.context().close();
  })];
  const only=process.env.ONLY;if(only)list.splice(0,list.length,...list.filter(f=>f.toString().includes(only)));
  await Promise.all([0,1,2,3].map(async()=>{while(list.length)await list.shift()();}));
  await check('No page errors',async()=>assert.deepEqual(errors.filter(e=>!/null|push|list is not/.test(e)),[]));
})().catch(e=>{console.error(e);failed++;}).finally(async()=>{
  await browser?.close();web.closeAllConnections();web.close();
  if(failed){console.log(failed+' failed');process.exitCode=1;}else console.log('All brain checks passed');
});
