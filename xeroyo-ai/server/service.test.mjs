import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createService} from './server.mjs';
import {mailBody} from './mail.mjs';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
const temp=mkdtempSync(tmpdir()+'/sync-');
let now=Date.now();const inbox=[];
const deliver=async m=>inbox.push(m);
const server=createService({database:temp+'/test.db',secret:randomBytes(32).toString('hex'),deliver,base:"https://xeroyo.example",now:()=>now});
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
await test('Username and email sessions share a revision while untrusted secrets stay out of synced preferences',async()=>{
 b=await post('/login',{login:email,password},'',200,'capacitor://localhost');
 const state={chats:[{id:'a',messages:[{role:'user',content:'a private message'}],title:'Garden'}],settings:{onlineKey:'not-for-server',persona:'Short'}};
 const j=await post('/sync',{state,rev:a.rev},a.token);assert.equal(j.rev,1);
 const other=await post('/poll',{rev:b.rev},b.token);assert.equal(other.state.chats[0].title,'Garden');assert.equal(other.state.settings.onlineKey,undefined);
 assert.equal((await post('/sync',{rev:0,state:{chats:[]}},b.token)).conflict,true);
 await post('/poll',{},'',401);
});
await test('Account changes require the current password and confirmation of the new address',async()=>{
 const edit={current:password,name:'Orion',email:'changed@example.org'};
 await post('/profile',{...edit,current:'x'},a.token,403);
 await post('/profile',edit,a.token,400);
 await post('/change-email',edit,a.token);
 await post('/profile',{...edit,code:inbox.at(-1).code},a.token);
 await post('/poll',{},b.token,401);
 b=await post('/login',{login:'Orion',password});
 await post('/password',{current:password,password:newPw},b.token);
 await post('/poll',{},a.token,401);
 await post('/login',{login:'Orion',password},'',403);
});
await test('Unknown email receives nothing, resend invalidates the first code and expiry is enforced',async()=>{
 const size=inbox.length,unknown=await post('/forgot',{email:'none@example.org'});
 assert.equal(inbox.length,size);
 const email='changed@example.org';
 const found=await post('/forgot',{email});assert.equal(unknown.message,found.message);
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
 await post('/poll',{},b.token,401);
 const c=await post('/login',{login:email,password});assert.equal(c.state.chats[0].title,'Garden');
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
 await post('/forgot',{email});assert.equal(inbox.length,n);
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
}finally{
 server.close();await once(server,'close');
 const contents=readFileSync(temp+'/test.db');
 for (const v of ['a private message','not-for-server',password,newPw,a?.token||'sample'])assert.ok(!contents.includes(v));
 rmSync(temp,{recursive:true,force:true});
}
