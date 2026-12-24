import {createServer} from "node:http";
import {DatabaseSync} from "node:sqlite";
import {randomBytes,randomInt,createHash,createHmac,scrypt,timingSafeEqual,createCipheriv,createDecipheriv} from "node:crypto";
import {promisify} from "node:util";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {gmail} from "./mail.mjs";
const hash=s=>createHash("sha256").update(s).digest("hex");
const random=()=>randomBytes(32).toString("base64url");
const clean=x=>typeof x==="string"?x.trim():"";
const mail=x=>clean(x).toLowerCase();
const loginPattern=/^[a-z0-9_]{3,24}$/i;
function fail(status,message){const e=Error(message);e.status=status;throw e;}
function validEmail(s){
  if(!/^[a-z0-9_.+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(s)||s.length>254||s.includes(".."))fail(400,"Enter a valid email address.");
}
function validName(s){if(!loginPattern.test(s))fail(400,"Use 3–24 letters, numbers or underscores.");}
function validPassword(s){if(typeof s!=="string"||s.trim().length<12||s.length>256)fail(400,"Use a password with 12–256 characters.");
  if(new Set(s).size<5)fail(400,"That password is too easy to guess. Use more different characters.");}
async function key(password,salt){
  return (await promisify(scrypt)(password,salt,32,{N:131072,r:8,p:1,maxmem:160*1024*1024})).toString("base64");
}
const same=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
// A chat travels as text inside JSON, which can double its size.
const MAX=18*1024*1024,BODY=2*MAX+65536,PAGE=6*1024*1024,ITEMS=20000;
const NONE="No account has that email.";
const sentMessage="Check your email. A new code replaces the old one.";
const OLD="This server needs a newer version of Xeroyo. Update the app, then sign in again. Your chats are safe.";
// What the app saves: chats, settings and the data of its features. Everything else is refused.
const itemId=/^(?:chat\/[\w-]{1,100}|(?:set|data)\/[A-Za-z][\w.-]{0,59})$/;
const reserved=/\/(?:constructor|prototype|__proto__)$/;
const isObject=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
function tooDeep(value,max=40){
  let level=[value];
  for(let depth=0;level.length;depth++){
    if(depth>max)return true;
    level=level.flatMap(v=>v&&typeof v==="object"?Object.values(v).filter(x=>x&&typeof x==="object"):[]);
  }
  return false;
}
export function checkItem(id,body){
  if(typeof id!=="string"||!itemId.test(id)||reserved.test(id))fail(400,"Unexpected item name.");
  if(body===undefined)return;
  if(typeof body!=="string")fail(400,"Unexpected item format.");
  const size=Buffer.byteLength(body),kind=id.slice(0,id.indexOf("/"));
  if(kind==="set"&&size>40000)fail(413,"That setting is too long to sync.");
  if(kind==="data"&&size>8*1024*1024)fail(413,"One of the saved lists is over its 8 MB sync limit.");
  if(size>MAX)fail(413,"One chat is over the 18 MB sync limit. It stays on this device. Export a backup to keep a copy.");
  let v;
  try{v=JSON.parse(body);}catch{fail(400,"Unexpected item format.");}
  if(tooDeep(v))fail(400,"Unexpected item format.");
  if(kind==="set"&&!["string","number","boolean"].includes(typeof v)&&!(v===null))fail(400,"Unexpected setting format.");
  if(kind==="chat"&&!(isObject(v)&&"chat/"+v.id===id&&typeof v.title==="string"&&v.title.length<=1000&&Array.isArray(v.messages)&&v.messages.length<=20000&&
    v.messages.every(m=>isObject(m)&&["user","assistant"].includes(m.role)&&typeof m.content==="string")))fail(400,"Unexpected conversation format.");
}
// RFC 6238: a code of six digits every 30 seconds, as in every authenticator app.
const B32="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes){
  let bits=0,n=0,out="";
  for(const b of bytes){n=n<<8|b;bits+=8;while(bits>=5){out+=B32[n>>>(bits-=5)&31];}n&=255;}
  return bits?out+B32[n<<(5-bits)&31]:out;
}
export function totp(secret,step){
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
  const mac=createHmac("sha1",secret).update(counter).digest(),at=mac[19]&15;
  return String((mac.readUInt32BE(at)&0x7fffffff)%1000000).padStart(6,"0");
}
// People at one address share a limit. For IPv6 that is the /64 network, because one home owns all of it.
export function network(ip){
  ip=String(ip||"").replace(/^::ffff:(?=\d+\.)/i,"");
  if(!ip.includes(":"))return ip;
  const [head,tail]=ip.toLowerCase().split("%")[0].split("::"),left=head?head.split(":"):[],right=tail?tail.split(":"):[];
  const all=tail===undefined?left:[...left,...Array(Math.max(0,8-left.length-right.length)).fill("0"),...right];
  return all.slice(0,4).map(x=>parseInt(x,16)||0).map(x=>x.toString(16)).join(":");
}
export function createService({database,secret,deliver,base,extraOrigins=[],now=Date.now,quota=200*1024*1024,small=false}){
 if(!/^[a-f0-9]{64}$/i.test(secret||""))throw Error("Set XEROYO_KEY to a persistent random 32-byte hex secret.");
 const db=new DatabaseSync(database);
 db.exec("PRAGMA foreign_keys=on; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;");
 db.exec([
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,email TEXT UNIQUE,salt TEXT,pw TEXT,enabled INTEGER DEFAULT 1,rev INTEGER DEFAULT 0,vault BLOB)",
  "CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid TEXT REFERENCES users(id) ON DELETE CASCADE,expiry INTEGER)",
  "CREATE TABLE IF NOT EXISTS codes(addr TEXT,kind TEXT,owner TEXT,digest TEXT,expires INTEGER,attempts INTEGER,PRIMARY KEY(addr,kind))",
  "CREATE TABLE IF NOT EXISTS opts(hash TEXT PRIMARY KEY,uid TEXT,expires INTEGER)",
  "CREATE TABLE IF NOT EXISTS limits(id TEXT PRIMARY KEY,n INTEGER,expires INTEGER)",
  "CREATE INDEX IF NOT EXISTS limits_age ON limits(expires)",
  // One row for each chat, setting and list. body is encrypted, and NULL once the item was deleted.
  "CREATE TABLE IF NOT EXISTS items(uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,id TEXT NOT NULL,rev INTEGER NOT NULL,body BLOB,PRIMARY KEY(uid,id))",
  "CREATE INDEX IF NOT EXISTS items_rev ON items(uid,rev)",
  "CREATE TABLE IF NOT EXISTS spare(uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,digest TEXT NOT NULL,PRIMARY KEY(uid,digest))"
 ].join(";"));
 const columns=new Set(db.prepare("PRAGMA table_info(users)").all().map(c=>c.name));
 for(const [name,type] of [["used","INTEGER DEFAULT 0"],["floor","INTEGER DEFAULT 0"],["totp","BLOB"],["totp_new","BLOB"],["totp_step","INTEGER DEFAULT 0"]])
   if(!columns.has(name))db.exec("ALTER TABLE users ADD COLUMN "+name+" "+type);
 const statements=new Map();
 const prepare=q=>{let s=statements.get(q);if(!s)statements.set(q,s=db.prepare(q));return s;};
 const one=(q,...v)=>prepare(q).get(...v),run=(q,...v)=>prepare(q).run(...v),all=(q,...v)=>prepare(q).all(...v);
 function together(task){
   db.exec("BEGIN IMMEDIATE");
   try{const out=task();db.exec("COMMIT");return out;}catch(e){db.exec("ROLLBACK");throw e;}
 }
 const FULL="This account has reached its "+Math.round(quota/1048576)+" MB sync limit. Export a backup, then delete older chats with pictures.";
 const sign=value=>createHmac("sha256",Buffer.from(secret,"hex")).update(value).digest("hex");
 const vaultKey=Buffer.from(sign("vault-key-v1"),"hex");
 function lock(label,data){
   const iv=randomBytes(12),enc=createCipheriv("aes-256-gcm",vaultKey,iv);
   enc.setAAD(Buffer.from(label));
   const encrypted=Buffer.concat([enc.update(data),enc.final()]);
   return Buffer.concat([iv,enc.getAuthTag(),encrypted]);
 }
 function unlock(label,box){
   const b=Buffer.from(box),d=createDecipheriv("aes-256-gcm",vaultKey,b.subarray(0,12));
   d.setAAD(Buffer.from(label));d.setAuthTag(b.subarray(12,28));
   return Buffer.concat([d.update(b.subarray(28)),d.final()]);
 }
 const itemLabel=(uid,id)=>uid+"|"+id;
 // Servers before 3.3 kept an account in one piece. Cut it into items once.
 for(const {id:uid,rev} of all("SELECT id,rev FROM users WHERE vault IS NOT NULL")){
   const old=JSON.parse(unlock(uid,one("SELECT vault FROM users WHERE id=?",uid).vault)),list=new Map();
   for(const c of old.chats||[])list.set("chat/"+c.id,c);
   for(const [k,v] of Object.entries(old.settings||{}))list.set("set/"+k,v);
   together(()=>{
     let used=0;
     for(const [id,v] of list){
       const text=Buffer.from(JSON.stringify(v));
       used+=text.length;run("INSERT OR REPLACE INTO items VALUES(?,?,?,?)",uid,id,rev+1,lock(itemLabel(uid,id),text));
     }
     run("UPDATE users SET vault=NULL,rev=?,used=? WHERE id=?",rev+1,used,uid);
   });
 }
 const user=id=>one("SELECT * FROM users WHERE id=?",id);
 function info(u){return {name:u.name,email:u.email,enabled:!!u.enabled,twoStep:!!u.totp,rev:u.rev};}
 // The key with which a device can open its own encrypted copy of this account after a sign-in.
 const copyKey=uid=>createHmac("sha256",vaultKey).update("device-copy|"+uid).digest("base64");
 function limit(k,n,period){
   const id=sign(k),t=now();
   run("DELETE FROM limits WHERE expires<=?",t);
   run("INSERT INTO limits VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET n=n+1",id,t+period);
   if(one("SELECT n FROM limits WHERE id=?",id).n>n)fail(429,"Too many account attempts. Please try again later.");
 }
 // How many addresses one network, and everybody together, may try out. The answer tells whether an account exists,
 // so without this a list of addresses could be checked against the server.
 function lookup(ip){
   limit("lookup:"+ip,10,900000);limit("lookups:"+ip,40,86400000);
   try{limit("lookup-all",300,3600000);}catch{return false;}
   return true;
 }
 function purge(){
   const t=now();
   for(const table of ["codes","opts"])run("DELETE FROM "+table+" WHERE expires<=?",t);
   run("DELETE FROM sessions WHERE expiry<=?",t);
 }
 function session(u){
   const token=random();run("INSERT INTO sessions VALUES(?,?,?)",hash(token),u.id,now()+30*86400000);
   return {...info(u),token,id:hash("account|"+u.id).slice(0,40),seal:copyKey(u.id)};
 }
 function clearCodes(u){
   run("DELETE FROM codes WHERE addr=? OR owner=?",u.email,u.id);
   run("DELETE FROM opts WHERE uid=?",u.id);
 }
 function issue(email,kind,owner){
   const code=String(randomInt(100000000)).padStart(8,"0");
   const digest=sign([email,kind,owner,code].join("|"));
   run("INSERT OR REPLACE INTO codes VALUES(?,?,?,?,?,0)",email,kind,owner,digest,now()+600000);
   let unsubscribe;
   if(kind==="reset"){
     const id=random();
     run("INSERT INTO opts VALUES(?,?,?)",hash(id),owner,now()+7*86400000);
     unsubscribe=base+"/unsubscribe/"+id;
   }
   setImmediate(async()=>{try{await deliver({email,kind,code,unsubscribe});}
   catch{readyUntil=0;run("DELETE FROM codes WHERE digest=?",digest);console.warn("Mail delivery failed. Inspect server mail configuration.");}});
 }
 function check(email,kind,owner,code,consume=true){
   const row=one("SELECT * FROM codes WHERE addr=? AND kind=?",email,kind);
   if(!row||row.owner!==owner||row.expires<=now()||row.attempts>=5)fail(400,"Invalid or expired code. Request a new one.");
   if(!/^\d{8}$/.test(clean(code))||!same(row.digest,sign([email,kind,owner,code].join("|")))){
     run("UPDATE codes SET attempts=attempts+1 WHERE addr=? AND kind=?",email,kind);
     fail(400,"Invalid or expired code. Request a new one.");
   }
   if(consume)run("DELETE FROM codes WHERE addr=? AND kind=?",email,kind);
 }
 function auth(req){
   const token=req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1];
   const id=token&&one("SELECT uid FROM sessions WHERE hash=? AND expiry>?",hash(token),now())?.uid;
   if(!id)fail(401,"Sign in again to reconnect.");
   // A device in regular use stays signed in; one that is unused for 30 days is signed out.
   run("UPDATE sessions SET expiry=? WHERE hash=? AND expiry<?",now()+30*86400000,hash(token),now()+29*86400000);
   return {u:user(id),token};
 }
 let busy=0,turn=Promise.resolve();
 async function passwordKey(pw,salt){
   // One check needs 128 MB. A small host does them one after another, the others wait their turn.
   if(busy>=(small?8:3))fail(503,"The account server is busy. Retry in a moment.");
   busy++;
   try{
     if(!small)return await key(pw,salt);
     const mine=turn.then(()=>key(pw,salt));turn=mine.catch(()=>{});
     return await mine;
   }finally{busy--;}
 }
 async function verify(u,p){
   if(typeof p!=="string"||p.length>256)fail(400,"Enter your password.");
   const k=await passwordKey(p,u?.salt||random());
   if(!u||!same(k,u.pw)||user(u.id)?.pw!==u.pw)fail(403,"Check your username or email and password.");
 }
 // Someone at an unlocked device must not be able to guess the password there.
 async function confirm(u,p){limit("confirm:"+u.id,20,600000);await verify(u,p);}
 function need(message){const e=Error(message);e.status=403;e.need="code";throw e;}
 // The second step: a code from the authenticator app, which works once, or one of the backup codes.
 function second(u,given,column="totp"){
   const code=clean(given).toUpperCase().replace(/[\s-]/g,"");
   if(!code)need("Enter the code from your authenticator app.");
   limit("second:"+u.id,10,600000);limit("seconds:"+u.id,60,86400000);
   if(/^\d{6}$/.test(code)){
     const secret=unlock(u.id+"|totp",u[column]),step=Math.floor(now()/30000);
     for(const at of [step,step-1,step+1])if(at>user(u.id).totp_step&&same(code,totp(secret,at))){
       run("UPDATE users SET totp_step=? WHERE id=?",at,u.id);return;
     }
   }else if(column==="totp"&&/^[A-Z2-7]{10}$/.test(code)&&run("DELETE FROM spare WHERE uid=? AND digest=?",u.id,sign("spare|"+u.id+"|"+code)).changes)return;
   need("That code is not right or was already used. Try the newest one.");
 }
 function spareCodes(u){
   const codes=Array.from({length:10},()=>base32(randomBytes(7)).slice(0,10));
   run("DELETE FROM spare WHERE uid=?",u.id);
   for(const c of codes)run("INSERT INTO spare VALUES(?,?)",u.id,sign("spare|"+u.id+"|"+c));
   return codes.map(c=>c.slice(0,5)+"-"+c.slice(5));
 }
 // Check the transport before address lookup so a broken sender produces
 // the same actionable response for existing and unknown addresses.
 let readyUntil=0,checking;
 async function checkSender(){
   mailReady();
   if(!deliver.verify||now()<readyUntil)return;
   checking ||= Promise.resolve().then(()=>deliver.verify()).then(()=>{readyUntil=now()+60000;}).finally(()=>{checking=null;});
   try{await checking;}catch{fail(503,"The server cannot connect to its email sender. Please contact the server owner.");}
 }
 function mailReady(){if(!deliver)fail(503,"Recovery email is not connected on this server yet.");}
 async function handle(req,path,data,ip){
   const email=mail(data.email), name=clean(data.name), pw=data.password;
   if(path==="/health")return {service:"xeroyo",version:2,mail:!!deliver};
   if(path==="/poll"||path==="/sync")fail(426,OLD);
   if(["/signup","/start","/login","/reset","/forgot","/change-email","/password","/profile"].includes(path)||path.startsWith("/two-step/")){
     purge();limit("auth:"+ip,45,60000);
   }
   if(path==="/start"||path==="/forgot"){
     validEmail(email);mailReady();
     limit("code:"+email,5,600000);limit("codes:"+email,30,86400000);limit("mailer:"+ip,20,600000);
     const tell=lookup(ip); // Counted before the search, so that reaching the limit says nothing either.
     await checkSender();
     const found=one("SELECT id,enabled FROM users WHERE email=?",email);
     if(path==="/start"){
       validName(name);
       if(found||one("SELECT id FROM users WHERE name=?",name))fail(409,"That username or email is unavailable. Try signing in.");
       issue(email,"signup",name.toLowerCase());
       return {ok:true};
     }
     if(found?.enabled)issue(email,"reset",found.id);
     // Too many addresses were tried on this server lately: stop telling.
     if(!tell)return {message:"If an account has that email, a code will arrive shortly."};
     if(found?.enabled)return {message:sentMessage};
     fail(404,found?"Recovery emails are turned off for that account. Sign in and turn them on in Account.":NONE);
   }
   if(path==="/signup"){
     validName(name);validEmail(email);validPassword(pw);mailReady();
     const owner=name.toLowerCase();
     check(email,"signup",owner,data.code,false);
     const salt=random(),pwHash=await passwordKey(pw,salt),id=random();
     check(email,"signup",owner,data.code);
     if(!run("INSERT OR IGNORE INTO users(id,name,email,salt,pw) VALUES(?,?,?,?,?)",id,name,email,salt,pwHash).changes)
       fail(409,"That username or email is unavailable.");
     return session(user(id));
   }
   if(path==="/login"){
     const id=mail(data.login);
     // A stranger who fails on purpose must not lock the owner out, so most of the limit belongs to one network.
     limit("login:"+id+"|"+ip,12,600000);limit("login:"+id,100,600000);
     const found=one("SELECT * FROM users WHERE name=? OR email=?",id,id);
     await verify(found,pw);
     if(found.totp)second(found,data.code);
     return session(user(found.id));
   }
   if(path==="/reset"){
     validEmail(email);validPassword(pw);
     const u=one("SELECT * FROM users WHERE email=? AND enabled=1",email);
     check(email,"reset",u?.id||"",data.code,false);
     const salt=random(),k=await passwordKey(pw,salt);
     check(email,"reset",u.id,data.code);
     run("UPDATE users SET salt=?,pw=?,rev=rev+1 WHERE id=?",salt,k,u.id);
     run("DELETE FROM sessions WHERE uid=?",u.id);clearCodes(u);
     return {ok:true};
   }
   const {u,token}=auth(req);
   if(path==="/logout"){run("DELETE FROM sessions WHERE hash=?",hash(token));return {ok:true};}
   if(path==="/pull"){
     let from=Number.isSafeInteger(data.rev)?data.rev:0;
     if(from===u.rev)return {rev:u.rev};
     // Ahead of this server (it was restored from a backup), or behind what it still remembers: send everything.
     const full=from>u.rev||from>0&&from<u.floor&&data.next!==true;
     if(full)from=0;
     const items=[];let size=0,rev=u.rev,more=false,last=0;
     // Pages end between two saves, never in the middle of one.
     for(const x of prepare("SELECT id,rev,body FROM items WHERE uid=? AND rev>? ORDER BY rev").iterate(u.id,from)){
       if(size>PAGE&&x.rev!==last){more=true;rev=last;break;}
       last=x.rev;size+=x.body?.length||40;
       if(x.body||from)items.push({id:x.id,body:x.body?unlock(itemLabel(u.id,x.id),x.body).toString("utf8"):null});
     }
     return {...info(u),rev,items,...(more?{more}:{}),...(full?{full}:{})};
   }
   if(path==="/push"){
     if(data.rev!==u.rev)return {conflict:true,rev:u.rev};
     const put=data.put??[],drop=data.drop??[];
     if(!Array.isArray(put)||!Array.isArray(drop)||put.length+drop.length>5000)fail(400,"Unexpected changes.");
     for(const x of put)checkItem(x?.id,x?.body??null);
     for(const id of drop)checkItem(id);
     const sealed=put.map(x=>[x.id,lock(itemLabel(u.id,x.id),Buffer.from(x.body))]);
     return together(()=>{
       const fresh=user(u.id),rev=fresh.rev+1;let used=fresh.used;
       if(fresh.rev!==data.rev)return {conflict:true,rev:fresh.rev};
       if(!put.length&&!drop.length)return {rev:fresh.rev};
       const size=id=>one("SELECT length(body) n FROM items WHERE uid=? AND id=?",u.id,id)?.n||0;
       for(const [id,body] of sealed){used+=body.length-size(id);run("INSERT OR REPLACE INTO items VALUES(?,?,?,?)",u.id,id,rev,body);}
       for(const id of drop){used-=size(id);run("UPDATE items SET body=NULL,rev=? WHERE uid=? AND id=?",rev,u.id,id);}
       if(put.length&&used>quota&&used>fresh.used)fail(413,FULL);
       const {n}=one("SELECT count(*) n FROM items WHERE uid=?",u.id);
       let floor=fresh.floor;
       if(n>ITEMS){
         // Forget the oldest deletions. A device that has not been here since then compares everything.
         floor=one("SELECT max(rev) m FROM items WHERE uid=? AND body IS NULL",u.id).m||floor;
         run("DELETE FROM items WHERE uid=? AND body IS NULL",u.id);
         if(one("SELECT count(*) n FROM items WHERE uid=?",u.id).n>ITEMS)fail(413,"This account has too many chats to sync. Delete some older ones.");
       }
       run("UPDATE users SET rev=?,used=?,floor=? WHERE id=?",rev,used,floor,u.id);
       return {rev};
     });
   }
   if(path.startsWith("/two-step/")){
     await confirm(u,data.current);
     const fresh=auth(req).u;
     if(path==="/two-step/start"){
       if(fresh.totp)fail(409,"Two-step sign-in is already on.");
       const secret=randomBytes(20);
       run("UPDATE users SET totp_new=? WHERE id=?",lock(u.id+"|totp",secret),u.id);
       const key=base32(secret);
       return {key,uri:"otpauth://totp/Xeroyo:"+encodeURIComponent(fresh.name)+"?secret="+key+"&issuer=Xeroyo"};
     }
     if(path==="/two-step/on"){
       if(!fresh.totp_new)fail(400,"Start again to get a new key.");
       second(fresh,data.code,"totp_new");
       return together(()=>{
         run("UPDATE users SET totp=totp_new,totp_new=NULL,rev=rev+1 WHERE id=?",u.id);
         run("DELETE FROM sessions WHERE uid=? AND hash<>?",u.id,hash(token));
         return {...info(user(u.id)),codes:spareCodes(u)};
       });
     }
     if(!fresh.totp)fail(409,"Two-step sign-in is off.");
     if(path==="/two-step/off"){
       second(fresh,data.code);
       run("UPDATE users SET totp=NULL,totp_new=NULL,rev=rev+1 WHERE id=?",u.id);run("DELETE FROM spare WHERE uid=?",u.id);
       return info(user(u.id));
     }
     if(path==="/two-step/codes"){second(fresh,data.code);return {codes:spareCodes(u)};}
   }
   if(path==="/password"){
     validPassword(pw);await confirm(u,data.current);
     const salt=random(),k=await passwordKey(pw,salt);
     if(user(u.id).pw!==u.pw)fail(409,"Your password changed elsewhere. Sign in again.");
     auth(req);run("UPDATE users SET salt=?,pw=?,rev=rev+1 WHERE id=?",salt,k,u.id);
     run("DELETE FROM sessions WHERE uid=? AND hash<>?",u.id,hash(token));clearCodes(u);return {ok:true,seal:copyKey(u.id)};
   }
   if(path==="/change-email"||path==="/profile"){
     validName(name);validEmail(email);
     await confirm(u,data.current);lookup(ip);
     const fresh=auth(req).u;
     if(fresh.rev!==u.rev)fail(409,"Your profile changed. Please try again.");
     if(one("SELECT id FROM users WHERE (email=? OR name=?) AND id<>?",email,name,u.id))fail(409,"That username or email is unavailable.");
     if(email!==u.email){
       mailReady();
       if(path==="/change-email"){limit("code:"+email,5,600000);limit("codes:"+email,30,86400000);await checkSender();issue(email,"change",u.id);return {ok:true};}
       check(email,"change",u.id,data.code);
     }
     clearCodes(u);
     run("UPDATE users SET email=?,name=?,enabled=?,rev=rev+1 WHERE id=?",email,name,data.enabled===false?0:1,u.id);
     if(email!==u.email)run("DELETE FROM sessions WHERE uid=? AND hash<>?",u.id,hash(token));
     return info(user(u.id));
   }
   fail(404,"Unknown request.");
 }
 const origins=new Set(["app://xeroyo","capacitor://localhost",base,...extraOrigins]);
 const large=[]; // Who is sending something big right now.
 const server=createServer({maxHeaderSize:8192},async(req,res)=>{
   res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer");
   res.setHeader("Strict-Transport-Security","max-age=31536000");res.setHeader("X-Frame-Options","DENY");
   res.setHeader("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'unsafe-inline'");
   let counted="",slow=0;
   const respond=(code,data)=>{res.writeHead(code,{"Content-Type":"application/json"});res.end(JSON.stringify(data));};
   try{
     const o=req.headers.origin;
     const opt=req.url.match(/^\/unsubscribe\/([\w-]{43})$/);
     // Browsers send "Origin: null" for this page's form because of its no-referrer
     // policy. The single-use secret in the link authorizes the request instead.
     if(o&&!opt&&!origins.has(o))fail(403,"Unrecognized app origin.");
     if(o&&!opt){res.setHeader("Access-Control-Allow-Origin",o);res.setHeader("Vary","Origin");}
     res.setHeader("Access-Control-Allow-Headers","content-type, authorization");
     res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
     if(req.method==="OPTIONS"){res.writeHead(204);res.end();return;}
     if(opt){
       const r=one("SELECT uid FROM opts WHERE hash=? AND expires>?",hash(opt[1]),now());
       if(!r)fail(400,"This email preference link has expired.");
       const done=req.method==="POST";
       if(done){run("UPDATE users SET enabled=0, rev=rev+1 WHERE id=?",r.uid);clearCodes(user(r.uid));}
       res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
       return res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><title>Xeroyo account</title><main style="font:17px/1.5 system-ui;max-width:390px;margin:10vh auto;padding:22px"><h1>Xeroyo</h1>'+(done?'Recovery emails are off. You can turn them back on in Account.':'If you stop recovery emails, you can’t reset your password by email until you turn them back on in your account.<form method="post"><button style="margin-top:20px;padding:12px">Stop recovery emails</button></form>')+'</main>');
     }
     if(req.method!=="POST"||!req.headers["content-type"]?.startsWith("application/json"))fail(400,"Use JSON requests.");
     const big=req.url==="/push",max=big?(small?BODY/5:BODY):16384;
     // Only someone who is signed in may send a lot, and only a few at once, so strangers can't fill the memory.
     if(big){const {id}=auth(req).u;if(large.length>=(small?1:6)||large.filter(x=>x===id).length>=3)fail(503,"The account server is busy. Retry in a moment.");large.push(counted=id);}
     const tooBig=small&&big?"That chat is too big for this small account server. It stays on this device. Export a backup to keep a copy.":"Request too large.";
     if(+req.headers["content-length"]>max)fail(413,tooBig);
     // A big chat may take minutes on a slow connection. Everything else is small.
     slow=setTimeout(()=>req.destroy(),big?600000:20000);
     let size=0;const chunks=[];
     for await(const part of req){size+=part.length;if(size>max)fail(413,tooBig);chunks.push(part);}
     clearTimeout(slow);
     let data;
     try{data=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{fail(400,"Invalid request.");}
     if(!data||Array.isArray(data)||typeof data!=="object")fail(400,"Invalid request.");
     const ip=network(process.env.TRUST_EDGE==="1"?(req.headers["x-real-ip"]||req.socket.remoteAddress):req.socket.remoteAddress);
     respond(200,await handle(req,req.url,data,ip));
   } catch(e){
     if(!e.status)console.error("Request failed:",e.code||e.name); // Never the message: it can contain what someone sent.
     if(res.headersSent)return res.destroy();
     if(!req.complete){res.setHeader("Connection","close");} // The rest of a refused body is not read.
     respond(e.status||500,{error:e.status?e.message:"Account service unavailable.",...(e.need?{need:e.need}:{})});
   }finally{clearTimeout(slow);if(counted)large.splice(large.indexOf(counted),1);}
 });
 server.on("close",()=>db.close());
 server.requestTimeout=620000;server.headersTimeout=15000;server.maxConnections=2000;
 // For the owner of the server: someone lost both the authenticator and the backup codes.
 server.twoStepOff=login=>{
   const u=one("SELECT * FROM users WHERE name=? OR email=?",mail(login),mail(login));
   if(!u)return false;
   run("UPDATE users SET totp=NULL,totp_new=NULL,rev=rev+1 WHERE id=?",u.id);run("DELETE FROM spare WHERE uid=?",u.id);run("DELETE FROM sessions WHERE uid=?",u.id);
   return true;
 };
 return server;
}
export function main(host="127.0.0.1"){
 const env=process.env,base=(env.PUBLIC_URL||"").replace(/\/$/,"");
 if(!/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/i.test(base))throw Error("Set PUBLIC_URL to your HTTPS server origin.");
 const deliver=gmail(env.MAIL_USER,env.MAIL_APP_PASSWORD);
 if(!deliver)throw Error("Connect an authorized mail account using server environment secrets.");
 const srv=createService({database:env.XEROYO_DB||"xeroyo.db",secret:env.XEROYO_KEY,deliver,base,quota:(Number(env.XEROYO_QUOTA_MB)||200)*1024*1024,small:env.XEROYO_SMALL==="1"});
 if(process.argv[2]==="two-step-off"){
   console.log(srv.twoStepOff(process.argv[3])?"Two-step sign-in is off for that account. All of its devices were signed out.":"No such account.");
   process.exit();
 }
 srv.listen(Number(env.PORT||8080),env.HOST||host,()=>console.log("Xeroyo sync server ready."));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main();
