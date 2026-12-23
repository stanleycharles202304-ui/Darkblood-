// Browser checks for the Smart brain with stubbed services. No external calls.
// Run from xeroyo-ai with: node tests/smart.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type'};
const sse=(text,end='stop')=>({headers:{...cors,'content-type':'text/event-stream'},body:'data: '+JSON.stringify({choices:[{delta:{content:text}}]})+'\n\n'+(end?'data: '+JSON.stringify({choices:[{delta:{},finish_reason:end}]})+'\n\ndata: [DONE]\n\n':'')});
let failed=0,browser;
async function check(name,run){
  try{await run();console.log('PASS',name);}
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,500),e.stack?.split('\n').find(x=>x.includes('smart.cjs')));}
}
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');
  const site='http://127.0.0.1:'+web.address().port,password=crypto.randomUUID(),errors=[];
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
  // reply(model, body, callNumber) returns what the stubbed service answers.
  async function open(reply,options={}){
    const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',...options}),calls=[];
    const p=await context.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>{
      const url=r.request().url();
      if(url.startsWith(site+'/'))return r.continue();
      if(!/chat\/completions$/.test(url))return r.abort();
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
      const body=r.request().postDataJSON();calls.push({url,...body});
      const out=reply(body.model,body,calls.length);
      return out==='offline'?r.abort():r.fulfill(typeof out==='number'?{status:out,headers:cors,body:'{}'}:out);
    });
    await p.goto(site);await p.waitForSelector('#authForm:visible');
    await p.fill('#email','studio@example.org');await p.fill('#username','Studio');
    await p.fill('#password',password);await p.fill('#repeatPassword',password);
    await p.click('#enterBtn');await p.waitForSelector('#app:visible');
    return {p,calls};
  }
  const send=async(p,text,first=false)=>{
    await p.fill('#input',text);await p.click('#sendBtn');
    if(first){await p.waitForSelector('#ask[open]');await p.click('#yes');}
    await p.waitForFunction(()=>document.querySelector('.assistant .md')&&document.getElementById('stopBtn').hidden);
    return p.locator('.assistant .md').last().innerText();
  };

  await check('A new account chats at once, with no model download',async()=>{
    const {p,calls}=await open(()=>sse('Doing great! How about you?'));
    await p.fill('#input','how are you?');await p.click('#sendBtn');await p.waitForSelector('#ask[open]');
    assert.match(await p.innerText('#ask'),/sent to OVHcloud and LLM7/);assert.equal(calls.length,0);await p.click('#yes');
    await p.waitForFunction(()=>/How about you/.test(document.querySelector('.assistant .md')?.innerText));
    assert.equal(calls.length,1);assert.equal(calls[0].stream,true);
    assert.match(calls[0].messages[0].content,/talks like a real person/);assert.doesNotMatch(calls[0].messages[0].content,/state the limitation/);
    await send(p,'and what can you do');assert.equal(await p.locator('#ask[open]').count(),0);await p.context().close();
  });
  await check('Declining sends nothing and keeps the message',async()=>{
    const {p,calls}=await open(()=>sse('x'));
    await p.fill('#input','hello there');await p.click('#sendBtn');await p.waitForSelector('#ask[open]');await p.click('#ask [value=no]');
    await p.waitForTimeout(200);assert.equal(calls.length,0);assert.equal(await p.inputValue('#input'),'hello there');await p.context().close();
  });
  await check('A busy or broken service is skipped without waiting',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?429:n===2?503:sse('Answered by the third'));
    const start=Date.now();assert.match(await send(p,'Tell me a joke',true),/Answered by the third/);
    assert.equal(calls.length,3);assert.equal(new Set(calls.map(c=>c.model)).size,3);assert(Date.now()-start<4000);await p.context().close();
  });
  await check('Long code that hits the output limit is finished',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?sse('```html\n<h1>Snake</h1>\n<p>first half','length'):sse(' second half</p>\n```\nOpen it in a browser.'));
    await send(p,'Make me a snake game',true);
    assert.match(await p.locator('.assistant pre code').innerText(),/first half second half<\/p>/);
    assert.equal(await p.locator('.assistant pre').count(),1);assert.equal(calls.length,2);
    assert.match(calls[0].messages[0].content,/complete, working program/);
    assert.equal(calls[1].messages.at(-2).role,'assistant');await p.context().close();
  });
  await check('A dropped connection is picked up by the next service',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?sse('The sky is ',''):sse('blue.'));
    assert.match(await send(p,'Why is the sky blue',true),/The sky is blue\./);assert.notEqual(calls[0].model,calls[1].model);await p.context().close();
  });
  await check('With no connection the error is clear and can be retried',async()=>{
    let up=false;const {p}=await open(()=>up?sse('Back online'):'offline');
    assert.match(await send(p,'Tell me a story',true),/online AI services didn’t answer/);
    up=true;assert.match(await send(p,'Tell me a story'),/Back online/);await p.context().close();
  });
  await check('Pictures only go to models that can see',async()=>{
    const {p,calls}=await open((m,b,n)=>n===1?429:sse('A small logo'));
    await p.setInputFiles('#fileInput','app/icons/favicon-32.png');await p.waitForSelector('.thumb');
    assert.match(await send(p,'What is this',true),/logo/);
    assert(calls.every(c=>/^Qwen3\.\d/.test(c.model)&&JSON.stringify(c.messages).includes('image_url')));await p.context().close();
  });
  await check('An existing account moves to the Smart brain and keeps later choices',async()=>{
    const {p,calls}=await open(()=>sse('Hi!'));
    const settings=()=>p.evaluate(()=>document.getElementById('modelName').textContent);
    assert.equal(await settings(),'Smart AI');
    await p.click('#modelPill');assert.equal(await p.locator('#engineSeg input:checked').getAttribute('value'),'smart');
    await p.click('#engineSeg label:has([value=webllm])');await p.click('#saveSettings');await p.waitForSelector('#settings',{state:'hidden'});await p.waitForTimeout(400);
    await p.reload();await p.waitForSelector('#access:visible, #app:visible');
    if(await p.locator('#access:visible').count()){await p.fill('#username','Studio');await p.fill('#password',password);await p.click('#enterBtn');await p.waitForSelector('#app:visible');}
    assert.match(await settings(),/^Local/);assert.equal(calls.length,0);await p.context().close();
  });
  await check('The four choices fit on an iPhone',async()=>{
    const {p}=await open(()=>sse('x'),{viewport:{width:375,height:667},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});
    await p.evaluate(()=>document.getElementById('settingsBtn').click());await p.waitForSelector('#settings[open]');
    assert.equal(await p.evaluate(()=>[...document.querySelectorAll('#engineSeg span')].filter(s=>s.scrollWidth>s.clientWidth).length),0);await p.context().close();
  });
  await check('No page errors',async()=>assert.deepEqual(errors,[]));
})().catch(e=>{console.error(e);failed++;}).finally(async()=>{
  await browser?.close();web.closeAllConnections();web.close();
  if(failed){console.log(failed+' failed');process.exitCode=1;}else console.log('All Smart brain checks passed');
});
