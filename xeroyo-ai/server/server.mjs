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
function validPassword(s){if(typeof s!=="string"||s.trim().length<12||s.length>256)fail(400,"Use a password with 12–256 characters.");}
async function key(password,salt){
  return (await promisify(scrypt)(password,salt,32,{N:131072,r:8,p:1,maxmem:160*1024*1024})).toString("base64");
}
const same=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const namesOnly=/^[\w-]{1,100}$/;
const MAX=18*1024*1024;
const resultMessage="If the account exists and recovery email is on, a code will arrive shortly.";
export function createService({database,secret,deliver,base,extraOrigins=[],now=Date.now}){
 if(!/^[a-f0-9]{64}$/i.test(secret||""))throw Error("Set XEROYO_KEY to a persistent random 32-byte hex secret.");
 const db=new DatabaseSync(database);
 db.exec("PRAGMA foreign_keys=on; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;");
 db.exec([
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,email TEXT UNIQUE,salt TEXT,pw TEXT,enabled INTEGER DEFAULT 1,rev INTEGER DEFAULT 0,vault BLOB)",
  "CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid TEXT REFERENCES users(id) ON DELETE CASCADE,expiry INTEGER)",
  "CREATE TABLE IF NOT EXISTS codes(addr TEXT,kind TEXT,owner TEXT,digest TEXT,expires INTEGER,attempts INTEGER,PRIMARY KEY(addr,kind))",
  "CREATE TABLE IF NOT EXISTS opts(hash TEXT PRIMARY KEY,uid TEXT,expires INTEGER)",
  "CREATE TABLE IF NOT EXISTS limits(id TEXT PRIMARY KEY,n INTEGER,expires INTEGER)"
 ].join(";"));
 const one=(q,...v)=>db.prepare(q).get(...v),run=(q,...v)=>db.prepare(q).run(...v);
 const FULL="This account is over its 18 MB sync limit. Export a backup, then delete older chats with pictures.";
 const sign=value=>createHmac("sha256",Buffer.from(secret,"hex")).update(value).digest("hex");
 const vaultKey=Buffer.from(sign("vault-key-v1"),"hex");
 function seal(uid,data){
   const iv=randomBytes(12),enc=createCipheriv("aes-256-gcm",vaultKey,iv);
   enc.setAAD(Buffer.from(uid));const raw=Buffer.from(JSON.stringify(data));
   if(raw.length>MAX)fail(413,FULL);
   const encrypted=Buffer.concat([enc.update(raw),enc.final()]);
   return Buffer.concat([iv,enc.getAuthTag(),encrypted]);
 }
 function read(u){
   if(!u.vault)return {chats:[],settings:{}};
   const b=Buffer.from(u.vault),d=createDecipheriv("aes-256-gcm",vaultKey,b.subarray(0,12));
   d.setAAD(Buffer.from(u.id));d.setAuthTag(b.subarray(12,28));
   return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]));
 }
 const user=id=>one("SELECT * FROM users WHERE id=?",id);
 function info(u,withData=true){
   return {name:u.name,email:u.email,enabled:!!u.enabled,rev:u.rev,...(withData?{state:read(u)}:{})};
 }
 function limit(k,n,period){
   const id=sign(k),t=now();
   run("DELETE FROM limits WHERE expires<=?",t);
   run("INSERT INTO limits VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET n=n+1",id,t+period);
   if(one("SELECT n FROM limits WHERE id=?",id).n>n)fail(429,"Too many account attempts. Please try again later.");
 }
 function purge(){
   const t=now();
   for(const table of ["codes","opts"])run("DELETE FROM "+table+" WHERE expires<=?",t);
   run("DELETE FROM sessions WHERE expiry<=?",t);
 }
 function session(u){
   const token=random();run("INSERT INTO sessions VALUES(?,?,?)",hash(token),u.id,now()+30*86400000);
   return {...info(u),token};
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
 let busy=0;
 async function passwordKey(pw,salt){
   if(busy>=3)fail(503,"The account server is busy. Retry in a moment.");
   busy++;try{return await key(pw,salt);}finally{busy--;}
 }
 async function verify(u,p){
   if(typeof p!=="string"||p.length>256)fail(400,"Enter your password.");
   const k=await passwordKey(p,u?.salt||random());
   if(!u||!same(k,u.pw)||user(u.id)?.pw!==u.pw)fail(403,"Check your username or email and password.");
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
   if(path==="/health")return {service:"xeroyo",version:1,mail:!!deliver};
   if(["/signup","/start","/login","/reset","/forgot","/change-email","/password","/profile"].includes(path)){
     purge();limit("auth:"+ip,45,60000);
   }
   if(path==="/start"||path==="/forgot"){
     validEmail(email);mailReady();
     limit("code:"+email,5,600000);limit("mailer:"+ip,20,600000);
     await checkSender();
     const found=one("SELECT id,enabled FROM users WHERE email=?",email);
     if(path==="/start"){
       validName(name);
       if(found||one("SELECT id FROM users WHERE name=?",name))fail(409,"That username or email is unavailable. Try signing in.");
       issue(email,"signup",name.toLowerCase());
       return {ok:true};
     }
     if(found?.enabled)issue(email,"reset",found.id);
     return {message:resultMessage};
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
     limit("login:"+id,12,600000);
     const found=one("SELECT * FROM users WHERE name=? OR email=?",id,id);
     await verify(found,pw);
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
   if(path==="/poll")return data.rev===u.rev?{rev:u.rev}:info(u);
   if(path==="/sync"){
     if(data.rev!==u.rev)return {conflict:true,...info(u)};
     const s=data.state;
     if(!s||!Array.isArray(s.chats)||s.chats.length>4000||!s.chats.every(c=>c&&namesOnly.test(c.id)&&typeof c.title==="string"&&Array.isArray(c.messages)&&c.messages.every(m=>m&&["user","assistant"].includes(m.role)&&typeof m.content==="string")))fail(400,"Unexpected conversation format.");
     const safe={chats:s.chats,settings:{}};
     for(const k of ["persona","imageSize"])if(typeof s.settings?.[k]==="string")safe.settings[k]=s.settings[k].slice(0,4500);
     run("UPDATE users SET vault=?,rev=rev+1 WHERE id=?",seal(u.id,safe),u.id);
     return {rev:u.rev+1};
   }
   if(path==="/password"){
     validPassword(pw);await verify(u,data.current);
     const salt=random(),k=await passwordKey(pw,salt);
     if(user(u.id).pw!==u.pw)fail(409,"Your password changed elsewhere. Sign in again.");
     auth(req);run("UPDATE users SET salt=?,pw=?,rev=rev+1 WHERE id=?",salt,k,u.id);
     run("DELETE FROM sessions WHERE uid=? AND hash<>?",u.id,hash(token));clearCodes(u);return {ok:true};
   }
   if(path==="/change-email"||path==="/profile"){
     validName(name);validEmail(email);
     await verify(u,data.current);
     const fresh=auth(req).u;
     if(fresh.rev!==u.rev)fail(409,"Your profile changed. Please try again.");
     if(one("SELECT id FROM users WHERE (email=? OR name=?) AND id<>?",email,name,u.id))fail(409,"That username or email is unavailable.");
     if(email!==u.email){
       mailReady();
       if(path==="/change-email"){limit("code:"+email,5,600000);await checkSender();issue(email,"change",u.id);return {ok:true};}
       check(email,"change",u.id,data.code);
     }
     clearCodes(u);
     run("UPDATE users SET email=?,name=?,enabled=?,rev=rev+1 WHERE id=?",email,name,data.enabled===false?0:1,u.id);
     if(email!==u.email)run("DELETE FROM sessions WHERE uid=? AND hash<>?",u.id,hash(token));
     return info(user(u.id),false);
   }
   fail(404,"Unknown request.");
 }
 const origins=new Set(["app://xeroyo","capacitor://localhost",base,...extraOrigins]);
 const server=createServer(async(req,res)=>{
   res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer");
   res.setHeader("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; form-action 'self'; style-src 'unsafe-inline'");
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
     const max=req.url==="/sync"?MAX+8192:16384;
     if(+req.headers["content-length"]>max)fail(413,req.url==="/sync"?FULL:"Request too large.");
     let size=0;const chunks=[];
     for await(const part of req){size+=part.length;if(size>max)fail(413,req.url==="/sync"?FULL:"Request too large.");chunks.push(part);}
     let data;
     try{data=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{fail(400,"Invalid request.");}
     if(!data||Array.isArray(data)||typeof data!=="object")fail(400,"Invalid request.");
     const ip=process.env.TRUST_EDGE==="1"?(req.headers["x-real-ip"]||req.socket.remoteAddress):req.socket.remoteAddress;
     respond(200,await handle(req,req.url,data,ip));
   } catch(e){respond(e.status||500,{error:e.status?e.message:"Account service unavailable."});}
 });
 server.on("close",()=>db.close());
 server.requestTimeout=35000;
 return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const env=process.env,base=(env.PUBLIC_URL||"").replace(/\/$/,"");
 if(!/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/i.test(base))throw Error("Set PUBLIC_URL to your HTTPS server origin.");
 const deliver=gmail(env.MAIL_USER,env.MAIL_APP_PASSWORD);
 if(!deliver)throw Error("Connect an authorized mail account using server environment secrets.");
 const srv=createService({database:env.XEROYO_DB||"xeroyo.db",secret:env.XEROYO_KEY,deliver,base});
 srv.listen(Number(env.PORT||8080),env.HOST||"127.0.0.1",()=>console.log("Xeroyo sync server ready."));
}
