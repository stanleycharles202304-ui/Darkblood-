import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createHash,createHmac,createCipheriv} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createService,totp,base32,network,checkItem} from './server.mjs';
import {mailBody} from './mail.mjs';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
const temp=mkdtempSync(tmpdir()+'/sync-');
let now=Date.now();const inbox=[];
const deliver=async m=>inbox.push(m);
const secret=randomBytes(32).toString('hex');
const server=createService({database:temp+'/test.db',secret,deliver,base:"https://xeroyo.example",now:()=>now,quota:3e6});
server.listen(0,'127.0.0.1');await once(server,'listening');
const url="http://127.0.0.1:"+server.address().port;
async function post(path,data={},token='',status=200,origin='app://xeroyo'){
 const r=await fetch(url+path,{method:'POST',body:JSON.stringify(data),headers:{Origin:origin,Authorization:'Bearer '+token,'content-type':'application/json'}});
 const j=await r.json();assert.equal(r.status,status,path+' '+(j.error||''));
 await new Promise(r=>setImmediate(r));
 assert.equal(j.code,undefined);assert.equal(j.digest,undefined);
 return j;
}
const random=()=>randomBytes(22).toString("hex");
const email='test@example.org',name='Artemis',password=random(),newPw=random();
let a,b,code;
try {
await test('Origins, required email, account verification and code delivery only to the test transport',async()=>{
 await post('/health',{},'',403,'https://untrusted.example');
 await post('/start',{name},'',400);
 await post('/start',{email,name});assert.equal(inbox.length,1);assert.equal(inbox[0].email,email);
 code=inbox[0].code;assert.match(code,/^\d{8}$/);
 a=await post('/signup',{email,name,password,code});assert.equal(a.name,name);
 await post('/signup',{email,name,password,code},'',400);
});
const chat=(id,title,text)=>({id:'chat/'+id,body:JSON.stringify({id,title,messages:[{role:'user',content:text}]})});
await test('Two sessions share changes one by one, and each change needs the newest revision',async()=>{
 b=await post('/login',{login:email,password},'',200,'capacitor://localhost');
 assert.equal(b.state,undefined);assert.equal(b.seal,a.seal);assert.equal(b.id,a.id);
 const put=[chat('a','Garden','a private message'),{id:'set/persona',body:'"Short"'},{id:'data/folders',body:'[{"id":"f1","name":"Home"}]'}];
 const j=await post('/push',{rev:a.rev,put},a.token);assert.equal(j.rev,1);
 const other=await post('/pull',{rev:b.rev},b.token);
 assert.deepEqual(other.items.map(x=>x.id).sort(),['chat/a','data/folders','set/persona']);
 assert.equal(other.items.find(x=>x.id==='chat/a').body,put[0].body);
 assert.equal((await post('/push',{rev:0,put:[chat('b','x','y')]},b.token)).conflict,true);
 await post('/push',{rev:1,put:[chat('b','Second','y')]},b.token);
 assert.deepEqual((await post('/pull',{rev:1},a.token)).items.map(x=>x.id),['chat/b']);
 await post('/push',{rev:2,drop:['chat/b']},a.token);
 assert.deepEqual((await post('/pull',{rev:2},b.token)).items,[{id:'chat/b',body:null}]);
 assert.deepEqual(await post('/pull',{rev:3},b.token),{rev:3});
 // A server that was restored from an older copy, and a new device, both get everything.
 const all=await post('/pull',{rev:99},b.token);assert.equal(all.full,true);assert.equal(all.items.length,3);
 await post('/pull',{},'',401);await post('/poll',{},b.token,426);await post('/sync',{},b.token,426);
});
await test('Only well-formed items of a sane size are stored',async()=>{
 const bad=[['chat/a','{"id":"b","title":"x","messages":[]}'],['chat/a','{"id":"a","title":"x","messages":[{"role":"system","content":"x"}]}'],['chat/a','not json'],
  ['set/__proto__','1'],['data/constructor','{}'],['other/x','1'],['chat/../x','{}'],['set/persona','{"a":1}'],['data/x','['.repeat(60)+']'.repeat(60)],['data/x',5],['data/a b','1'],[undefined,'1'],['data/x',null]];
 for(const [id,body] of bad)await post('/push',{rev:3,put:[{id,body}]},a.token,400);
 await post('/push',{rev:3,put:[{id:'set/persona',body:JSON.stringify('x'.repeat(41000))}]},a.token,413);
 await post('/push',{rev:3,put:'x'},a.token,400);await post('/push',{rev:3,put:[null]},a.token,400);await post('/push',{rev:3,drop:[{}]},a.token,400);
 checkItem('data/x','['.repeat(30)+']'.repeat(30));
 assert.equal((await post('/pull',{rev:0},a.token)).rev,3,'nothing was stored');
 const big=i=>chat('big'+i,'Big','x'.repeat(1.4e6));
 await post('/push',{rev:3,put:[big(1)]},a.token);await post('/push',{rev:4,put:[big(2)]},a.token);
 assert.match((await post('/push',{rev:5,put:[big(3)]},a.token,413)).error,/sync limit/);
 await post('/push',{rev:5,drop:['chat/big1','chat/big2']},a.token);
 await post('/push',{rev:6,put:[big(3)]},a.token);await post('/push',{rev:7,drop:['chat/big3']},a.token);
});
await test('A large body is refused before it is read unless the sender is signed in',async()=>{
 const body=JSON.stringify({rev:0,put:[],pad:'x'.repeat(2e6)});
 const send=token=>fetch(url+'/push',{method:'POST',body,headers:{'content-type':'application/json',Authorization:'Bearer '+token}}).then(r=>r.status,()=>401);
 assert.equal(await send('x'.repeat(43)),401);assert.equal(await send(a.token),200);
 assert.equal((await fetch(url+'/login',{method:'POST',body,headers:{'content-type':'application/json'}}).catch(()=>({status:413}))).status,413);
});
await test('One account can not take all places for big uploads',async()=>{
 const {request}=await import('node:http'),open=[];
 // Each upload says that it is big and then stays open.
 const begin=()=>new Promise(done=>{
  const r=request(url+'/push',{method:'POST',headers:{Origin:'app://xeroyo',Authorization:'Bearer '+a.token,'content-type':'application/json','content-length':5e6}},x=>{x.resume();done(x.statusCode);});
  r.on('error',()=>done(0));r.write('{');open.push(r);setTimeout(()=>done('open'),300);
 });
 assert.deepEqual([await begin(),await begin(),await begin(),await begin()],['open','open','open',503]);
 open.forEach(r=>r.destroy());await new Promise(r=>setTimeout(r,200));
 assert.equal(await begin(),'open');open.at(-1).destroy();await new Promise(r=>setTimeout(r,100));
});
await test('Codes follow the standard, and networks are grouped',()=>{
 // Test values of RFC 6238, last six digits.
 for(const [t,code] of [[59,'287082'],[1111111109,'081804'],[20000000000,'353130']])assert.equal(totp(Buffer.from('12345678901234567890'),Math.floor(t/30)),code);
 assert.equal(base32(Buffer.from('foobar')),'MZXW6YTBOI');
 assert.equal(network('2001:db8::1'),network('2001:db8:0:0:ffff::2'));assert.notEqual(network('2001:db8:0:1::1'),network('2001:db8::1'));assert.equal(network('::ffff:10.1.2.3'),'10.1.2.3');
});
await test('Account changes require the current password and confirmation of the new address',async()=>{
 const edit={current:password,name:'Orion',email:'changed@example.org'};
 await post('/profile',{...edit,current:'x'},a.token,403);
 await post('/profile',edit,a.token,400);
 await post('/change-email',edit,a.token);
 await post('/profile',{...edit,code:inbox.at(-1).code},a.token);
 await post('/pull',{},b.token,401);
 b=await post('/login',{login:'Orion',password});
 await post('/password',{current:password,password:newPw},b.token);
 await post('/pull',{},a.token,401);
 await post('/login',{login:'Orion',password},'',403);
});
await test('Unknown email receives nothing, resend invalidates the first code and expiry is enforced',async()=>{
 const size=inbox.length,unknown=await post('/forgot',{email:'none@example.org'},'',404);
 assert.equal(unknown.error,'No account has that email.');assert.equal(inbox.length,size);
 const email='changed@example.org';
 await post('/forgot',{email});
 const prev=inbox.at(-1).code;
 await post('/forgot',{email});code=inbox.at(-1).code;
 await post('/reset',{email,code:prev,password},'',400);
 now+=601000;await post('/reset',{email,code,password},'',400);
});
await test('Reset revokes every session and cannot be replayed',async()=>{
 const email='changed@example.org';
 await post('/forgot',{email});code=inbox.at(-1).code;
 await post('/reset',{email,code,password});
 await post('/reset',{email,code,password},'',400);
 await post('/pull',{},b.token,401);
 const c=await post('/login',{login:email,password});assert.ok((await post('/pull',{rev:0},c.token)).items.some(x=>x.body?.includes('Garden')));
});
await test('Mail contains both brand assets and a confirmation link, with no opt-out on passive link scans',async()=>{
 const email='changed@example.org';await post('/forgot',{email});
 const m=inbox.at(-1),html=mailBody(m);assert.equal(html.attachments.length,2);
 assert.ok(html.html.includes(m.code)&&html.html.includes(m.unsubscribe));html.attachments.forEach(f=>assert.ok(readFileSync(f.path).length));
 const link=url+new URL(m.unsubscribe).pathname;
 assert.equal((await fetch(link)).status,200);
 await post('/forgot',{email});const n=inbox.length;
 // Browsers send this Origin for the form because the page uses a no-referrer policy.
 assert.equal((await fetch(link,{method:"POST",headers:{Origin:"null"}})).status,200);
 now+=700000;assert.match((await post('/forgot',{email},'',404)).error,/turned off/);assert.equal(inbox.length,n);
});
await test('Two-step sign-in: set up, codes work once, backup codes, limits and switching off',async()=>{
 now+=700000;
 const login={login:'Orion',password},c=await post('/login',login);
 await post('/two-step/start',{current:'wrong'},c.token,403);
 const {key,uri}=await post('/two-step/start',{current:password},c.token);assert.ok(uri.includes(key));
 const bits=[...key].map(x=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x).toString(2).padStart(5,'0')).join('');
 const secret=Buffer.from(bits.match(/.{8}/g).map(x=>parseInt(x,2))),code=(d=0)=>totp(secret,Math.floor(now/30000)+d);
 await post('/login',login); // Not on before a code was confirmed.
 await post('/two-step/on',{current:password,code:'000000'},c.token,403);
 const on=await post('/two-step/on',{current:password,code:code()},c.token);assert.equal(on.codes.length,10);assert.equal(on.twoStep,true);
 const asked=await post('/login',login,'',403);assert.equal(asked.need,'code');assert.equal(asked.token,undefined);
 assert.equal((await post('/login',{...login,password:'wrong password'},'',403)).need,undefined,'a wrong password says nothing about the second step');
 await post('/login',{...login,code:code()},'',403); // Used a moment ago.
 now+=60000;const d=await post('/login',{...login,code:code()});assert.equal(d.twoStep,true);
 await post('/login',{...login,code:code()},'',403);
 await post('/login',{...login,code:on.codes[0].toLowerCase()});await post('/login',{...login,code:on.codes[0]},'',403);
 // A new password by email does not get past the second step.
 now+=700000;await post('/profile',{name:'Orion',email:'changed@example.org',enabled:true,current:password},d.token);
 await post('/forgot',{email:'changed@example.org'});await post('/reset',{email:'changed@example.org',code:inbox.at(-1).code,password});
 assert.equal((await post('/login',login,'',403)).need,'code');
 const e=await post('/login',{...login,code:code()});
 now+=60000;const next=(await post('/two-step/codes',{current:password,code:code()},e.token)).codes;
 await post('/login',{...login,code:on.codes[1]},'',403);
 now+=700000;for(let i=0;i<9;i++)await post('/login',{...login,code:'111111'},'',i<9?403:429);
 await post('/login',{...login,code:'111111'},'',403);await post('/login',{...login,code:code()},'',429);
 now+=700000;await post('/two-step/off',{current:password},e.token,403);
 await post('/two-step/off',{current:password,code:next[0]},e.token);await post('/login',login);
});
await test('Addresses can not be tried out in bulk, and the limit itself says nothing',async()=>{
 now+=90000000;let n=0;
 for(;n<30;n++){const r=await fetch(url+'/forgot',{method:'POST',body:JSON.stringify({email:'x'+n+'@example.org'}),headers:{'content-type':'application/json'}});if(r.status===429)break;assert.equal(r.status,404);}
 assert.equal(n,10);await post('/forgot',{email:'changed@example.org'},'',429);
 now+=1000000;
});
await test('A password can not be guessed from an open session, and strangers can not lock the owner out',async()=>{
 const c=await post('/login',{login:'Orion',password});let status=0;
 for(let i=0;i<21;i++){const r=await fetch(url+'/password',{method:'POST',body:JSON.stringify({current:'wrong',password}),headers:{'content-type':'application/json',Authorization:'Bearer '+c.token}});status=r.status;}
 assert.equal(status,429);await post('/pull',{},c.token);
 for(let i=0;i<13;i++)await fetch(url+'/login',{method:'POST',body:JSON.stringify({login:'Orion',password:'x'}),headers:{'content-type':'application/json'}});
 await post('/login',{login:'Orion',password},'',429);now+=700000;
});
await test("Unavailable sender reports a generic setup error and generates no mail",async()=>{
 const n=inbox.length;
 deliver.verify=async()=>{throw Error("test sender unavailable");};
 for(const email of ["test@example.org","unknown@example.org"]){
   const out=await post("/forgot",{email},"",503);
   assert.match(out.error,/email sender/);
 }
 assert.equal(inbox.length,n);
 delete deliver.verify;
});
await test('An account of an older server is cut into items once, and nothing is lost',async()=>{
 const db=new DatabaseSync(temp+'/old.db'),sign=v=>createHmac('sha256',Buffer.from(secret,'hex')).update(v).digest('hex');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,email TEXT UNIQUE,salt TEXT,pw TEXT,enabled INTEGER DEFAULT 1,rev INTEGER DEFAULT 0,vault BLOB);CREATE TABLE sessions(hash TEXT PRIMARY KEY,uid TEXT REFERENCES users(id) ON DELETE CASCADE,expiry INTEGER)");
 const iv=randomBytes(12),enc=createCipheriv('aes-256-gcm',Buffer.from(sign('vault-key-v1'),'hex'),iv);enc.setAAD(Buffer.from('u1'));
 const body=Buffer.concat([enc.update(JSON.stringify({chats:[{id:'c1',title:'Old',messages:[{role:'user',content:'kept'}]}],settings:{persona:'Brief'}})),enc.final()]);
 db.prepare("INSERT INTO users(id,name,email,rev,vault) VALUES('u1','Old','old@example.org',7,?)").run(Buffer.concat([iv,enc.getAuthTag(),body]));
 const token=randomBytes(32).toString('base64url');db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(createHash('sha256').update(token).digest('hex'),'u1',Date.now()+9e6);db.close();
 for(let i=0;i<2;i++){
  const s=createService({database:temp+'/old.db',secret,deliver,base:"https://xeroyo.example"});s.listen(0,'127.0.0.1');await once(s,'listening');
  const out=await(await fetch('http://127.0.0.1:'+s.address().port+'/pull',{method:'POST',body:'{"rev":0}',headers:{'content-type':'application/json',Authorization:'Bearer '+token}})).json();
  assert.equal(out.rev,8);assert.deepEqual(out.items.map(x=>x.id),['chat/c1','set/persona']);assert.ok(out.items[0].body.includes('kept'));
  s.closeAllConnections();s.close();await once(s,'close');
 }
});
await test('A small host checks passwords one after another and takes one big upload at a time',async()=>{
 const mails=[],s=createService({database:temp+'/small.db',secret,deliver:async m=>mails.push(m),base:"https://xeroyo.example",small:true});s.listen(0,'127.0.0.1');await once(s,'listening');
 const send=(path,data,token='')=>fetch('http://127.0.0.1:'+s.address().port+path,{method:'POST',body:JSON.stringify(data),headers:{'content-type':'application/json',Authorization:'Bearer '+token}});
 const who={email:'small@example.org',name:'Small'},pw=random();
 await send('/start',who);const me=await(await send('/signup',{...who,password:pw,code:mails[0].code})).json();
 const wrong=send('/login',{login:'Small',password:random()}),all=await Promise.all(Array.from({length:5},()=>send('/login',{login:'Small',password:pw})));
 assert.equal((await wrong).status,403);assert.deepEqual(all.map(r=>r.status),[200,200,200,200,200]);
 const put=[chat('big','Big','x'.repeat(13e6))],r=await send('/push',{rev:me.rev??0,put,drop:[]},me.token);
 assert.equal(r.status,413);assert.match((await r.json()).error,/small account server/);
 s.closeAllConnections();s.close();await once(s,'close');
});
}finally{
 server.closeAllConnections();server.close();await once(server,'close');
 const contents=readFileSync(temp+'/test.db');
 for (const v of ['a private message','not-for-server',password,newPw,a?.token||'sample'])assert.ok(!contents.includes(v));
 rmSync(temp,{recursive:true,force:true});
}
