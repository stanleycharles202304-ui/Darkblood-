// Browser checks for bugs fixed after the first 3.1.2 source release. No external calls.
// Run from xeroyo-ai with: node tests/regressions.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
let failed=0,browser,accounts;
async function check(name,run){
  try{await run();console.log('PASS',name);}
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,500),e.stack?.split('\n').find(x=>x.includes('regressions.cjs')));}
}
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');
  const site='http://127.0.0.1:'+web.address().port,password=crypto.randomUUID();
  const {createService}=await import('../server/server.mjs');
  const mail=[],port=8757,base='http://127.0.0.1:'+port;
  accounts=createService({database:':memory:',secret:crypto.randomBytes(32).toString('hex'),deliver:async m=>mail.push(m),base,extraOrigins:[site]});
  accounts.listen(port,'127.0.0.1');await once(accounts,'listening');
  const post=async(route,data,token='')=>(await fetch(base+route,{method:'POST',headers:{'content-type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)})).json();
  const waitMail=async n=>{while(mail.length<n)await new Promise(r=>setTimeout(r,10));return mail[n-1];};
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
  const errors=[];
  async function open(options={},before){
    const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',...options});
    const p=await context.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>[site+'/',base+'/'].some(u=>r.request().url().startsWith(u))?r.continue():
      r.request().url().startsWith('https://image.pollinations.ai/')?r.fulfill({path:'app/icons/favicon-32.png',headers:{'Access-Control-Allow-Origin':'*'}}):r.abort());
    if(before)await before(p);
    await p.goto(site);await p.waitForSelector('#authForm:visible');return p;
  }
  async function profile(p){
    await p.fill('#email','studio@example.org');await p.fill('#username','Studio');
    await p.fill('#password',password);await p.fill('#repeatPassword',password);
    await p.click('#enterBtn');await p.waitForSelector('#app:visible');
  }

  await check('Sending a message while voice typing is on shows no error',async()=>{
    const p=await open({},p=>p.addInitScript(()=>{
      window.SpeechRecognition=window.webkitSpeechRecognition=class{start(){}stop(){this.onend?.();}abort(){this.onerror?.({error:'aborted'});this.onend?.();}};
    }));
    await profile(p);await p.click('#micBtn');await p.fill('#input','2 + 2');await p.click('#sendBtn');
    await p.waitForFunction(()=>document.querySelector('.assistant .md')?.innerText.trim()==='4');
    assert.doesNotMatch(await p.textContent('#toast'),/Voice typing/);await p.context().close();
  });

  await check('A provider reply longer than two minutes is not cut off',async()=>{
    const p=await open({},async p=>{
      await p.clock.install();
      await p.addInitScript(()=>{
        const real=window.fetch;
        window.fetch=(url,init)=>{
          if(!String(url).startsWith('https://model.example/'))return real(url,init);
          let n=0;const text=new TextEncoder();
          return Promise.resolve(new Response(new ReadableStream({start(c){
            const next=()=>{
              if(init.signal.aborted)return c.error(init.signal.reason);
              c.enqueue(text.encode('data: {"choices":[{"delta":{"content":"part'+(++n)+' "}}]}\n\n'));
              if(n===5)c.close();else setTimeout(next,50000);
            };
            setTimeout(next,1000);
          }}),{headers:{'content-type':'text/event-stream'}}));
        };
      });
    });
    await profile(p);await p.click('#modelPill');await p.click('#engineSeg label:has([value=online])');
    await p.fill('#onlineUrl','https://model.example/v1');await p.fill('#onlineModel','test');await p.click('#saveSettings');
    await p.waitForSelector('#settings',{state:'hidden'});
    await p.fill('#input','Tell a story');await p.click('#sendBtn');await p.waitForSelector('#stopBtn:visible');
    for(let i=0;i<24;i++)await p.clock.runFor(10000);
    await p.waitForSelector('#sendBtn:visible');
    const reply=await p.locator('.assistant .md').innerText();
    assert.match(reply,/part5/);assert.doesNotMatch(reply,/timed out/);await p.context().close();
  });

  await check('iPhone refuses text that its compact model would silently cut',async()=>{
    const p=await open({viewport:{width:440,height:956},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});
    await profile(p);await p.fill('#input','word '.repeat(700));await p.click('#sendBtn');
    await p.waitForFunction(()=>/3,000 characters/.test(document.getElementById('toast').textContent));
    assert.equal(await p.locator('.msg').count(),0);await p.context().close();
  });

  await check('A picture request survives a sync that arrives while its question is open',async()=>{
    const email='sync@example.org';
    await post('/start',{name:'Sync_user',email});
    const first=await post('/signup',{name:'Sync_user',email,password,code:(await waitMail(1)).code});
    const chat={id:'garden',title:'Garden',updated:1,messages:[{role:'user',content:'Hello'},{role:'assistant',content:'Hi'}]};
    await post('/sync',{rev:first.rev,state:{chats:[chat],settings:{}}},first.token);
    const p=await open({},p=>p.addInitScript(u=>{if(top===self)localStorage.setItem('xeroyo.server',u);},base));
    await p.fill('#username',email);await p.fill('#password',password);await p.click('#enterBtn');await p.waitForSelector('#app:visible');
    await p.locator('.chat-item').first().click();
    await p.fill('#input','Draw a red fox');await p.click('#sendBtn');await p.waitForSelector('#ask[open]');
    const other={id:'phone',title:'From the phone',updated:2,messages:[{role:'user',content:'New'},{role:'assistant',content:'Reply'}]};
    await p.waitForFunction(()=>document.getElementById('syncLabel').textContent==='Synced');
    const now=await post('/poll',{rev:-1},first.token);
    assert.ok((await post('/sync',{rev:now.rev,state:{chats:[other,chat],settings:now.state.settings}},first.token)).rev);
    await p.waitForFunction(()=>document.getElementById('chatList').textContent.includes('From the phone'));
    await p.click('#yes');await p.waitForSelector('.gen img');
    assert.match(await p.innerText('#thread'),/Draw a red fox/);
    await p.waitForFunction(()=>document.getElementById('syncLabel').textContent==='Synced');
    const saved=await post('/poll',{rev:-1},first.token);
    assert.match(JSON.stringify(saved.state.chats),/Draw a red fox/);await p.context().close();
  });

  await check('The unsubscribe button in the email works in a real browser',async()=>{
    const before=mail.length;await post('/forgot',{email:'sync@example.org'});
    const p=await (await browser.newContext()).newPage();
    await p.goto((await waitMail(before+1)).unsubscribe);await p.click('button');
    await p.waitForFunction(()=>/Recovery emails are off/.test(document.body.innerText),null,{timeout:4000});
    await p.context().close();
  });
  await check('No page errors',async()=>assert.deepEqual(errors,[]));
})().catch(e=>{console.error(e);failed++;}).finally(async()=>{
  await browser?.close();accounts?.closeAllConnections();accounts?.close();web.closeAllConnections();web.close();
  if(failed){console.log(failed+' failed');process.exitCode=1;}else console.log('All regression checks passed');
});
