require('node:fs').mkdirSync('test-output',{recursive:true});
const {chromium}=require('playwright'),assert=require("node:assert/strict"),crypto=require("node:crypto");
(async()=>{const browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined});try{
const p=await browser.newPage({viewport:{width:440,height:956},hasTouch:true,isMobile:true,deviceScaleFactor:2,reducedMotion:"reduce"});
const c=v=>p.tap(v),f=(id,v)=>p.fill(id,v);
p.setDefaultTimeout(14000);p.on('pageerror',err=>console.log("ERROR",err.message));
await p.goto('http://127.0.0.1:8755/');const pw=crypto.randomUUID();await f("#email","studio@example.org");await f("#username","Studio");await f("#password",pw);await f("#repeatPassword",pw);await c("#enterBtn");await c("#moreBtn");await c("#quickClip");
await p.setInputFiles('#clipFiles',['aurora','fox','car'].map(x=>'tests/pictures/'+x+'.jpg'));
await p.waitForSelector("#clipCanvas:visible");await f('#clipCaption','A few favorite places');await p.selectOption('#clipSeconds','3');await p.selectOption("#clipShape","900x900");
await p.screenshot({path:"test-output/Phone-Clip.png"});await c("#clipRender");await p.waitForSelector("#clipSave:visible");
const download=p.waitForEvent('download');await c("#clipSave");const d=await download;await d.saveAs('test-output/'+d.suggestedFilename());
console.log("Rendered",d.suggestedFilename(),await p.locator("#clipPlayer").evaluate(v=>({width:v.videoWidth,height:v.videoHeight})));
}finally{await browser.close()}})().catch(e=>{console.error(e.message.slice(0,400));process.exit(1)})
