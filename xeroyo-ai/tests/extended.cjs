// node tests/extended.cjs (Playwright Chromium, optional XEROYO_CHROME).
// All external requests are intercepted. No live account, mail, search or AI service.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {once} = require('node:events');
const app = path.resolve(__dirname, '../app');
const local = 'http://127.0.0.1:8789';
const accountOrigin='https://accounts.example.org';
const server = http.createServer((req, res) => {
  const rel = new URL(req.url, local).pathname.slice(1) || 'index.html';
  // Avoid Playwright's serviceWorkers=block injection in sandboxed preview frames.
  if (rel === 'sw.js') return res.writeHead(200,{'Content-Type':'application/javascript'}).end('// test stub');
  // Ignore any packaged endpoint so this always exercises a mock-only setup.
  if (rel === 'connection.js') return res.writeHead(200,{'Content-Type':'application/javascript'}).end('export const ACCOUNT_ORIGIN=""');
  const file = path.resolve(app, rel);
  if (!file.startsWith(app + path.sep) || !fs.statSync(file,{throwIfNoEntry:false})?.isFile())
    return res.writeHead(404).end();
  const types = {html:'text/html',js:'application/javascript',css:'text/css',woff2:'font/woff2',
    jpg:'image/jpeg',png:'image/png',webmanifest:'application/manifest+json'};
  res.setHeader('Content-Type', types[rel.split('.').at(-1)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
let lastModelBody='';
let pauseModel = false, pausePicture = false, conflicts = 0;
let browser, wiki = true, code = false, passes = 0;
const errors = [], requests = [], bugs = [];
const ok = label => console.log('PASS', ++passes, label);
function check(value, label) {
  if (value) ok(label);
  else { bugs.push(label); console.error('FAIL', label); }
}
const shared = {name:'Tester',email:'qa@example.org',enabled:true,rev:0,state:{chats:[],settings:{}}};
async function intercept(route) {
  const req = route.request(), url = new URL(req.url());
  if (url.origin === local) return route.continue();
  const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type'};
  const reply = (json,status=200) => route.fulfill({headers, json, status});
  if (req.method()==='OPTIONS') return route.fulfill({headers,status:204});
  requests.push(url.hostname + url.pathname);
  switch (url.hostname) {
    case 'accounts.example.org': {
      const data = req.postDataJSON();
      switch(url.pathname) {
        case '/health':return reply({service:'xeroyo', version:1, mail:true});
        case '/start':case '/forgot':case '/logout':return reply({ok:true});
        case '/signup':case '/login':return reply({...shared,token:'test-fixture'});
        case '/poll':return reply(data.rev===shared.rev?{rev:shared.rev}:shared);
        case '/sync':
          if (shared.rev!==data.rev) { conflicts++; return reply({...shared,conflict:true}); }
          shared.state = data.state;
          return reply({rev:++shared.rev});
      }
      break;
    }
    case 'model.example.org':
      lastModelBody=req.postData()||'';
      if(pauseModel)await new Promise(resolve=>setTimeout(resolve,800));
      return reply({choices:[{message:{content:code?'\x60\x60\x60html\n<main><h1>Fixture</h1></main>\n\x60\x60\x60':'Demo answer'}}]});
    case 'r.jina.ai':return reply({},503);
    case 'api.duckduckgo.com':return reply({});
    case 'hn.algolia.com':return reply({hits:[]});
    case 'en.wikipedia.org':return reply({query:{pages:wiki?[{index:1,title:'Flight',extract:'An aviation reference',fullurl:'https://en.wikipedia.org/wiki/Flight'}]:[]}});
    case 'image.pollinations.ai':
      if(pausePicture)await new Promise(resolve=>setTimeout(resolve,800));
      return route.fulfill({headers,contentType:'image/jpeg',path:path.join(app,'icons/fox.jpg')});
  }
  errors.push('Unexpected external request '+url.hostname); return route.abort();
}
async function page(mobile=false) {
  const p = await browser.newPage({viewport:mobile?{width:440,height:956}:{width:1320,height:860},
    isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
  p.setDefaultTimeout(5200);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',intercept);
  await p.goto(local);
  await p.waitForSelector('#enterBtn');
  await p.waitForTimeout(120);
  return p;
}
const password = 'fixture words only';
async function enter(p,create=false) {
  if (create!==await p.isVisible('#repeatPassword')) await p.click('#switchAuth');
  await p.fill('#username','Tester');
  if (create) {
    if (await p.isVisible('#email')) await p.fill('#email',shared.email);
    await p.fill('#repeatPassword',password);
  }
  await p.fill('#password',password); await p.click('#enterBtn');
}
async function send(p,text) {
  await p.fill('#input',text); await p.click('#sendBtn');
  await p.waitForSelector('#sendBtn:visible');
  return p.locator('.assistant .md').last().innerText();
}
async function download(p,selector) {
  const [d] = await Promise.all([p.waitForEvent('download'),p.click(selector)]);
  return {name:d.suggestedFilename(),bytes:fs.readFileSync(await d.path())};
}
async function fit(p,selectors) {
  for (const s of selectors) {
    const box = await p.locator(s).boundingBox(),v=p.viewportSize();
    assert(box && box.x>=-1 && box.y>=-1 && box.x+box.width<=v.width+1 && box.y+box.height<=v.height+1,
      s+' outside viewport '+JSON.stringify(box));
  }
}
async function run(){
  server.listen(8789,'127.0.0.1'); await once(server,'listening');
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
  const p = await page(true);
  if (await p.isVisible('#email')) {
    await p.fill('#email','unfinished@'); await p.click('#switchAuth');
    check(await p.evaluate(()=>!document.querySelector('#email').matches(':invalid')),'Hidden email does not invalidate login');
    await p.click('#switchAuth');
  }
  await enter(p,true); await p.waitForSelector('#app:visible'); ok('Local profile on touch viewport');
  await p.tap('#input'); await p.keyboard.type('...');
  assert.equal(await p.inputValue('#input'),'...');
  await p.setViewportSize({width:440,height:484}); await p.waitForTimeout(200);
  await fit(p,['#moreBtn','#sendBtn','#input','#attachBtn']);
  await p.setViewportSize({width:440,height:956});
  ok('440px short viewport and typing');
  assert.equal((await send(p,'12 * (3 + 2)')).trim(),'60');
  ok('On-device calculator before model setup');
  await p.tap('#moreBtn'); await p.tap('#quickPrefs');
  await p.click('#engineSeg label:has([value=online])');
  await p.fill('#onlineModel','demo'); await p.fill('#onlineUrl','https://model.example.org/v1');
  await p.click('[data-tab=pictures]'); await p.click('label:has(input[value=pollinations])');
  await p.selectOption('#imageSize','768x1344');
  await p.click('[data-tab=preferences]'); await p.fill('#persona','Keep answers short.');
  await p.click('#saveSettings'); await p.waitForSelector('#settings',{state:'hidden'});
  await p.tap('#topNew'); assert.equal((await send(p,'Hello there')).trim(),'Demo answer');
  ok('Mobile settings and chat');
  await send(p,'History of flight'); assert.equal(await p.locator('a.chip').count(),1);
  assert.match(await p.locator('a.chip').getAttribute('href'),/wikipedia/);
  wiki=false; assert.match(await send(p,'History of trains'),/couldn.t verify/i);
  ok('Search fallback to Wikipedia and visible warning on no sources');
  await p.tap('#menuBtn'); await p.fill('#filter','trains'); assert.equal(await p.locator('.chat-item').count(),1);
  await p.tap('#devMode'); code=true; await send(p,'Build a website');
  await p.click('.preview-btn');
  await p.frameLocator('#previewFrame').getByText('Fixture').waitFor();
  const html=await download(p,'#previewDownload');
  assert(html.name.endsWith('.html') && html.bytes.includes('Fixture'));
  await p.tap('#previewClose');
  assert.equal((await download(p,'[data-act=project]')).bytes.subarray(0,2).toString(),'PK');
  ok('History filter, code preview, ZIP download');
  code=false; await p.tap('#topNew'); await p.tap('[data-mode=image]'); await send(p,'A library');
  assert.match(await p.locator('.gen img').getAttribute('src'),/^data:image\/jpeg/);
  assert.equal((await download(p,'[data-act=download-img]')).bytes.readUInt16BE(),0xffd8);
  ok('Image response and JPEG download');
  await p.tap('#moreBtn'); await p.tap('#quickClip'); await p.tap('#useRecent');
  await p.waitForSelector('#clipCanvas:visible');
  await p.setInputFiles('#clipFiles',['fox','car'].map(x=>path.join(app,'icons',x+'.jpg')));
  await p.getByText('2 photos selected').waitFor();
  await p.selectOption('#clipSeconds','3'); await p.selectOption('#clipShape','900x900');
  await p.tap('#clipRender'); await p.waitForSelector('#clipSave:visible',{timeout:13000});
  await p.waitForFunction(()=>document.querySelector('#clipPlayer').videoWidth===900);
  assert((await download(p,'#clipSave')).bytes.length>1000);
  await p.tap('#clipDialog [data-dismiss]'); ok('Chat image selection and real 3-second video export');
  await p.tap('#moreBtn');await p.tap('#quickClip');
  await p.tap('#useRecent');await p.waitForSelector('#clipCanvas:visible');
  await p.tap('#clipRender');await p.tap('#clipDialog [data-dismiss]');
  await p.tap('#moreBtn');await p.tap('#quickClip');
  assert(await p.isDisabled('#clipRender'));assert(!await p.isVisible('#clipSave'));
  await p.tap('#clipDialog [data-dismiss]');ok('Closing recording resets the clip editor');
  await p.tap('#moreBtn'); await p.tap('#quickIdentity');
  const backup=await download(p,'#backup'); assert(!backup.bytes.includes('Demo answer'));
  await p.tap('#logout'); await p.waitForSelector('#access:visible');
  await p.waitForSelector('#repeatPassword',{state:'hidden'}); await enter(p);
  await p.waitForSelector('.gen img'); ok('Local profile logout and image restoration');
  const pc=await page();
  await pc.setInputFiles('#backupFile',{name:backup.name,mimeType:'application/octet-stream',buffer:backup.bytes});
  await enter(pc); await pc.waitForSelector('.gen img');
  await pc.click('#modelPill'); await pc.click('[data-tab=preferences]');
  assert.equal(await pc.inputValue('#persona'),'Keep answers short.');
  await pc.click('#dismissSettings'); ok('Encrypted backup restored in clean desktop browser with preferences');
  await pc.click('#modelPill');await pc.fill('#onlineModel','Discard model');
  await pc.click('[data-tab=preferences]');await pc.fill('#persona','Discard this');
  await pc.keyboard.press('Escape'); await pc.waitForSelector('#settings',{state:'hidden'});
  await pc.click('#modelPill');assert.equal(await pc.inputValue('#onlineModel'),'demo');
  await pc.click('[data-tab=preferences]');assert.equal(await pc.inputValue('#persona'),'Keep answers short.');
  await pc.click('#dismissSettings');ok('Canceled settings edits discarded');
  await pc.click('#quickAccount');await pc.click('#pwDetails summary');
  const changed='different local fixture';
  await pc.fill('#oldPw',password);await pc.fill('#nextPw',changed);await pc.fill('#againPw',changed);
  await pc.click('#changeBtn');await pc.waitForSelector('#account',{state:'hidden'});
  await pc.click('#quickAccount');await pc.click('#pwDetails summary');
  for(const id of ['#oldPw','#nextPw','#againPw']) assert.equal(await pc.inputValue(id),'');
  await pc.click('#accountClose');await pc.reload();await pc.waitForSelector('#repeatPassword',{state:'hidden'});
  await enter(pc); await pc.waitForFunction(()=>document.querySelector('#authError').textContent.length>0);
  assert(!await pc.isVisible('#app'));await pc.fill('#password',changed);await pc.click('#enterBtn');
  await pc.waitForSelector('.gen img');ok('Password form cleared, password changed, checked old and new after reload');
  await pc.keyboard.press('Control+i'); await pc.waitForSelector('#welcome:visible');
  for(const type of ['chat','picture']){
    pausePicture=type==='picture';pauseModel=!pausePicture;
    if(pausePicture) await pc.click('#imageBtn');
    await pc.fill('#input','Pause this '+type);
    const pending=pc.waitForRequest(r=>r.url().includes(pausePicture?'image.pollinations.ai':'model.example.org'));
    await pc.click('#sendBtn');await pending;
    assert(await pc.isDisabled('#newChatBtn')); await pc.click('#stopBtn');
    await pc.waitForSelector('#sendBtn:visible');
    assert.match(await pc.locator('.assistant .md').last().innerText(),/Stopped/);
    pauseModel=pausePicture=false;
    await pc.locator('[data-act=regen]').last().click();await pc.waitForSelector('#sendBtn:visible');
    if(type==='picture')await pc.waitForSelector('.gen img');
    else assert.match(await pc.locator('.assistant .md').last().innerText(),/Demo answer/);
    ok('Stop, then retry '+type);
  }
  await pc.keyboard.press('Control+k');assert(await pc.locator('#filter').evaluate(e=>e===document.activeElement));
  await pc.fill('#filter','Pause this chat');assert.equal(await pc.locator('.chat-item').count(),1);
  ok('Desktop keyboard shortcuts');
  await Promise.all([pc.close(),p.close()]);
  const phone=await page(true),desktop=await page();
  for(const x of [phone,desktop]){
    await x.click('#connection');await x.fill('#serverAddress','https://accounts.example.org/not-the-root');
    await x.click('#connectBtn');assert.match(await x.textContent('#serverError'),/address|path/);
    await x.fill('#serverAddress',accountOrigin);
    await x.click('#connectBtn');await x.waitForSelector('#serverDialog',{state:'hidden'});
  }
  ok('Invalid server path rejected before connecting to mocked service');
  await enter(phone,true);await phone.fill('#digits','12345678');await phone.tap('#recoverAction');
  await phone.waitForSelector('#app:visible');await enter(desktop);await desktop.waitForSelector('#app:visible');
  ok('Simulated signup verification and second login');
  await send(phone,'9876 + 10');await desktop.locator('.chat-item').filter({hasText:'9876'}).click();
  await desktop.getByText('9886',{exact:true}).waitFor();
  await send(desktop,'50 * 40');await phone.getByText('2000',{exact:true}).waitFor();
  await phone.click('#modelPill');await phone.click('#engineSeg label:has([value=online])');
  await phone.fill('#onlineModel','demo');await phone.fill('#onlineUrl','https://model.example.org/v1');
  await phone.click('#saveSettings');await phone.waitForSelector('#settings',{state:'hidden'});
  await desktop.click('.chat-item .del');await desktop.click('#yes');
  await phone.waitForFunction(()=>!document.querySelector('#thread').innerText.includes('9876'));
  ok('Two-way chat sync and deletion');
  await phone.setInputFiles('#fileInput',{name:'sample.js',mimeType:'text/javascript',buffer:Buffer.from('const fixtureValue=123')});
  await phone.waitForSelector('.file-chip'); await send(phone,'Review this');
  check(lastModelBody.includes('fixtureValue=123'),'Attachment retained on first send after remote deletion');
  await desktop.locator('.chat-item').filter({hasText:'Review this'}).waitFor();
  await desktop.locator('.chat-item').filter({hasText:'Review this'}).click();
  await desktop.waitForResponse(r=>r.url().endsWith('/poll'));
  await send(phone,'31 * 12');await send(desktop,'32 * 12');
  await phone.waitForFunction(()=>document.querySelectorAll('.chat-item').length>=2);
  const histories=shared.state.chats.map(c=>JSON.stringify(c.messages));
  check(histories.some(t=>t.includes('31 * 12')&&t.includes('372')) &&
    histories.some(t=>t.includes('32 * 12')&&t.includes('384')),'Concurrent replies to one chat preserve both histories');
  await phone.tap('#topNew');await desktop.click('#topNew');
  await desktop.click('#quickAccount');
  await desktop.setInputFiles('#importData',{name:backup.name,mimeType:'application/octet-stream',buffer:backup.bytes});
  await desktop.fill('#backupName','Tester');await desktop.fill('#backupPass',password);await desktop.click('#keyOk');
  await desktop.click('#ask button[value=no]');await desktop.waitForTimeout(150);
  check(!/chats imported/i.test(await desktop.textContent('#toast')),'Canceled backup import does not claim success');
  if (await desktop.isVisible('#account')) await desktop.click('#accountClose');
  await desktop.click('#quickAccount');
  await desktop.setInputFiles('#importData',{name:backup.name,mimeType:'application/octet-stream',buffer:backup.bytes});
  await desktop.fill('#backupName','Tester');await desktop.fill('#backupPass',password);await desktop.click('#keyOk');
  await desktop.click('#ask #yes');await desktop.waitForSelector('#account',{state:'hidden'});
  await phone.waitForFunction(()=>document.querySelector('#chatList').textContent.includes('A library'));
  assert.equal(await phone.inputValue('#input'),'');
  ok('Confirmed backup import restores conversation on synced phone');
  // Align just after a poll so two independent saves start from the same revision.
  await desktop.waitForResponse(r=>r.url().endsWith('/poll'));
  const startConflicts=conflicts;
  await send(phone,'700 + 47');await send(desktop,'800 + 49');
  await desktop.click('#quickAccount');await desktop.click('#logout');
  await desktop.waitForTimeout(120);
  assert(conflicts>startConflicts, 'Expected the two writes to overlap');
  if (await desktop.isVisible('#app')) {
    await desktop.waitForFunction(()=>document.querySelector('#syncLabel').textContent==='Synced');
    await desktop.click('#logout');
  }
  await desktop.waitForSelector('#access:visible');
  const persisted=JSON.stringify(shared.state.chats);
  check(persisted.includes('700 + 47')&&persisted.includes('800 + 49'),
    'Concurrent saves survive immediate logout on second device');
  await desktop.waitForSelector('#forgot:visible');
  await desktop.click('#forgot');await desktop.fill('#recoverEmail',shared.email);
  await desktop.click('#recoverAction');await desktop.waitForSelector('#digits:visible');
  await desktop.fill('#digits','12345678');await desktop.fill('#resetPw',password);
  await desktop.fill('#confirmReset',password+'!');
  await desktop.click('#recoverAction');
  assert.match(await desktop.textContent('#recoveryError'),/match/i);
  assert(!requests.includes('accounts.example.org/reset'));
  ok('Recovery rejects mismatched passwords without a reset request');
  await desktop.click('#recovery [data-dismiss]');await desktop.click('#forgot');
  assert.equal(await desktop.inputValue('#digits'),'');
  assert.equal(await desktop.inputValue('#resetPw'),'');
  assert(!await desktop.isVisible('#digits'));
  ok('Reopened reset dialog clears stale fields');
  assert.deepEqual(errors,[]);assert.deepEqual(bugs,[]);
  console.log('All',passes,'checks passed');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  if(browser)await browser.close();server.closeAllConnections();server.close();
});
