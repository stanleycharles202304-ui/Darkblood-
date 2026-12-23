// Use XEROYO_GGUF pointing at the pinned local Chat checkpoint. No internet required.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os');
const {once}=require('node:events'),pw=require('node:crypto').randomUUID();
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'xeroyo-restart-'));
const model=process.env.XEROYO_GGUF,requests=[];
const server=http.createServer((req,res)=>{
  if(req.url==='/model'){
    const offset=Number(req.headers.range?.match(/bytes=(\d+)-/)?.[1]||0);
    requests.push(offset);
    const total=fs.statSync(model).size;
    const end=requests.length===1?9*1024*1024-1:total-1;
    res.writeHead(offset?206:200,{'content-length':end+1-offset,...offset?{'content-range':'bytes '+offset+'-'+end+'/'+total}:{}});
    return fs.createReadStream(model,{start:offset,end}).pipe(res);
  }
  const name=req.url==='/'?'index.html':req.url.slice(1);
  const root=path.resolve('app'),file=path.resolve(root,name);
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.wasm':'application/wasm','.css':'text/css'})[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
(async()=>{
assert.equal(fs.statSync(model).size,491400032);
server.listen(0,'127.0.0.1');await once(server,'listening');
const url='http://127.0.0.1:'+server.address().port;
let context;
const errors=[];
async function launch(){
  context=await chromium.launchPersistentContext(dir,{executablePath:process.env.XEROYO_CHROME||undefined,userAgent:'iPhone Safari',viewport:{width:440,height:956},hasTouch:true,isMobile:true});
  const p=context.pages()[0];p.setDefaultTimeout(18000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    Object.defineProperty(WebAssembly,"Suspending",{value:undefined});
    Object.defineProperty(WebAssembly,"promising",{value:undefined});
    const original=window.fetch;
    window.fetch=(input,init)=>original(String(input).startsWith('https://huggingface.co/')?'/model':input,init);
  });
  await p.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
  await p.goto(url);return p;
}
try{
 let p=await launch();
 await p.fill('#username','Studio');await p.fill('#email','studio@example.org');
 await p.fill('#password',pw);await p.fill('#repeatPassword',pw);await p.check('#remember');
 await p.click('#enterBtn');await p.waitForSelector('#app:visible');
 const status=async(label,shot)=>{
   await p.tap('#modelPill');
   await p.waitForFunction(expected=>document.querySelector('#wakeBtn span').innerText.includes(expected),label);
   if(shot){
     fs.mkdirSync('test-output',{recursive:true});
     await p.waitForTimeout(400);await p.screenshot({path:'test-output/'+shot+'.png'});
   }
   await p.click('#dismissSettings');
 };
 await status('Download chat model');
 const send=async(text,dialog)=>{
   await p.fill('#input',text);await p.click('#sendBtn');
   if(dialog){await p.waitForSelector('#ask[open]');assert.match(await p.innerText('#question'),dialog);await p.click('#yes');}
   await p.waitForSelector('#sendBtn:visible,#ask[open]',{timeout:210000});
   assert.equal(await p.isVisible('#ask[open]'),false);await p.waitForTimeout(420);
 };
 await send('Why is ice cold?',/Load/);
 const saved=()=>p.evaluate(async()=> (await import('./cpu.js')).cpuStatus('cpu-chat'));
 assert.equal((await saved()).bytes,8388608);console.log('Interrupted download kept the first complete 8 MiB');
 await context.close();p=await launch();await p.waitForSelector('#app:visible');
 await status('Resume chat download');
 await send('What color is grass? Answer in one word.',/Resume/);
 assert.deepEqual(requests,[0,8388608]);assert.equal((await saved()).saved,true);
 const answer=async()=>{const a=await p.locator('.assistant .md').last().innerText();assert.ok(a.trim() && !/download|failed|unavailable|error/i.test(a),a);console.log('Local reply',a.slice(0,130));};
 await answer();
 await context.close();p=await launch();await p.waitForSelector('#app:visible');
 assert.equal(await p.textContent('#displayName'),'Studio');
 await status('Open saved chat model','Saved-model');
 await send('What color is a ripe banana? Answer in one word.',false);
 await answer();assert.deepEqual(requests,[0,8388608]);
 console.log('PASS trusted session, checkpoint resume and real inference after a second process restart without network retrieval');
 await p.tap('#moreBtn');await p.tap('#quickIdentity');await p.tap('#logout');await p.waitForSelector('#forgot:visible');
 await context.close();p=await launch();await p.waitForSelector('#forgot:visible');
 assert.equal((await saved()).saved,true);assert.deepEqual(errors,[]);
 await p.check('#remember');await p.waitForTimeout(230);await p.screenshot({path:'test-output/Trusted-sign-in.png'});
 await p.fill('#username','Studio');await p.fill('#password',pw);await p.click('#enterBtn');
 await p.waitForSelector('#app:visible');await status('Open saved chat model');
 console.log('PASS explicit sign-out stays signed out and leaves the saved model intact');
}finally{await context?.close();server.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message.slice(0,500),e.stack?.split('\n')[1]);process.exit(1);});
