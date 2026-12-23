require('node:fs').mkdirSync('test-output',{recursive:true});
const {chromium}=require('playwright'),fs=require('fs'),crypto=require('node:crypto'),{once}=require('node:events'),assert=require('node:assert/strict');
(async()=>{
const {createService}=await import('../server/server.mjs');
const {mailBody}=await import('../server/mail.mjs');
const sent=[],base='http://127.0.0.1:8756';
const server=createService({database:":memory:",secret:crypto.randomBytes(32).toString('hex'),deliver:async m=>sent.push(m),base,extraOrigins:["http://127.0.0.1:8755"]});
server.listen(8756,'127.0.0.1');await once(server,'listening');
const browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});
try{
const phone=await browser.newPage({viewport:{width:440,height:956},isMobile:true,hasTouch:true,deviceScaleFactor:2,reducedMotion:"reduce"}),pc=await browser.newPage({viewport:{width:1320,height:860},reducedMotion:"reduce"});
const email="studio@example.org",pw=crypto.randomUUID(),name="Studio",next=crypto.randomUUID(),errors=[];
const shot=async(p,n)=>{await p.waitForTimeout(170);await p.screenshot({path:'test-output/'+n+'.png'})};
for(const p of [phone,pc]){
 p.setDefaultTimeout(8500);p.on('pageerror',e=>{errors.push(e.message);console.log('PAGE',e.message)});
 await p.goto('http://127.0.0.1:8755/');await p.waitForSelector('#connection');
 await p.click('#connection');await p.fill('#serverAddress',base);await p.click('#connectBtn');await p.waitForSelector("#serverDialog",{state:"hidden"});
}
console.log("Two independent profiles connected");
await phone.tap("#switchAuth");await phone.check("#remember");await shot(phone,"Phone-Shared");
await phone.fill("#username",name);await phone.fill('#email',email);await phone.fill("#password",pw);await phone.fill('#repeatPassword',pw);await phone.tap("#enterBtn");
await phone.waitForSelector('#digits');assert.equal(sent.length,1);await phone.fill("#digits",sent[0].code);await phone.tap("#recoverAction");await phone.waitForSelector("#app:visible");
console.log('Created account with email verification');
await shot(pc,"PC-Shared");
const login=async(p,id,pw)=>{await p.fill('#username',id);await p.fill('#password',pw);await p.click('#enterBtn');await p.waitForSelector('#app:visible');};
await pc.check("#remember");await login(pc,email,pw);
for(const p of [phone,pc]){await p.reload();await p.waitForSelector('#app:visible');assert.equal(await p.textContent("#displayName"),name);}
console.log("Restored both trusted sessions after reload");
console.log("PC signed in by email");
await phone.tap('#moreBtn');await phone.tap('#quickIdentity');await phone.tap('#editIdentity summary');await phone.fill('#nameEdit','Skylight');await phone.fill('#verifyEdit',pw);await phone.tap('#saveEdit');
await pc.waitForFunction(()=>document.getElementById("displayName").textContent==="Skylight");console.log("Phone username visible on desktop");
await phone.tap("#moreBtn");await phone.tap("#quickIdentity");await shot(phone,'Phone-SharedAccount');await phone.tap('#accountClose');
for(const p of [phone,pc]){
 await p.route("https://model.example/**",route=>route.fulfill({json:{choices:[{message:{content:"Sync check passed."}}]},headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,content-type"}}));
 await p.click('#modelPill');await p.click('#engineSeg label:has([value=online])');await p.fill('#onlineUrl','https://model.example/v1');await p.fill('#onlineModel','test');await p.click('#saveSettings');await p.waitForTimeout(270);
}
const send=async(p,t)=>{await p.fill('#input',t);await p.click('#sendBtn');await p.waitForSelector('#sendBtn:visible');};
await phone.tap('#input');await phone.keyboard.type('...');assert.equal(await phone.inputValue('#input'),'...');
await phone.setViewportSize({width:440,height:484});await phone.waitForTimeout(260);
for(const id of ['#input','#sendBtn','#moreBtn']){const b=await phone.locator(id).boundingBox();assert(b.y+b.height<=484&&b.x+b.width<=440);}
await phone.setViewportSize({width:440,height:956});console.log('Phone typed three periods and all controls fit with shortened viewport');
const start=Date.now();await send(phone,"Test the sync from my phone...");await pc.waitForFunction(()=>document.getElementById('chatList').innerText.includes('Test the sync'));console.log("Chat synced to desktop in",Date.now()-start,"ms");
await pc.locator('.chat-item').first().click();await pc.waitForFunction(()=>document.getElementById("thread").innerText.includes("Sync check passed"));
await send(pc,"New reply from PC");await phone.waitForFunction(()=>document.getElementById("thread").innerText.includes("New reply from PC"));console.log("Desktop reply synced to phone");
await pc.click('.chat-item .del');await pc.click('#yes');await phone.waitForFunction(()=>!document.getElementById("chatList").textContent.includes("Test the sync"));console.log("Deletion propagated");
await pc.click('#quickAccount');await pc.click('#logout');await pc.waitForSelector('#access:visible');await pc.waitForTimeout(450);
await pc.click('#forgot');await pc.fill('#recoverEmail',email);await pc.click('#recoverAction');await pc.waitForSelector('#digits');await pc.click('#resend');await pc.waitForFunction(()=>!document.getElementById("resend").disabled);
await shot(pc,"PC-Recovery");await pc.fill('#digits',sent.at(-1).code);await pc.fill("#resetPw",next);await pc.fill("#confirmReset",next);await pc.click("#recoverAction");await pc.waitForSelector('#recovery',{state:'hidden'});await phone.waitForSelector('#access:visible');console.log("Recovery revoked other session");
await login(pc,"Skylight",next);await phone.waitForTimeout(350);await phone.tap("#forgot");await phone.fill('#recoverEmail',email);await phone.tap("#recoverAction");await phone.waitForSelector('#digits');await shot(phone,'Phone-Recovery');
const m=mailBody({kind:'reset',code:'••••••••',unsubscribe:'https://example.org/disabled'});
let html=m.html;for(const a of m.attachments){html=html.replace("cid:"+a.cid,"data:image/"+(a.cid==='logo'?'png':'jpeg')+";base64,"+fs.readFileSync(a.path).toString("base64"))}
const emailpage=await browser.newPage({viewport:{width:562,height:675},deviceScaleFactor:1.5});await emailpage.setContent(html);await shot(emailpage,'Reset-Email');
console.log('Sign-in with changed username and password passed');assert.deepEqual(errors,[]);
}finally{await browser.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e.message.slice(0,500),e.stack?.split('\n').find(x=>x.includes("devices.cjs")));process.exit(1)});
