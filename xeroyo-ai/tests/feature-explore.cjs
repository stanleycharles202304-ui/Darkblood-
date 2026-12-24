// Browser checks for Explore: helpers, study, games, reminders, home, tools, personality, family mode, usage and tour.
// Stubbed services. Run from xeroyo-ai with: node tests/feature-explore.cjs   SHOTS=folder saves pictures.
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
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,260),e.stack?.split('\n').find(x=>x.includes('feature-explore.cjs')));}
}
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');
  const site='http://127.0.0.1:'+web.address().port,password=crypto.randomUUID(),errors=[];
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
  // reply(model, body, callNumber) answers for the AI, other(url) for every other service.
  async function open(reply,{other=()=>'offline',...options}={}){
    const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',...options}),calls=[],outside=[];
    const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>{if(!/^nope /.test(e.message))errors.push(e.message);});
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


  const PHONE={viewport:{width:393,height:852},hasTouch:true,isMobile:true,deviceScaleFactor:2};
  const shot=async(p,name)=>{if(process.env.SHOTS){await p.waitForTimeout(80);await p.screenshot({path:path.join(process.env.SHOTS,name+(p.viewportSize().width<500?'-phone':'-pc')+'.png')});}};
  // Opens a part of Explore the way a person does.
  const go=async(p,id)=>{
    if(p.viewportSize().width<841)await p.click('#menuBtn');
    await p.click('#exploreBtn');await p.click(`#explore [data-feature="${id}"]`);
  };
  const shut=async(p,id)=>{await p.locator('#'+id+' [data-close]').click();await p.waitForSelector('#'+id,{state:'hidden'});};
  const task=b=>b.messages[0].content;
  const deck={title:'Planets',cards:[{q:'Closest to the Sun?',a:'Mercury',wrong:['Venus','Mars','Earth'],why:'It is the first planet.'},{q:'The largest?',a:'Jupiter',wrong:['Saturn','Earth','Mars'],why:'By far.'},{q:'Broken question',a:'x',wrong:[]}]};
  const answer=async(p,good)=>{
    const q=await p.locator('.x-question:visible').innerText(),right=[...deck.cards].find(c=>q.includes(c.q)).a;
    const options=p.locator('.x-option:visible'),texts=await options.locator('.md').allInnerTexts(),at=texts.findIndex(t=>(t.trim()===right)===good);
    await options.nth(at).click();const said=await p.locator('.x-after:visible').innerText();await p.locator('.x-after:visible button').click();return said;
  };
  const both=async run=>{for(const size of [{},PHONE])await run(size);};
  const list=[
  ()=>check('Writing helper corrects, compares and puts the text in the message box',()=>both(async size=>{
    const {p,calls}=await open(()=>sse('I have two cats and <b>they</b> are nice.'),size);
    await go(p,'writing');await p.fill('#writeText','i has two cats and <b>they</b> is nice.');await p.selectOption('#writeTone','friendly');
    await p.click('#writing [data-do=go]');await p.waitForSelector('#writeResult:visible');
    assert.match(task(calls[0]),/Correct spelling/);assert.match(task(calls[0]),/friendly/);
    assert.deepEqual(await p.locator('#writeOut del').allInnerTexts(),['i has','is']);assert.deepEqual(await p.locator('#writeOut ins').allInnerTexts(),['I have','are']);
    assert.match(await p.innerText('#writeSummary'),/^2 changes/);assert.equal(await p.locator('#writeOut b').count(),0);await shot(p,'writing');
    await p.locator('#writeShow').click();assert.equal(await p.innerText('#writeOut'),'I have two cats and <b>they</b> are nice.');
    await p.click('#writing [data-do=message]');assert.equal(await p.inputValue('#input'),'I have two cats and <b>they</b> are nice.');
    await p.context().close();
  })),
  ()=>check('Study makes a deck, repeats what was wrong and keeps it',()=>both(async size=>{
    const {p}=await open((m,b,n)=>sse(n===1?'Sorry, here you go':'```json\n'+JSON.stringify(deck)+'\n```'),size);
    await go(p,'study');await p.fill('#studyText','planets');await p.click('#study [data-do=make]');
    await p.click('#study [data-do=quiz]');await p.waitForSelector('.x-question');await shot(p,'quiz');
    assert.match(await answer(p,false),/The answer is/);await answer(p,true);
    assert.match(await p.innerText('.x-step'),/Once more/);await answer(p,true);
    assert.match(await p.innerText('.x-score'),/1 of 2/);await shot(p,'quiz-result');
    await p.click('#study [data-do=home]');assert.match(await p.innerText('#study .x-row'),/Planets/);assert.match(await p.innerText('#study .x-row'),/2 cards · 1 to practise now · best 50%/);
    await p.click('#study .x-row [data-do=cards]');await p.click('.x-flip');await p.waitForTimeout(500);await shot(p,'flashcard');await p.getByText('I knew it').click();assert.match(await p.innerText('#study .x-score'),/1 of 1/);
    await shut(p,'study');await signIn(p);await go(p,'study');assert.match(await p.innerText('#study .x-row'),/Planets/);await p.context().close();
  })),
  ()=>check('Asking for a quiz in the chat gives a playable quiz',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?use('make_quiz',deck):sse('Good luck!'));
    await send(p,'quiz me about planets');assert(calls[0].tools.some(t=>t.function.name==='make_quiz'));
    assert.match(await p.innerText('.x-card'),/Planets/);await p.click('.x-card [data-do=quiz]');await answer(p,true);await shut(p,'study');
    await signIn(p);assert.match(await p.innerText('.x-card'),/Planets/);await p.context().close();
  }),
  ()=>check('Chess: legal moves only, an answer, take back, resume, promotion and mate',()=>both(async size=>{
    const {p}=await open(()=>sse('ok'),size);await go(p,'chess');
    const at=n=>p.locator(`.x-board [aria-label^="${n}"]`),moves=()=>p.evaluate(async()=>(await import('./kit.js')).kit.data('chess').moves);
    await at('e2').click();assert.equal(await p.locator('.x-board .goal').count(),2);await at('e5').click();assert.deepEqual(await moves(),[]);
    await at('e2').click();await at('e4').click();await p.waitForFunction(()=>/Your move/.test(document.querySelector('.x-status').textContent)&&document.querySelectorAll('.x-moves li').length===1&&/ /.test(document.querySelector('.x-moves li').textContent.trim()));
    assert.equal((await moves()).length,2);await shot(p,'chess');
    await shut(p,'chess');await signIn(p);await go(p,'chess');assert.equal((await moves()).length,2);
    await p.click('#chess [data-do=undo]');assert.deepEqual(await moves(),[]);await shut(p,'chess');
    const set=l=>p.evaluate(async l=>{(await import('./kit.js')).kit.data('chess').moves=l.split(' ');},l);
    await set('h2h4 g7g5 h4g5 h7h6 g5h6 a7a6 h6h7 a6a5');await go(p,'chess');await at('h7').click();await at('g8').click();await shot(p,'chess-promote');await p.click('.x-promote [aria-label=knight]');
    await p.waitForFunction(()=>/hxg8=N/.test(document.querySelector('.x-moves').textContent)&&/Your move/.test(document.querySelector('.x-status').textContent));await shut(p,'chess');
    await set('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6');await go(p,'chess');await at('h5').click();await at('f7').click();assert.match(await p.innerText('.x-status'),/Checkmate. You win/);await shut(p,'chess');
    await set('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5');await go(p,'chess');await at('e1').click();await at('g1').click();assert.match(await p.innerText('.x-moves'),/O-O/);await p.context().close();
  })),
  ()=>check('Trivia plays offline, resumes, and asks the AI for a topic',async()=>{
    const {p,calls}=await open(()=>sse(JSON.stringify({cards:[...deck.cards,...deck.cards,...deck.cards]})));
    await go(p,'trivia');await shot(p,'trivia');await p.getByRole('button',{name:'Space'}).click();assert.equal(calls.length,0);
    await p.locator('.x-option').first().click();await p.locator('.x-after button').click();await shut(p,'trivia');
    await signIn(p);await go(p,'trivia');assert.match(await p.innerText('#trivia .x-row'),/1 of 10 answered/);await p.click('#trivia [data-do=resume]');
    for(let i=0;i<9;i++){await p.keyboard.press('1');await p.locator('.x-after button').click();}
    assert.match(await p.innerText('.x-score'),/\d+ of 10/);await p.click('#trivia [data-do=menu]');assert.match(await p.innerText('#trivia'),/Rounds played: 1/);
    await p.fill('#triviaTopic','planets');await p.click('#trivia [data-do=ai]');assert.match(await p.innerText('.x-step'),/of 6/);await p.context().close();
  }),
  ()=>check('Bricks starts, scores, pauses and keeps the round',()=>both(async size=>{
    const {p}=await open(()=>sse('ok'),size);await go(p,'bricks');await p.click('#bricks [data-do=go]');
    const box=await p.locator('#bricks canvas').boundingBox();await (size.hasTouch?p.touchscreen.tap(box.x+box.width/2,box.y+box.height*.8):p.mouse.click(box.x+box.width/2,box.y+box.height*.8));
    await p.waitForFunction(()=>parseInt(document.querySelector('[data-hud=score]').textContent)>0,null,{timeout:8000});await shot(p,'bricks');
    await p.click('#bricks [data-do=pause]');const score=await p.innerText('[data-hud=score]');await shut(p,'bricks');
    await signIn(p);await go(p,'bricks');await p.waitForSelector('#bricks .x-cover:visible');assert.match(await p.innerText('.x-cover'),/Welcome back/);assert.equal(await p.innerText('[data-hud=score]'),score);await p.context().close();
  })),
  ()=>check('“Remind me at 6 to call mum” is saved, shown, rings and can be snoozed',()=>both(async size=>{
    const at=new Date();at.setMinutes(at.getMinutes()+3);const two=n=>String(n).padStart(2,'0'),local=`${at.getFullYear()}-${two(at.getMonth()+1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
    const {p,calls}=await open((m,b,n)=>n===1?use('set_reminder',{text:'Call mum',when:'2020-01-01T18:00'}):n===2?use('set_reminder',{text:'Call mum',when:local}):sse('Done, I set it.'),size);
    await p.clock.install();
    await send(p,'remind me at 6 to call mum');
    assert.match(task(calls[0]),/local time is \d\d:\d\d/);assert.match(calls[1].messages.at(-1).content,/that time has passed/);assert.match(calls[2].messages.at(-1).content,/Saved: “Call mum”.+only while Xeroyo is open.+honestly/s);
    assert.match(await p.innerText('.x-card'),/Call mum\n+Today, /);assert.match(await p.innerText('.x-card .x-truth'),/only while Xeroyo is open.+calendar/);await shot(p,'reminder');
    const got=p.waitForEvent('download');await p.click('.x-card [data-do=calendar]');const ics=fs.readFileSync(await (await got).path(),'utf8');
    assert.match(ics,/SUMMARY:Call mum\r\n/);assert(ics.includes('DTSTART:'+local.replace(/[-:]/g,'')+'00'));assert.match(ics,/BEGIN:VALARM/);
    await go(p,'reminders');assert.match(await p.innerText('#reminders .x-row'),/Call mum/);await shot(p,'reminders');
    await p.clock.fastForward(4*60000);await p.waitForSelector('.x-alarm');assert.match(await p.innerText('.x-alarm'),/Call mum/);assert.equal(await p.locator('dialog#reminders .x-alarm').count(),1,'on top of the open dialog');await shot(p,'alarm');
    await p.click('.x-alarm [data-do=later]');assert.match(await p.innerText('#reminders .x-row'),/Call mum/);
    await shut(p,'reminders');await p.clock.fastForward(11*60000);await p.waitForSelector('.x-alarm');await p.click('.x-alarm [data-do=done]');
    await go(p,'reminders');assert.match(await p.innerText('#reminders .x-list'),/Nothing planned/);
    await p.fill('#remText','Water <i>plants</i>');await p.selectOption('#remRepeat','daily');await p.locator('#reminders form .btn-primary').click();assert.match(await p.innerText('#reminders .x-row'),/Water <i>plants<\/i>[\s\S]+Every day/);
    await p.context().close();
  })),
  ()=>check('A reminder missed while closed is shown at the next start, and repeats go on',async()=>{
    const {p}=await open(()=>sse('ok'));
    await p.evaluate(async()=>{const {kit}=await import('./kit.js');kit.data('reminders',[]).push({id:'a',text:'Missed one',at:Date.now()-36e5,repeat:'none'},{id:'b',text:'Pills',at:Date.now()-3*864e5,repeat:'daily'});await kit.persist();});
    await signIn(p);assert.match(await p.innerText('.x-alarm'),/While Xeroyo was closed[\s\S]+Missed one[\s\S]+Pills/);await p.click('.x-alarm [data-do=done]');
    const left=await p.evaluate(async()=>{const {kit}=await import('./kit.js'),{following}=await import('./explore/reminders.js');
      const fri=+new Date(2026,11,25,9,30),mon=following(fri,'weekdays',fri);return {list:kit.data('reminders').map(r=>[r.text,r.at-Date.now()]),mon:new Date(mon).toString().slice(0,21)};});
    assert.equal(left.list.length,1);assert(left.list[0][0]==='Pills'&&left.list[0][1]>0&&left.list[0][1]<=864e5);assert.equal(left.mon,'Mon Dec 28 2026 09:30');await p.context().close();
  }),
  ()=>check('A timer from the chat runs, pauses, survives a reload and ends',async()=>{
    const {p}=await open((m,b,n)=>n===1?use('start_timer',{minutes:'0.05',label:'Tea'}):sse('Running.'));
    await send(p,'timer 3 seconds');await p.waitForSelector('.x-timer.done');assert.match(await p.innerText('.x-timer'),/Tea[\s\S]+Time is up/);
    await p.click('.x-timer [data-do=more]');await p.click('.x-timer [data-do=hold]');const left=await p.innerText('.x-timer b');assert.match(left,/^(1:00|0:59)$/);
    await signIn(p);assert.equal(await p.innerText('.x-timer b'),left);await shot(p,'timer');await p.click('.x-timer [data-do=stop]');assert.equal(await p.locator('.x-timers').count(),0);await p.context().close();
  }),
  ()=>check('A recipe from the chat scales with the portions and starts timers',()=>both(async size=>{
    const dish={title:'Egg rice',portions:'2',minutes:20,ingredients:JSON.stringify([{amount:150,unit:'g',name:'rice'},{amount:'1/2',unit:'',name:'onion'},{unit:'',name:'salt'}]),steps:[{text:'Boil the rice',minutes:12},{text:'Fry <b>it</b>'}]};
    const {p,calls}=await open((m,b,n)=>n===1?use('show_recipe',dish):sse('Enjoy!'),size);
    await send(p,'what can I cook with rice and an egg');const card=p.locator('.x-card');
    assert.match(await card.innerText(),/150 g[\s\S]+½[\s\S]+onion[\s\S]+Fry <b>it<\/b>/);await shot(p,'recipe');
    await card.locator('[data-do=plus]').click();await card.locator('[data-do=plus]').click();assert.match(await card.innerText(),/300 g[\s\S]+1\s+onion/);
    await card.locator('[data-do=time]').click();assert.match(await p.innerText('.x-timer'),/Egg rice[\s\S]+1[12]:\d\d/);
    await send(p,'make it vegan');assert.match(task(calls.at(-1)),/still on screen.+Egg rice/s);
    await go(p,'kitchen');assert.match(await p.innerText('#kitchen .x-row'),/Egg rice/);await shot(p,'kitchen');await p.context().close();
  })),
  ()=>check('A workout is ready offline and its timer runs through',()=>both(async size=>{
    const {p,calls}=await open(()=>sse('ok'),size);await go(p,'gym');await p.click('#gym [data-do=build]');assert.equal(calls.length,0);
    assert.match(await p.innerText('#gym .x-card'),/Whole body, 12 minutes[\s\S]+Warm up/);assert.match(await p.innerText('#gym'),/not medical advice/);await shot(p,'workout');
    await p.clock.install();await p.click('#gym [data-do=begin]');assert.match(await p.innerText('.x-run'),/Get ready/);
    await p.clock.runFor(8500);assert.match(await p.innerText('.x-run h3'),/Warm up/);await shot(p,'workout-run');await p.click('#gym [data-do=skip]');assert.notEqual(await p.innerText('.x-run h3'),'Warm up');
    await p.click('#gym [data-do=hold]');const left=await p.innerText('.x-big');await p.clock.runFor(4000);assert.equal(await p.innerText('.x-big'),left);
    for(let i=0;i<80&&await p.locator('.x-run').count();i++)await p.click('#gym [data-do=skip]');assert.match(await p.innerText('#gym .x-score'),/Done!/);
    const odd=await p.evaluate(async()=>{const {workout}=await import('./explore/living.js');const bad=[];for(const g of ['full','cardio','legs','upper','core'])for(const m of [7,12,20,30])for(const l of [1,2,3]){const w=workout(g,m,l),t=w.moves.reduce((n,x)=>n+x.seconds+x.rest,0)/60;if(Math.abs(t-m)>1.2||w.moves.some(x=>!x.name))bad.push([g,m,l,t]);}return bad;});assert.deepEqual(odd,[]);
    await p.context().close();
  })),
  ()=>check('The briefing shows weather, reminders and news with sources',()=>both(async size=>{
    const {p,outside}=await open(()=>sse(JSON.stringify({stories:[{headline:'Big <i>story</i>',detail:'It happened.',n:1},{headline:'No source',detail:'x',n:99}]})),{...size,other:url=>/geocoding/.test(url)?json({results:[{name:'Utrecht',country:'Netherlands',latitude:52,longitude:5}]}):/open-meteo/.test(url)?json({current:{temperature_2m:7.4,apparent_temperature:4,weather_code:3},daily:{time:['2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27'],weather_code:[3,61,0,71,2],temperature_2m_max:[8,7,5,1,3],temperature_2m_min:[3,2,0,-3,-1],precipitation_probability_max:[20,80,0,60,5]}}):
      /freeserp/.test(url)?plain(JSON.stringify({ok:true,results:[1,2,3].map(n=>({url:'https://news'+n+'.example.com/a',title:'News '+n,snippet:'Snippet',published_at:'2026-12-23'}))})):/r\.jina/.test(url)?plain('Page text'):'offline'});
    await p.click('#homeExtras [data-do=briefing]');await p.fill('#homeCity','Utrecht');await p.click('.x-weather .btn');await p.waitForSelector('.x-now');
    assert.match(await p.innerText('.x-now'),/7°[\s\S]*Utrecht, overcast/);await p.waitForSelector('.x-story');assert.equal(await p.locator('.x-story').count(),1);assert.match(await p.innerText('.x-story'),/Big <i>story<\/i>/);
    assert.equal(await p.locator('.x-story a').getAttribute('href'),'https://news1.example.com/a');await shot(p,'briefing');
    const n=outside.length;await shut(p,'briefing');await p.click('#homeExtras [data-do=briefing]');await p.waitForSelector('.x-story');assert.equal(outside.length,n,'kept for a while');await p.context().close();
  })),
  ()=>check('News comes from the page of the day, also when the AI is busy, and old news is not shown',async()=>{
    const item=n=>`<li><a href="/wiki/X">Topic</a><ul><li>Something important number ${n} happened in a large city today. <a rel="nofollow" class="external text" href="https://paper${n}.example.com/x">(Paper)</a></li></ul></li>`;
    let busy=true;const {p,calls}=await open(()=>busy?503:sse('{"stories":[]}'),{other:u=>/Current_events/.test(decodeURIComponent(u))?json({parse:{text:'<div>'+[1,2,3].map(item).join('')+'<ul><li>edit this page now and forever and ever and ever</li></ul></div>'}}):'offline'});
    await p.click('#homeExtras [data-do=briefing]');await p.waitForSelector('.x-story');assert.equal(await p.locator('.x-story').count(),5);assert.match(await p.innerText('.x-story'),/^Something important number 1 happened/);assert.match(await p.innerText('.x-news'),/From Wikipedia/);
    busy=false;await p.click('#briefing [data-do=refresh]');await p.waitForFunction(()=>/No fresh news/.test(document.querySelector('.x-newsjob').textContent));assert.match(task(calls.at(-1)),/three days old/);await p.context().close();
  }),
  ()=>check('Tour is offered once, tips can be closed and switched off',()=>both(async size=>{
    const {p}=await open(()=>sse('ok'),size);assert.match(await p.innerText('#homeExtras'),/New here/);await shot(p,'home-new');
    await p.click('#homeExtras [data-do=tour]');for(let i=1;i<=5;i++){assert.match(await p.innerText('.x-tour'),new RegExp('Step '+i+' of 5'));if(i===1)await shot(p,'tour');await p.click('#tour [data-go="1"]');}
    await p.waitForSelector('#tour',{state:'hidden'});await signIn(p);assert.doesNotMatch(await p.innerText('#homeExtras'),/New here/);assert.equal(await p.locator('.x-tip').count(),1);await shot(p,'home');
    if(size.isMobile)await p.click('#menuBtn');await p.click('#settingsBtn');await p.locator('#set-tips').click();await shot(p,'settings');await p.keyboard.press('Escape');await p.waitForSelector('#settings',{state:'hidden'});assert.equal(await p.locator('.x-tip').count(),0);
    await signIn(p);assert.equal(await p.locator('.x-tip').count(),0);await go(p,'tour');await p.click('#tour [data-go=skip]');await p.context().close();
  })),
  ()=>check('Own tools: make, start, delete, export, import as text only; extra tools switch off',()=>both(async size=>{
    const {p,calls}=await open(()=>sse('Who is it for?'),size);await go(p,'tools');await p.click('#tools [data-do=make]');
    await p.fill('#toolName','Email <b>writer');await p.fill('#toolText','Always end with BANANA.');await p.click('.x-icons label[title=rocket]');await shot(p,'tool-form');await p.getByText('Save and start').click();
    await p.waitForSelector('#tools',{state:'hidden'});assert.match(await p.innerText('#homeExtras .x-tool'),/Email <b>writer/);await shot(p,'home-tool');
    await send(p,'hello');assert.match(task(calls[0]),/tool of their own[\s\S]+BANANA/);assert.match(await p.innerText('.user .x-using'),/Email <b>writer/);
    await p.click(size.isMobile?'#topNew':'#newChatBtn');await send(p,'hello again');assert.doesNotMatch(task(calls[1]),/BANANA/);
    await go(p,'tools');const got=p.waitForEvent('download');await p.locator('#tools .x-row [data-do=export]').click();const file=await (await got).path(),saved=JSON.parse(fs.readFileSync(file));assert.equal(saved.format,'xeroyo-tools/1');
    saved.tools[0]={name:'Imported',icon:'"><script>',instructions:'Be brief',run:'alert(1)'};
    await p.setInputFiles('#toolFile',{name:'t.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});await p.waitForSelector('#ask[open]');assert.match(await p.innerText('#ask'),/Import “Imported”[\s\S]+Be brief/);await p.click('#yes');await p.waitForFunction(()=>document.querySelectorAll('#tools .x-row').length===2);await shot(p,'tools');
    const kept=await p.evaluate(async()=>(await import('./kit.js')).kit.data('mytools').at(-1));assert.deepEqual({...kept,id:0},{id:0,name:'Imported',icon:'star',instructions:'Be brief'});
    await p.setInputFiles('#toolFile',{name:'t.json',mimeType:'application/json',buffer:Buffer.from('{"a":1}')});await p.waitForFunction(()=>/not a file with Xeroyo tools/.test(document.getElementById('toast').textContent));
    await p.locator('#on-study').click();await shut(p,'tools');await send(p,'quiz me in xeroyo');assert(!calls[2].tools.some(t=>t.function.name==='make_quiz'));assert.doesNotMatch(task(calls[2]),/Quizzes and flashcards from/);assert.match(task(calls[2]),/Imported \(Your own tool\)/);
    await signIn(p);if(size.isMobile)await p.click('#menuBtn');await p.click('#exploreBtn');assert.equal(await p.locator('[data-feature=study]').count(),0);assert.equal(await p.locator('[data-feature^=my-]').count(),2);await shot(p,'explore');await p.context().close();
  })),
  ()=>check('Personalities change the instructions, own ones last, and Settings knows them',()=>both(async size=>{
    const {p,calls}=await open((m,b,n)=>n===3?use('set_personality',{personality:'serious'}):sse('Arr'),size);await go(p,'personality');await p.getByRole('radio',{name:/^Funny/}).click();await shot(p,'personality');await shut(p,'personality');
    await send(p,'hi');assert.match(task(calls[0]),/chosen by the user: Funny/);
    await go(p,'personality');await p.click('#personality summary');await p.fill('#perName','Pirate');await p.fill('#perText','Talk like a pirate');await p.click('#personality form .btn-primary');await shut(p,'personality');
    await signIn(p);await send(p,'hi');assert.match(task(calls[1]),/chosen by the user: Pirate. Talk like a pirate/);
    if(size.isMobile)await p.click('#menuBtn');await p.click('#settingsBtn');assert.equal(await p.locator('#set-personality option:checked').innerText(),'Pirate');await p.keyboard.press('Escape');
    await send(p,'be more serious from now on');assert.equal(await p.evaluate(async()=>(await import('./kit.js')).kit.settings.personality),'serious');await p.context().close();
  })),
  ()=>check('Family mode needs its PIN, changes the instructions and stops violent pictures',()=>both(async size=>{
    let painted=0;const {p,calls,outside}=await open((m,b)=>/blood/.test(lastText(b))?use('create_picture',{prompt:'A knight covered in blood'}):sse('Okay'),{...size,other:u=>{if(/pollinations/.test(u))painted++;return 'offline';}});
    await go(p,'family');assert.match(await p.innerText('#family'),/18 and over[\s\S]+not an app for children/);await p.fill('#famPin','1234');await p.fill('#famAgain','1235');await p.click('#family form .btn-primary');assert.match(await p.innerText('#family .x-error'),/not the same/);
    await p.fill('#famAgain','1234');await shot(p,'family');await p.click('#family form .btn-primary');await p.waitForSelector('#family',{state:'hidden'});
    await send(p,'draw a knight covered in blood');assert.match(task(calls[0]),/FAMILY MODE is on/);assert.match(calls[1]?.messages.at(-1).content||'',/Error: Family mode is on/);assert.equal(painted,0);
    await signIn(p);await go(p,'family');for(let i=0;i<5;i++){await p.fill('#famPin','000'+i);await p.click('#family form .btn-primary');await p.waitForFunction(()=>!document.querySelector('#family form button').disabled);}
    await p.fill('#famPin','1234');await p.click('#family form .btn-primary');assert.match(await p.innerText('#family .x-error'),/Too many wrong tries/);
    await p.click('#family summary');await p.fill('#famPassword','wrong password');await p.click('#famForgot button');await p.waitForFunction(()=>/not right/.test(document.querySelector('#famForgot .x-error').textContent));await shot(p,'family-on');
    await p.fill('#famPassword',password);await p.click('#famForgot button');await p.waitForSelector('#family',{state:'hidden'});await send(p,'hello');assert.doesNotMatch(task(calls.at(-1)),/FAMILY MODE/);await p.context().close();
  })),
  ()=>check('Repeats keep their hour when clocks change and after a journey, and midnight changes the day',async()=>{
    const {p,calls}=await open(()=>sse('Hi'),{timezoneId:'Europe/Amsterdam'});
    const got=await p.evaluate(async()=>{
      const {following,when}=await import('./explore/reminders.js'),{localTime}=await import('./explore/ui.js'),{kit}=await import('./kit.js'),out=[];
      let at=+new Date('2027-03-27T02:30');for(let i=0;i<2;i++){at=following(at,'daily',at,'02:30');out.push(localTime(at));}
      out.push(localTime(following(+new Date('2027-10-29T08:00'),'weekdays',0,'08:00')),localTime(following(+new Date('2026-12-31T23:59'),'weekly',0)));
      const t=new Date();t.setDate(t.getDate()+2);t.setUTCHours(13,0,0,0); // 8 o'clock in New York in winter
      const shift=8-new Intl.DateTimeFormat('en',{timeZone:'America/New_York',hour:'numeric',hourCycle:'h23'}).format(t);t.setUTCHours(13+shift);
      kit.data('reminders',[]).push({id:'j',text:'Pills',at:+t,repeat:'daily',clock:'08:00',zone:'America/New_York'},{id:'o',text:'Call',at:+t,repeat:'none'});await kit.persist();return {out,once:+t};
    });
    assert.deepEqual(got.out,['2027-03-28T03:30','2027-03-29T02:30','2027-11-01T08:00','2027-01-07T23:59']);
    await signIn(p);const now=await p.evaluate(async()=>{const {kit}=await import('./kit.js');return kit.data('reminders').map(r=>[r.id,new Date(r.at).getHours(),r.at]);});
    assert.equal(now[0][1],8);assert.equal(now[1][2],got.once);
    await p.evaluate(async()=>{const {kit}=await import('./kit.js');kit.data('reminders').splice(0);await kit.persist();});
    const late=new Date();late.setHours(23,58,0,0);const base=+late;
    await p.clock.install({time:base});await signIn(p);
    const local=await p.evaluate(()=>{const d=new Date();return (24*60-d.getHours()*60-d.getMinutes())%1440;});await p.clock.fastForward(Math.max(0,(local-2)*6e4));
    await p.evaluate(async()=>{const {addReminder}=await import('./explore/reminders.js'),{startTimer}=await import('./explore/timer.js'),{drawHome}=await import('./explore/home.js');const d=new Date();d.setDate(d.getDate()+1);d.setHours(0,5,0,0);addReminder('Night',d);startTimer(240,'Tea');drawHome();});
    assert.match(await p.innerText('#homeExtras'),/Tomorrow.+Night/);await p.clock.runFor(180000);
    assert.match(await p.innerText('#homeExtras'),/Night/);assert.doesNotMatch(await p.innerText('#homeExtras'),/Tomorrow/);assert.match(await p.innerText('.x-timers'),/1:0\d|0:5\d/);
    assert.match(await p.evaluate(async()=>{const {hooks}=await import('./kit.js');return hooks.instructions.map(f=>{try{return f({chat:{messages:[]},userMsg:{content:''}});}catch{return '';}}).join(' ');}),/local time is 00:0\d/);
    await p.clock.runFor(300000);assert.match(await p.innerText('.x-timers'),/Time is up/);assert.match(await p.innerText('.x-alarm'),/Night/);await p.context().close();
  }),
  ()=>check('The message box stays on a small screen with everything on, long names wrap, a timer covers nothing, boards are not mirrored',async()=>{
    const {p}=await open(()=>sse('Hi'),{viewport:{width:375,height:667},hasTouch:true,isMobile:true});
    await p.evaluate(async()=>{const {kit,hooks}=await import('./kit.js');kit.data('mytools',[]).push({id:'a',name:'Short',icon:'star',instructions:'x'},{id:'b',name:'W'.repeat(40),icon:'star',instructions:'W'.repeat(300)});kit.data('family',{}).on=true;(await import('./explore/reminders.js')).addReminder('W'.repeat(90),Date.now()+6e5);await kit.persist();document.documentElement.dir='rtl';});
    await signIn(p);await send(p,'an earlier chat');await signIn(p);await p.evaluate(async()=>{const {hooks}=await import('./kit.js');hooks.open('my-a');});await shot(p,'home-full');assert.equal(await p.locator('#homeExtras .chip').count(),4);
    for(const [width,height] of [[320,568],[360,640],[390,844],[375,667]]){
      await p.setViewportSize({width,height});await p.waitForTimeout(100);
      const [box,title]=await p.evaluate(()=>[innerHeight-document.getElementById('sendBtn').getBoundingClientRect().bottom,document.querySelector('.welcome h1').getBoundingClientRect().top-document.querySelector('.topbar,header').getBoundingClientRect().bottom]);
      assert.ok(box>=0&&title>=-4,width+'x'+height+': '+box+', '+title);
    }
    await go(p,'tools');assert.equal(await p.evaluate(()=>{const d=document.getElementById('tools');return d.scrollWidth-d.clientWidth;}),0);await shut(p,'tools');
    await p.evaluate(async()=>{document.documentElement.dir='rtl';(await import('./explore/timer.js')).startTimer(300,'Tea');});await p.evaluate(async()=>(await import('./explore.js')).runFeature('chess'));await p.waitForSelector('#chess .x-timers');await p.waitForTimeout(400);
    const at=await p.evaluate(()=>{const r=n=>document.querySelector(`.x-board [aria-label^="${n}"]`).getBoundingClientRect(),t=document.querySelector('#chess .x-timers').getBoundingClientRect();return [r('a1').left<r('h1').left,t.bottom<=r('a8').top+1];});assert.deepEqual(at,[true,true]);
    await p.context().close();
  }),
  ()=>check('A deck that is ready late does not end the quiz that was started meanwhile, and marks reach a renewed deck',async()=>{
    let go2;const wait=new Promise(r=>go2=r),{p}=await open(async()=>{await wait;return sse(JSON.stringify(deck));});
    await p.evaluate(async d=>{const {saveDeck}=await import('./explore/study.js');saveDeck({title:'Old',cards:d.cards});(await import('./kit.js')).kit.settings.noticeSeen=true;},deck);
    await go(p,'study');await p.fill('#studyText','planets');await p.click('#study [data-do=make]');await p.click('#study .x-list [data-do=quiz]');await p.waitForSelector('.x-question');
    go2();await p.waitForFunction(()=>/is ready in your decks/.test(document.getElementById('toast').textContent));assert.equal(await p.locator('.x-question').count(),1);
    await p.evaluate(async()=>{const {kit}=await import('./kit.js'),d=kit.state().data;d.decks=JSON.parse(JSON.stringify(d.decks));});
    await answer(p,true);assert.equal(await p.evaluate(async()=>(await import('./kit.js')).kit.data('decks').find(d=>d.title==='Old').cards.filter(c=>c.box===1).length),1);await p.context().close();
  }),
  ()=>check('Explore has every tool once, in groups that belong together',async()=>{
    const {p}=await open(()=>sse('Hi'));await p.click('#exploreBtn');
    const titles=await p.locator('#explore .tile b').allInnerTexts(),groups=await p.locator('#explore .section-title').allInnerTexts();
    assert.equal(new Set(titles).size,titles.length);assert.deepEqual(groups,['Write and learn','Files and links','Pictures','Every day','Games','Yours']);
    assert.equal(titles.length,await p.evaluate(async()=>(await import('./kit.js')).hooks.features.length));await p.context().close();
  }),
  ()=>check('Usage counts what really happened',()=>both(async size=>{
    const {p}=await open((m,b,n)=>n===1?use('web_search',{query:'rocket launch'}):n===3?503:sse(/snake/.test(lastText(b))?'```html\n<!doctype html><button>x</button><script>nope()</script>\n```':/reported/.test(lastText(b))?'```html\n<!doctype html><button>x</button><script>var a=1</script>\n```':'Fine'),{...size,other:u=>/freeserp/.test(u)?plain(JSON.stringify({ok:true,results:[1,2].map(n=>({url:'https://s'+n+'.example.com/a',title:'Rocket launch '+n,snippet:'Snippet'}))})):/r\.jina/.test(u)?plain('Text'):'offline'});
    await send(p,'did it launch');await send(p,'hello');await send(p,'make a snake game');
    await p.evaluate(()=>{const v=document.getElementById('callView'),t=document.getElementById('callTime');v.showModal();t.textContent='2:05';setTimeout(()=>v.close(),50);});await p.waitForTimeout(200);
    await go(p,'usage');const text=(await p.innerText('#usage')).replace(/\n/g,' ');assert.match(text,/3 Messages sent 3 Answers 0 Pictures made 1 Web searches 2 min In voice calls/);assert.match(text,/1 Programs tested 1 Errors found 1 Errors fixed/);
    await p.locator('.x-bars button').last().hover();assert.match(await p.innerText('.x-tipbox'),/3 answers/);await shot(p,'usage');await p.context().close();
  })),
  ];
  const only=process.env.ONLY;const queue=only?list.filter(f=>new RegExp(only,'i').test(String(f).slice(0,160))):list;
  await Promise.all([1,2,3,4,5,6].map(async()=>{while(queue.length)await queue.shift()();}));
  if(errors.length){failed++;console.log('FAIL page errors',[...new Set(errors)].slice(0,5));}
  await browser.close();web.close();process.exit(failed?1:0);
})();
