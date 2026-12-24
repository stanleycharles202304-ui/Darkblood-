// Checks for everything people attach or link: files, videos, sound, links, picture edits, screen and meeting notes.
// All services are stubbed. Run from xeroyo-ai with: node tests/feature-files.cjs   (ONLY=word runs matching checks, SHOTS=dir saves pictures)
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Expose-Headers':'Retry-After'};
const sse=text=>({headers:{...cors,'content-type':'text/event-stream'},body:'data: '+JSON.stringify({choices:[{delta:{content:text}}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
const use=(name,args)=>({headers:{...cors,'content-type':'text/event-stream'},body:'data: '+JSON.stringify({choices:[{delta:{tool_calls:[{index:0,id:'c1',function:{name,arguments:JSON.stringify(args)}}]}}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{},finish_reason:'tool_calls'}]})+'\n\ndata: [DONE]\n\n'});
const json=body=>({headers:{...cors,'content-type':'application/json'},body:JSON.stringify(body)});
const plain=body=>({headers:{...cors,'content-type':'text/plain'},body});
const said=text=>json({choices:[{message:{content:text}}]});
const isSound=b=>Array.isArray(b.messages[0].content)&&b.messages[0].content.some(x=>x.type==='input_audio');
const last=b=>b.messages.at(-1).content,lastText=b=>{const c=last(b);return typeof c==='string'?c:c.map(x=>x.text||'').join('');},pics=b=>{const c=last(b);return typeof c==='string'?[]:c.filter(x=>x.type==='image_url').map(x=>x.image_url.url);};
const F=name=>path.resolve('tests/files',name),SHOTS=process.env.SHOTS;
let failed=0,browser,site;
async function check(name,run){
  if(process.env.ONLY&&!name.toLowerCase().includes(process.env.ONLY.toLowerCase()))return;
  try{await run();console.log('PASS',name);}
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,600),e.stack?.split('\n').find(x=>x.includes('feature-files.cjs')));}
}
const shot=(p,name)=>SHOTS?p.screenshot({path:path.join(SHOTS,name+'.png')}):null;
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');
  site='http://127.0.0.1:'+web.address().port;const password=crypto.randomUUID(),errors=[];
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+F('meeting.wav')]});
  async function open(reply,{other=()=>'offline',before,...options}={}){
    const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',permissions:['microphone'],...options}),calls=[],outside=[];
    if(before)await context.addInitScript(before);
    const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Content Security Policy/.test(m.text()))errors.push(m.text());});
    await p.route('**/*',async r=>{
      const url=r.request().url();
      if(url.startsWith(site+'/')||url.startsWith('blob:')||url.startsWith('data:'))return r.continue();
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
      let out;
      if(/chat\/completions$/.test(url)){const body=r.request().postDataJSON();calls.push(body);out=await reply(body,calls.length);}
      else{outside.push(url);out=await other(url,r.request().headers());}
      return out==='offline'?r.abort():r.fulfill(typeof out==='number'?{status:out,headers:cors,body:'{}'}:out);
    });
    await p.goto(site);await p.waitForSelector('#authForm:visible');
    await p.fill('#email','studio@example.org');await p.fill('#username','Studio');
    await p.fill('#password',password);await p.fill('#repeatPassword',password);
    await p.click('#enterBtn');await p.waitForSelector('#app:visible');
    await p.evaluate(async()=>{(await import('/kit.js')).kit.settings.noticeSeen=true;});
    return {p,calls,outside};
  }
  const done=p=>p.waitForFunction(()=>document.querySelector('.assistant .md')&&document.getElementById('stopBtn').hidden,null,{timeout:20000});
  const send=async(p,text)=>{await p.fill('#input',text);await p.click('#sendBtn');await done(p);return p.locator('.assistant .md').last().innerText();};
  const ready=p=>p.waitForFunction(()=>document.querySelector('.file-chip.attached')&&!document.querySelector('.file-chip.reading'),null,{timeout:30000});
  const steps=p=>p.locator('.work-steps').last().evaluate(e=>e.textContent);
  const PHONE={viewport:{width:393,height:852},hasTouch:true,isMobile:true,deviceScaleFactor:2};
  const IPHONE={...PHONE,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'};
  // Colour of one spot of a picture, x and y from 0 to 1.
  const pixel=(p,url,x,y)=>p.evaluate(async([url,x,y])=>{const i=new Image();i.src=url;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);return [...g.getImageData(Math.floor(x*(i.width-1)),Math.floor(y*(i.height-1)),1,1).data,i.width,i.height];},[url,x,y]);
  const lastImage=p=>p.evaluate(async()=>{const m=(await import('/kit.js')).kit.current().messages.at(-1);if(!m.image)throw Error('no picture: '+m.content);return m.image;});

  const list=[
  ()=>check('A short message shows above an open window',async()=>{
    const {p}=await open(()=>sse('ok'));
    await p.click('#exploreBtn');await p.click('[data-feature=study]');await p.locator('#study button',{hasText:'Make my deck'}).click();await p.waitForTimeout(500);
    assert(await p.evaluate(()=>{const t=document.getElementById('toast'),r=t.getBoundingClientRect();return t.matches(':popover-open')&&r.top>50&&r.top<90&&Math.abs(r.left+r.width/2-innerWidth/2)<2;}));
    await p.keyboard.press('Escape');await p.waitForTimeout(400);await p.evaluate(async()=>(await import('/kit.js')).kit.toast('Plain',3000,{label:'Undo',run(){window.undone=1;}}));await p.waitForTimeout(400);await p.locator('#toast button').click();assert(await p.evaluate(()=>window.undone));
    await p.context().close();
  }),
  ()=>check('Odd file names, a draft that stays, and signing out forgets the sound consent',async()=>{
    const {p,calls}=await open(()=>sse('ok'),{other:()=>plain('Title: X\n\n'+'Hello page. '.repeat(40))});
    const put=(name,text)=>p.evaluate(async([n,t])=>{(await import('/kit.js')).kit.tray.add([new File([t],n)]);},[name,text]);
    await put('<img src=x onerror="window.hit=1">.txt','<script>window.hit=2</script> first');await put('\u202Etxt.exe.md','second');await ready(p);
    assert.match(await p.locator('.file-chip').nth(1).innerText(),/^txt\.exe\.md/);await p.locator('.file-open').first().click();await p.keyboard.press('Escape');
    await p.fill('#input','my draft');await p.click('#attachBtn');await p.click('[data-plus=summarise]');await p.fill('#pageLink','example.org/news');await p.keyboard.press('Enter');await done(p);
    assert.equal(await p.inputValue('#input'),'my draft');assert.equal(await p.locator('#attachments .file-chip').count(),2);assert(!lastText(calls.at(-1)).includes('second'));
    await p.click('#sendBtn');await p.waitForFunction(()=>document.querySelectorAll('.user').length===2&&document.getElementById('stopBtn').hidden);
    assert(lastText(calls.at(-1)).includes('second'));assert.equal(await p.evaluate(()=>window.hit),undefined);
    await p.evaluate(()=>localStorage.setItem('xeroyo.soundOnline','1'));await p.click('#accountBtn');await p.click('#logout');
    await p.waitForSelector('#authForm:visible');assert.equal(await p.evaluate(()=>localStorage.getItem('xeroyo.soundOnline')),null);
    await p.context().close();
  }),
  ()=>check('A meeting goes on after the device took the microphone, and while the voice service is down',async()=>{
    let down=true;const {p,calls}=await open(b=>isSound(b)?(down?503:said('Anna buys the seeds.')):sse('notes'));
    await p.evaluate(()=>{const A=window.AudioContext;window.AudioContext=class extends A{constructor(...a){super(...a);window.ctx=this;}};});
    await p.click('#attachBtn');await p.click('[data-plus=meeting]');await p.check('#meeting input');await p.click('#meeting [data-go]');
    const button=text=>p.locator('#meetingBar .btn',{hasText:text});
    await button('Pause').waitFor();await p.waitForTimeout(1200);await p.evaluate(()=>window.ctx.suspend());await button('Continue').click();
    await button('Pause').waitFor();assert.equal(await p.evaluate(()=>window.ctx.state),'running');
    await button('Pause').click();await p.waitForTimeout(1000);down=false;await button('Finish').click();await done(p);
    assert(lastText(calls.at(-1)).includes('Anna buys the seeds.'));await p.context().close();
  }),
  ()=>check('Every kind of file is read, and dangerous ones are stopped',async()=>{
    const {p}=await open(()=>sse('ok'));
    const read=(name,bytes)=>p.evaluate(async([n,d])=>{const {readFile}=await import('/files.js');try{return await readFile(new File([Uint8Array.from(atob(d),c=>c.charCodeAt(0))],n));}catch(e){return {error:e.message};}},[name,(bytes||fs.readFileSync(F(name))).toString('base64')]);
    for(const [file,...want] of [
      ['plan.docx','# Garden plan 2027','4,250 euros and','- Tomatoes','| Beans | 7 |','Ñandú café 日本語 ✓'],['plan-libre.docx','# Budget','- Peppers','| Beans | 7 |'],['plan.odt','# Budget','- Tomatoes','| Beans | 7 |','日本語'],['plan-libre.rtf','4,250 euros','Ñandú café 日本語 ✓'],
      ['sales.xlsx','## Sheet: Sales (4 rows;','February | 95 | 2026-02-28 | 40%','(=SUM(B2:B3))','## Sheet: Costs'],['sales-libre.xlsx','| 215 (=SUM(B2:B3))'],['sales.ods','| 215 (=SUM(B2:B3))','## Sheet: Costs'],
      ['moon.pptx','### Moon base','Crew of six','Speaker notes: Mention the budget of 9 million','| Fuel | 3 million |'],['moon.odp','## Slide 2','Mention the budget'],
      ['report.pdf','--- Page 7 ---','The keeper is called Ómar Vélez.'],['letter.rtf','Dear Zoë,','The blue kite flies at € 20.','Bye {ok}'],['notes.txt','Café à la crème costs 3€'],['u16.csv','Zoë;31'],['tool.zig','zig here'],['page.html','<h1>Lamps</h1>'],
      ['project.zip','Press space to fly','gravity=9.81','4,250 euros','ünï.txt'],['code.tar.gz',"return 'tar works'",'deep/b.py'],['tale.epub','Book: The Owl by Ann Lee','The owl woke up.']]){
      const out=await read(file);
      for(const w of want)assert(out.text?.replace(/\u00a0/g,' ').includes(w),file+' misses "'+w+'": '+(out.error||out.text.slice(0,300)));
    }
    assert(!(await read('project.zip')).text.includes('secretlib'));assert((await read('project.zip')).code);assert(!(await read('page.html')).text.includes('AAAAA'));
    const epub=await read('tale.epub');assert(epub.text.indexOf('woke')<epub.text.indexOf('slept'),'spine order');
    const scan=await read('scan.pdf');assert.equal(scan.images.length,1);assert.match(scan.images[0],/^data:image\/jpeg/);
    assert.match((await read('locked.pdf')).error,/password/);assert.match((await read('x.xyz',crypto.randomBytes(3000))).error,/can’t read \.xyz/);
    assert.match((await read('old.doc',Buffer.from([0xd0,0xcf,1]))).error,/old Word format/);assert.match((await read('x.pdf',Buffer.from('%PDF-1.4 nonsense'))).error,/damaged/);
    assert.match((await read('cut.docx',fs.readFileSync(F('plan.docx')).subarray(0,9000))).error,/damaged/);
    assert.match((await read('empty.txt',Buffer.alloc(0))).error,/empty/);
    // A page of zeros that says it is small: 60 MB from 60 KB.
    const zlib=require('node:zlib'),name=Buffer.from('word/document.xml'),data=zlib.deflateRawSync(Buffer.alloc(60e6,32),{level:9}),local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(8,8);local.writeUInt32LE(data.length,18);local.writeUInt32LE(100,22);local.writeUInt16LE(name.length,26);
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(8,10);central.writeUInt32LE(data.length,20);central.writeUInt32LE(100,24);central.writeUInt16LE(name.length,28);
    end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(46+name.length,12);end.writeUInt32LE(30+name.length+data.length,16);
    assert.match((await read('bomb.docx',Buffer.concat([local,name,data,central,name,end]))).error,/far more than its size/);
    await p.context().close();
  }),
  ()=>check('Several files at once: chips, sizes, remove, what was read, and the AI gets them',async()=>{
    for(const [size,options] of [['pc',{}],['phone',PHONE]]){
      const {p,calls}=await open(()=>sse('Both are clear.'),options);
      await p.setInputFiles('#fileInput',['plan.docx','sales.xlsx','report.pdf','mug.jpg'].map(F));await ready(p);await p.waitForSelector('.thumb img');
      assert.equal(await p.locator('.attachments .file-chip').count(),3);assert.match(await p.innerText('.attachments'),/plan\.docx[\s\S]*Word document · 37 KB[\s\S]*2 sheets[\s\S]*12 pages/);
      await shot(p,'attached-'+size);
      await p.click('.attachments .file-chip:nth-child(2) .file-open');assert.match(await p.innerText('#fileView .file-text'),/February \| 95/);await shot(p,'fileview-'+size);await p.keyboard.press('Escape');
      await p.click('[aria-label="Remove sales.xlsx"]');assert.equal(await p.locator('.attachments .file-chip').count(),2);
      await send(p,'Compare these');
      const t=lastText(calls[0]);assert.match(t,/^Compare these\n[\s\S]*Attached file plan\.docx[\s\S]*Garden plan[\s\S]*Attached file report\.pdf[\s\S]*Vélez/);assert(!t.includes('February'));assert.equal(pics(calls[0]).length,1);
      assert.equal(await p.locator('.user .msg-files .file-chip').count(),2);assert.equal(await p.locator('.attachments > *').count(),0);await shot(p,'sent-'+size);
      await send(p,'And who is the keeper?');
      assert.match(calls[1].messages.map(m=>JSON.stringify(m.content)).join(),/Vélez/,'the files stay known in later questions');
      const wide=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert(wide<=0,'sideways scrolling '+wide);
      await p.context().close();
    }
  }),
  ()=>check('An old chat with one file still opens, and its file is still sent',async()=>{
    const {p,calls}=await open(()=>sse('Yes.'));
    await p.evaluate(async()=>{const {kit}=await import('/kit.js');kit.chats().unshift({id:'0ld-chat-1',title:'Old',updated:Date.now(),messages:[{role:'user',content:'Review this',images:[],file:{name:'old.js',text:'const legacyValue=5;',code:true},time:1},{role:'user',content:'damaged',files:[null,7,{}],images:[],time:1},{role:'assistant',content:'Fine.',time:2}]});kit.openChat('0ld-chat-1');});
    assert.match(await p.innerText('.user .file-chip'),/old\.js/);await send(p,'what is the value?');assert.match(JSON.stringify(calls[0].messages),/Attached file old\.js.+legacyValue=5/);
    await p.context().close();
  }),
  ()=>check('A very long file is kept, and the parts that fit the question are sent honestly',async()=>{
    const {p,calls}=await open(()=>sse('It is there.'));
    const big=Array.from({length:9000},(_,i)=>'Line '+i+': ordinary filler words about the weather and the sea, nothing special.\n').join('')+'The zeppelin codeword is MARMALADE.\n'+Array.from({length:6000},(_,i)=>'Row '+i+': more filler about the harbour.\n').join('');
    await p.setInputFiles('#fileInput',{name:'big.txt',mimeType:'text/plain',buffer:Buffer.from(big)});await ready(p);
    await send(p,'What is the zeppelin codeword?');const t=lastText(calls[0]);
    assert(t.includes('MARMALADE'));assert(t.length<420000&&t.length>300000,'length '+t.length);assert.match(t,/a long file: it has [\d,]+ characters and only the parts below/);assert.match(t,/characters left out here/);assert(t.includes('Line 0:')&&t.includes('Row 5999'));
    assert.match(await steps(p),/Picked the parts of big\.txt/);await p.context().close();
  }),
  ()=>check('Drop and paste work for files and pictures',async()=>{
    const {p}=await open(()=>sse('ok'));const doc=fs.readFileSync(F('plan.docx')).toString('base64'),mug=fs.readFileSync(F('mug.jpg')).toString('base64');
    await p.evaluate(([doc,mug])=>{
      const file=(d,n,t)=>new File([Uint8Array.from(atob(d),c=>c.charCodeAt(0))],n,{type:t}),a=new DataTransfer();a.items.add(file(doc,'plan.docx',''));
      const main=document.querySelector('.main');main.dispatchEvent(new DragEvent('dragenter',{dataTransfer:a,bubbles:true}));
      if(!document.getElementById('dropOverlay').classList.contains('show'))throw Error('no overlay');
      main.dispatchEvent(new DragEvent('drop',{dataTransfer:a,bubbles:true,cancelable:true}));
      const b=new DataTransfer();b.items.add(file(mug,'mug.jpg','image/jpeg'));document.getElementById('input').dispatchEvent(new ClipboardEvent('paste',{clipboardData:b,bubbles:true,cancelable:true}));
      const c=new DataTransfer();c.items.add(file(doc,'pasted.docx',''));document.getElementById('input').dispatchEvent(new ClipboardEvent('paste',{clipboardData:c,bubbles:true,cancelable:true}));
    },[doc,mug]);
    await ready(p);await p.waitForSelector('.thumb img');assert.equal(await p.locator('.attachments .file-chip').count(),2);
    // Attached while it is still being read: sending waits instead of losing it.
    await p.context().close();
  }),
  ()=>check('The iPhone picker asks for photos or any file, and screen sharing is hidden there',async()=>{
    const {p}=await open(()=>sse('ok'),IPHONE);
    await p.click('#attachBtn');const menu=await p.innerText('#plusMenu');assert.match(menu,/Photos and videos[\s\S]*Files[\s\S]*Summarise a page[\s\S]*Edit a picture[\s\S]*Meeting notes/);assert(!/Share your screen/.test(menu));await shot(p,'plus-iphone');
    let [c]=await Promise.all([p.waitForEvent('filechooser'),p.click('[data-plus=attach]')]);assert(c.isMultiple());assert.equal(await p.getAttribute('#fileInput','accept'),'image/*,video/*');
    await p.click('#attachBtn');[c]=await Promise.all([p.waitForEvent('filechooser'),p.click('[data-plus=files]')]);assert.equal(await p.getAttribute('#fileInput','accept'),null);
    await c.setFiles(F('sales.ods'));await ready(p);assert.match(await p.innerText('.attachments'),/sales\.ods/);await p.context().close();
  }),
  ()=>check('A video is seen and heard after asking, and without sound when declined',async()=>{
    let answers=0;
    const {p,calls}=await open(b=>isSound(b)?(answers++,said('Hello everyone. The launch moves to the tenth of March.')):sse('Three colours.'));
    await p.setInputFiles('#fileInput',F('clip.webm'));await p.waitForSelector('#ask[open]');assert.match(await p.innerText('#ask'),/Kilo and NVIDIA/);assert.equal(answers,0);await shot(p,'video-ask');
    await p.click('#yes');await ready(p);assert.match(await p.innerText('.attachments'),/clip\.webm[\s\S]*Video · 0:(?:09|10)/);
    await p.click('#sendBtn');await done(p);
    const b=calls.at(-1),t=lastText(b),images=pics(b);
    assert.match(t,/video of 0:(?:09|10)[\s\S]*\[0:00\] Hello everyone\. The launch moves/);assert.equal(images.length,2);
    // Eight moments, four on a sheet: red first, blue last.
    const a=await pixel(p,images[0],.25,.4),z=await pixel(p,images[1],.75,.9);assert(a[0]>200&&a[2]<60,'first '+a);assert(z[2]>200&&z[0]<60,'last '+z);assert.equal(answers,1);
    await p.setInputFiles('#fileInput',F('silent.webm'));await ready(p);assert.match(await p.innerText('.attachments'),/without sound/);assert.equal(answers,1);
    await p.context().close();
    const two=await open(()=>sse('ok'));await two.p.setInputFiles('#fileInput',F('clip.webm'));await two.p.waitForSelector('#ask[open]');await two.p.keyboard.press('Escape');await ready(two.p);
    await send(two.p,'What is this?');assert.match(lastText(two.calls[0]),/you chose not to send the sound\. Don’t guess/);assert.equal(two.calls.length,1);await two.p.context().close();
  }),
  ()=>check('A sound file becomes text, and a busy service is asked again',async()=>{
    let n=0;const {p,calls}=await open(b=>isSound(b)?(++n===1?429:said('We meet on Friday.')):sse('On Friday.'));
    await p.setInputFiles('#fileInput',F('meeting.wav'));await p.waitForSelector('#ask[open]');await p.click('#yes');await ready(p);assert.equal(n,2);
    await send(p,'When do we meet?');assert.match(lastText(calls.at(-1)),/sound recording of 0:\d\d[\s\S]*We meet on Friday/);await p.context().close();
  }),
  ()=>check('YouTube: transcript when there is one, honest when only the title is known',async()=>{
    const page='Title: Bread at home - YouTube\n\nMarkdown Content:\nSkip navigation\n[Home](https://www.youtube.com/)\n\n## Bread at home\n\nBaker Ann 12,000 views\n\nIn this video I bake bread.\n\nTranscript\n0:00 hello\n0:05 mix the flour\n0:09 add water\n0:15 wait an hour\n0:20 bake it hot\n0:30 enjoy';
    const {p,calls,outside}=await open(()=>sse('It is about bread.'),{other:url=>/r\.jina\.ai/.test(url)?plain(page):/noembed/.test(url)?json({title:'Bread at home',author_name:'Baker Ann'}):'offline'});
    await send(p,'summarise https://youtu.be/dQw4w9WgXcQ?si=AbC123xyz');
    const t=lastText(calls[0]);assert.match(t,/YouTube video: Bread at home\nChannel: Baker Ann[\s\S]*Transcript \(what is said[\s\S]*mix the flour/);assert(outside.some(u=>u.includes('youtube.com/watch?v=dQw4w9WgXcQ')));assert(!outside.some(u=>u.includes('AbC123')));
    assert.match(await steps(p),/Read the video’s transcript/);await p.context().close();
    const two=await open(()=>sse('I only know the title.'),{other:url=>/noembed/.test(url)?json({title:'Bread at home',author_name:'Baker Ann'}):'offline'});
    await send(two.p,'what happens in https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.match(lastText(two.calls[0]),/NOT AVAILABLE: what is said in the video\. Only the title is known\. Tell the user this honestly/);assert.match(await steps(two.p),/Found only the video’s title/);await two.p.context().close();
  }),
  ()=>check('GitHub: readme and the useful files of a repository, one file, and a limit is survived',async()=>{
    const other=limited=>url=>{
      if(/api\.github\.com\/repos\/ann\/rocket$/.test(url))return limited?403:json({description:'A small game',language:'JavaScript',stargazers_count:7,license:{spdx_id:'MIT'},pushed_at:'2026-11-01T00:00:00Z'});
      if(/git\/trees\/HEAD\?recursive=1$/.test(url))return limited?403:json({tree:[['README.md',40],['src/main.js',60],['node_modules/a.js',10],['logo.png',900]].map(([path,size])=>({type:'blob',path,size}))});
      if(/raw\.githubusercontent\.com\/ann\/rocket\/HEAD\/README\.md$/.test(url))return plain('# Rocket\nPress space.');
      if(/raw\.githubusercontent\.com\/ann\/rocket\/(?:HEAD|main)\/src\/main\.js$/.test(url))return plain('export const gravity=9.81;');
      return 'offline';
    };
    const {p,calls}=await open(()=>sse('A game.'),{other:other(false)});
    await send(p,'explain https://github.com/ann/rocket');const t=lastText(calls[0]);
    assert.match(t,/GitHub repository ann\/rocket: A small game[\s\S]*licence: MIT[\s\S]*Press space[\s\S]*src\/main\.js \(60 B\)[\s\S]*gravity=9\.81/);assert.match(await steps(p),/Read the readme and 1 files? of ann\/rocket/);
    await send(p,'explain https://github.com/ann/rocket/blob/main/src/main.js');assert.match(lastText(calls[1]),/File src\/main\.js of ann\/rocket:\nexport const gravity/);await p.context().close();
    const two=await open(()=>sse('A game.'),{other:other(true)});await send(two.p,'explain https://github.com/ann/rocket');assert.match(lastText(two.calls[0]),/Press space[\s\S]*list of files could not be read/);await two.p.context().close();
  }),
  ()=>check('"Build me this" with a link or a screenshot leads to a page in that style',async()=>{
    const html='<html><head><title>Nimbus</title><style>:root{--brand-color:#f59e0b}body{background:#0b1220;font-family:Sora,sans-serif}.b{border-radius:30px;background:linear-gradient(90deg,#f59e0b,#f00)}</style></head><body><nav><a>Pricing</a></nav><main><section class="hero"><h1>Weather, made simple</h1><button>Get started</button></section></main></body></html>';
    const answer='Here.\n```html\n<!doctype html><title>Sky</title><h1>Weather</h1><script>document.body.dataset.ok=1</script>\n```';
    const {p,calls}=await open(()=>sse(answer),{other:(url,h)=>/r\.jina\.ai/.test(url)?plain(h['x-return-format']==='html'?html:'Weather, made simple. Forecasts for every street.'):'offline'});
    await send(p,'build me this https://nimbus.example.com');let b=calls[0];
    assert.match(b.messages[0].content,/working page or program like the one they show you/);assert.match(b.messages[0].content,/expert software engineer/);
    assert.match(lastText(b),/"#0b1220"[\s\S]*Forecasts for every street/);assert.match(lastText(b),/--brand-color[\s\S]*sora,sans-serif/);assert.match(lastText(b),/h1: Weather, made simple/);
    assert.match(await steps(p),/Studied the design of nimbus\.example\.com[\s\S]*Tested the code: no errors/);
    await p.click('#newChatBtn');await p.setInputFiles('#fileInput',F('site.png'));await p.waitForSelector('.thumb img');await send(p,'build me this');b=calls.at(-1);
    assert.match(b.messages[0].content,/working page or program like the one/);assert.equal(pics(b).length,1);assert.equal(await p.locator('.assistant .code-block').count(),1);
    await p.click('#newChatBtn');await p.setInputFiles('#fileInput',F('mug.jpg'));await p.waitForSelector('.thumb img');await send(p,'what is this');assert(!/expert software engineer/.test(calls.at(-1).messages[0].content));
    await p.context().close();
  }),
  ()=>check('The summarise window takes a link and refuses private ones',async()=>{
    const {p,calls}=await open(()=>sse('Short.'),{other:url=>/r\.jina/.test(url)?plain('Title: Bees\n\nBees dance to talk. '.repeat(20)):'offline'});
    await p.click('#attachBtn');await p.click('[data-plus=summarise]');await p.fill('#pageLink','http://192.168.1.1/x');await p.keyboard.press('Enter');assert.match(await p.innerText('#summarise .help'),/public address/);
    await p.fill('#pageLink','example.com/bees');await shot(p,'summarise');await p.keyboard.press('Enter');await done(p);assert.match(lastText(calls[0]),/^Summarise https:\/\/example\.com\/bees[\s\S]*Bees dance/);await p.context().close();
  }),
  ()=>check('Photos are really edited on the device, by words',async()=>{
    const {p,calls}=await open(b=>/edit_picture/.test(JSON.stringify(b.tools||''))&&b.messages.at(-1).role!=='tool'?use('edit_picture',{steps:[{do:'flip',where:'sideways'},{do:'light',strength:-100}]}):sse('There you go.'));
    const words=await p.evaluate(async()=>{const {editsIn}=await import('/picture-edit.js');const f=t=>editsIn(t)?.steps;return {
      yes:['rotate it left','please turn the photo 90 degrees to the right','make it a bit brighter and black and white','remove the background','make the background blue','crop it to a square','add the text “Hello You” at the top in red','flip it'].map(f),
      no:['make the car blue','make it a dog','remove the tree','turn it into a cartoon','what is this','make the background a forest','rotate the car and add a dog','write a poem'].map(f)};});
    assert(words.yes.every(Boolean),JSON.stringify(words.yes));assert(words.no.every(x=>!x),JSON.stringify(words.no));
    assert.equal(words.yes[0][0].amount,-90);assert.equal(words.yes[1][0].amount,90);assert.deepEqual(words.yes[6][0],{do:'text',text:'Hello You',where:'top',colour:'red'});
    await p.setInputFiles('#fileInput',F('mug.jpg'));await p.waitForSelector('.thumb img');await send(p,'remove the background');
    let i=await lastImage(p);assert.match(i.url,/^data:image\/png/);let a=await pixel(p,i.url,.02,.02),m=await pixel(p,i.url,.5,.5);assert.equal(a[3],0);assert(m[3]===255&&m[0]>150,'mug '+m);await shot(p,'background');
    await send(p,'rotate it right');i=await lastImage(p);m=await pixel(p,i.url,.5,.5);assert.deepEqual(m.slice(4),[700,900]);
    await send(p,'make the background blue');i=await lastImage(p);a=await pixel(p,i.url,.02,.02);assert(a[2]>200&&a[0]<100,'blue '+a);assert.equal(calls.length,0,'no service was needed');
    assert.equal(await p.locator('[data-act="edit-picture"]').count(),3);
    await send(p,'could you mirror that one so the handle is on the other side, without any colours');
    i=await lastImage(p);m=await pixel(p,i.url,.5,.5);assert(Math.abs(m[0]-m[2])<6,'grey '+m);assert.equal(calls.length,2);
    // A busy background is refused honestly.
    const why=await p.evaluate(async()=>{const {dropBackground}=await import('/picture-edit.js');const c=document.createElement('canvas');c.width=c.height=200;const g=c.getContext('2d');for(let i=0;i<4000;i++){g.fillStyle='hsl('+Math.random()*360+' 90% '+Math.random()*90+'%)';g.fillRect(Math.random()*200,Math.random()*200,12,12);}try{dropBackground(c);return '';}catch(e){return e.message;}});assert.match(why,/isn’t plain enough/);
    await p.context().close();
  }),
  ()=>check('"Make the car blue" repaints from the plan of the last picture',async()=>{
    const png={headers:{...cors,'content-type':'image/jpeg'},body:fs.readFileSync(F('mug.jpg'))};
    const {p,calls,outside}=await open(b=>/prompts for an image generator/.test(b.messages[0].content)?sse(/previous picture was/.test(b.messages[0].content)?'A blue car on a wet street at night, large and in front':'A red car on a wet street at night, large and in front'):sse('OK'),{other:url=>/pollinations/.test(url)?png:'offline'});
    await send(p,'draw a red car');await send(p,'make the car blue');
    const urls=outside.filter(u=>/pollinations/.test(u)).map(u=>new URL(u));assert.equal(urls.length,2);assert.match(decodeURIComponent(urls[1].pathname),/A blue car on a wet street/);
    assert.equal(urls[0].searchParams.get('seed'),urls[1].searchParams.get('seed'),'same seed keeps the picture alike');assert.match(calls.find(c=>/previous picture was/.test(c.messages[0].content)).messages[0].content,/A red car on a wet street/);await p.context().close();
  }),
  ()=>check('The picture editor: crop, turn, light, text, background, undo and use',async()=>{
    for(const [size,options] of [['pc',{}],['phone',PHONE]]){
      const {p}=await open(()=>sse('ok'),options);await p.setInputFiles('#fileInput',F('mug.jpg'));await p.click('.thumb-open');await p.waitForSelector('.pe-stage canvas:visible');
      const dims=()=>p.evaluate(()=>{const c=document.querySelector('.pe-stage canvas');return [c.width,c.height];}),tool=t=>p.click('[data-tool='+t+']'),press=t=>p.click('.pe-panel button:text-is("'+t+'")');
      assert.deepEqual(await dims(),[900,700]);await shot(p,'editor-crop-'+size);
      const h=await p.locator('[data-corner=se]').boundingBox();await p.mouse.move(h.x+h.width/2,h.y+h.height/2);await p.mouse.down();await p.mouse.move(h.x-60,h.y-60,{steps:4});await p.mouse.up();
      await press('Crop');const [w]=await dims();assert(w<800&&w>300,'cropped '+w);await p.click('[data-undo]');assert.deepEqual(await dims(),[900,700]);
      await tool('turn');await press('Left');assert.deepEqual(await dims(),[700,900]);await press('Right');
      await tool('light');await p.locator('.pe-row input').first().fill('60');await tool('text');await p.fill('.pe-text input','Good morning');await p.waitForTimeout(80);await shot(p,'editor-text-'+size);
      await tool('background');await press('Remove background');await p.waitForTimeout(60);await shot(p,'editor-background-'+size);
      assert.equal(await p.evaluate(()=>document.querySelector('.pe-stage canvas').getContext('2d').getImageData(3,3,1,1).data[3]),0,await p.innerText('.pe-note'));
      await p.click('[data-use]');await p.waitForFunction(()=>document.querySelector('.thumb img').src.startsWith('data:image/png'));assert.equal(await p.locator('.thumb').count(),1);await p.context().close();
    }
  }),
  ()=>check('Screen sharing: a still with each question, an indicator, and Stop really stops',async()=>{
    const {p,calls}=await open(()=>sse('Press Save at the top.'),{before:()=>{navigator.mediaDevices.getDisplayMedia=async()=>{const c=document.createElement('canvas');c.width=1920;c.height=1080;const g=c.getContext('2d');let on=0;setInterval(()=>{g.fillStyle='#1188ff';g.fillRect(0,0,1920,1080);g.fillStyle='#fff';g.fillRect(on++%50,0,9,9);},50);g.fillRect(0,0,9,9);window.testStream=c.captureStream(10);return window.testStream;};}});
    await p.click('#attachBtn');await p.click('[data-plus=screen]');await p.waitForSelector('#screenBar');assert.match(await p.innerText('#screenBar'),/Xeroyo can see your screen[\s\S]*Stop/);await p.waitForTimeout(300);
    assert.equal(calls.length,0,'nothing is sent before a question');
    await send(p,'how do I save this?');await shot(p,'screen');const url=pics(calls[0])[0],c=await pixel(p,url,.5,.5);assert(c[2]>220&&c[0]<60,'still '+c);assert.equal(c[4],1600);assert.match(calls[0].messages[0].content,/user's own screen right now/);
    await p.click('#screenBar button');assert.equal(await p.locator('#screenBar').count(),0);assert.equal(await p.evaluate(()=>testStream.getTracks()[0].readyState),'ended');
    await p.click('#newChatBtn');await send(p,'thanks');assert.equal(pics(calls[1]).length,0);await p.context().close();
  }),
  ()=>check('Meeting notes: agreement first, then recording, text and notes; a crash keeps the text',async()=>{
    for(const [size,options] of [['pc',{}],['phone',PHONE]]){
      let busy=size==='pc'?1:0;const {p,calls}=await open(b=>isSound(b)?busy-->0?503:said('Maria writes the press release by Friday.'):sse('**Summary** Launch talk.'),options);
      await p.click('#attachBtn');await p.click('[data-plus=meeting]');assert(await p.locator('#meeting [data-go]').isDisabled());await shot(p,'meeting-ask-'+size);await p.check('#meeting input');await p.click('#meeting [data-go]');
      await p.waitForSelector('#meetingBar');await p.waitForTimeout(2600);assert.match(await p.innerText('#meetingBar'),/Recording 00:0[2-4]/);await shot(p,'meeting-'+size);
      await p.click('#meetingBar button:text-is("Pause")');const a=await p.innerText('#meetingBar b');await p.waitForTimeout(1100);assert.equal(await p.innerText('#meetingBar b'),a);assert.match(a,/Paused/);
      await p.waitForFunction(async()=>/press release/.test((await import('/kit.js')).kit.data('meeting',{}).text||''));
      await p.click('#meetingBar button:text-is("Continue")');await p.waitForTimeout(700);await p.click('#meetingBar button:text-is("Finish")');await done(p);
      const b=calls.at(-1);assert.match(lastText(b),/^Make meeting notes[\s\S]*Attached file Meeting 20\d\d-\d\d-\d\d[\s\S]*\[00:00\] Maria writes the press release/);assert.equal(await p.locator('#meetingBar').count(),0);assert.match(await p.innerText('.assistant'),/Launch talk/);
      assert.deepEqual(await p.evaluate(async()=>(await import('/kit.js')).kit.data('meeting',{})),{});
      if(size==='pc'){
        await p.evaluate(async()=>{Object.assign((await import('/kit.js')).kit.data('meeting',{}),{text:'[00:00] Rescued words',length:65,began:Date.now()});});
        await p.click('#attachBtn');await p.click('[data-plus=meeting]');assert.match(await p.innerText('.meeting-old'),/01:05/);await p.click('[data-old]');await done(p);await p.waitForFunction(()=>document.querySelectorAll('.assistant').length===2);assert.match(lastText(calls.at(-1)),/Rescued words/);
      }
      await p.context().close();
    }
  }),
  ];
  let next=0;await Promise.all(Array.from({length:4},async()=>{while(next<list.length)await list[next++]();}));
  if(errors.length){failed++;console.log('FAIL page errors',[...new Set(errors)].slice(0,5));}
  await browser.close();web.close();process.exit(failed?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
