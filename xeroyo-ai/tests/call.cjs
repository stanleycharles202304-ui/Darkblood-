// Browser checks for voice calls with stubbed services, a stubbed voice and artificial sound. No external calls.
// Run from xeroyo-ai with: node tests/call.cjs   (SHOTS=<folder> also saves pictures of the call view)
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{once}=require('node:events');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type'};
const sse=text=>({headers:{...cors,'content-type':'text/event-stream'},body:'data: '+JSON.stringify({choices:[{delta:{content:text},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
const phone={isMobile:true,hasTouch:true,deviceScaleFactor:2,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'};
let failed=0,browser;
// PART=1/2 runs every second check, so the suite can be split over several processes.
const [part,parts]=(process.env.PART||'1/1').split('/').map(Number);let turn=0;
const only=(process.env.ONLY||'').toLowerCase(); // ONLY=cough runs the checks with that word in their name
async function check(name,run){
  if(!name.startsWith('No page errors')&&(turn++%parts!==part-1||only&&!name.toLowerCase().includes(only)))return;
  try{await run();console.log('PASS',name);}
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,600),e.stack?.split('\n').find(x=>x.includes('call.cjs')));}
}
// A wobbling buzz: loud and uneven like speech.
const buzz=t=>Math.sin(2*Math.PI*(150+30*Math.sin(t*5))*t)*(.55+.45*Math.sin(t*22))*.3+Math.sin(2*Math.PI*900*t)*.08*(1+Math.sin(t*31));
function soundFile(){
  const rate=48000,quiet=1.5,talk=1.6,after=6,n=Math.round(rate*(quiet+talk+after)),b=Buffer.alloc(44+n*2);
  b.write('RIFF');b.writeUInt32LE(36+n*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++){const t=i/rate;b.writeInt16LE(Math.round((t>quiet&&t<quiet+talk?buzz(t):0)*30000),44+i*2);}
  const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'xeroyo-call-')),'speech.wav');fs.writeFileSync(file,b);return file;
}
// Runs in the page before the app: a voice that takes time, and a microphone that speaks on command.
function world({realMic,recognizer,deny}){
  if(window!==top)return;
  const spoken=window.spoken=[];window.cancels=0;
  const later=setTimeout;let current=null;
  window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  const voice=(name,lang)=>({name,lang,voiceURI:name,localService:true,default:false});
  Object.defineProperty(window,'speechSynthesis',{value:{
    getVoices:()=>[voice('Microsoft David - English (United States)','en-US'),voice('Microsoft Zira - English (United States)','en-US'),voice('Bubbles','en-US'),voice('Microsoft Paul - French','fr-FR')],
    addEventListener(){},resume(){},speaking:false,
    speak(u){
      if(!u.text.trim())return;
      current=u;later(()=>{if(current!==u)return;spoken.push(u.text);window.voiceUsed=u.voice?.name;u.onstart?.({});later(()=>{if(current===u){current=null;u.onend?.({});}},window.voiceMs||120);},10);
    },
    cancel(){window.cancels++;const u=current;current=null;if(u)later(()=>u.onerror?.({error:'interrupted'}),0);}
  }});
  const media=navigator.mediaDevices,real=media.getUserMedia.bind(media);window.tracks=[];
  media.getUserMedia=async wanted=>{
    window.wanted=wanted;
    if(window.denied??deny)throw new DOMException('no','NotAllowedError');
    if(realMic){const s=await real(wanted);window.tracks.push(...s.getTracks());return s;}
    const audio=new AudioContext(),out=audio.createMediaStreamDestination(),gain=audio.createGain(),tone=audio.createOscillator(),wobble=audio.createOscillator(),depth=audio.createGain(),level=audio.createGain();
    tone.type='sawtooth';tone.frequency.value=170;wobble.frequency.value=3.5;depth.gain.value=.5;level.gain.value=.5;gain.gain.value=0;
    wobble.connect(depth);depth.connect(level.gain);tone.connect(level);level.connect(gain);gain.connect(out);tone.start();wobble.start();
    window.talk=(ms,loud=.4)=>new Promise(yes=>{gain.gain.value=loud;later(()=>{gain.gain.value=0;yes();},ms);});
    window.hum=v=>{const h=audio.createOscillator(),g=audio.createGain();h.frequency.value=700;g.gain.value=v;h.connect(g);g.connect(out);h.start();};
    window.tracks.push(...out.stream.getTracks());return out.stream;
  };
  if(recognizer)window.SpeechRecognition=window.webkitSpeechRecognition=class{
    start(){if(window.recognizer)throw Error('already running');window.recognizer=this;window.starts=(window.starts||0)+1;}
    abort(){if(window.recognizer===this)window.recognizer=null;}
    stop(){this.abort();}
    hear(text){this.onresult?.({resultIndex:0,results:[[{transcript:text}]]});}
  };
  // window.slow: a chat answer that arrives in pieces when the test calls feed().
  const send=window.fetch.bind(window);
  window.fetch=(url,options)=>{
    if(!window.slow||!/chat\/completions$/.test(url)||options.body.includes('input_audio'))return send(url,options);
    window.asked=JSON.parse(options.body);const enc=new TextEncoder();
    const body=new ReadableStream({start(c){
      window.feed=(text,end)=>{c.enqueue(enc.encode('data: '+JSON.stringify({choices:[{delta:{content:text},finish_reason:end?'stop':null}]})+'\n\n'));if(end)c.close();};
      options.signal.addEventListener('abort',()=>{window.dropped=true;try{c.error(new DOMException('x','AbortError'));}catch{}});
    }});
    return Promise.resolve(new Response(body,{headers:{'content-type':'text/event-stream'}}));
  };
}
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');
  const site='http://127.0.0.1:'+web.address().port,password=crypto.randomUUID(),errors=[];
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined,
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--use-file-for-fake-audio-capture='+soundFile()]});
  // heard: what the voice service answers, in order. reply(body): what the chat service answers.
  async function open({heard=[],reply=()=>sse('Hello there. Nice to talk.'),how={},agree=true,...options}={}){
    const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',...options}),chats=[],clips=[];
    const p=await context.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(world,how);
    if(agree)await p.addInitScript(()=>window===top&&localStorage.setItem('xeroyo.callOnline','1'));
    await p.route('**/*',r=>{
      const url=r.request().url();
      if(url.startsWith(site+'/'))return r.continue();
      if(!/chat\/completions$/.test(url))return r.abort();
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
      const body=r.request().postDataJSON();
      if(/input_audio/.test(r.request().postData())){
        clips.push(body);const text=heard.length>1?heard.shift():heard[0];
        return text==='offline'?r.abort():typeof text==='number'?r.fulfill({status:text,headers:cors,body:'{}'}):r.fulfill({headers:cors,json:{choices:[{message:{content:text??null}}]}});
      }
      chats.push(body);return r.fulfill(reply(body,chats.length));
    });
    await p.goto(site);await p.waitForSelector('#authForm:visible');
    await p.fill('#email','studio@example.org');await p.fill('#username','Studio');
    await p.fill('#password',password);await p.fill('#repeatPassword',password);
    await p.click('#enterBtn');await p.waitForSelector('#app:visible');
    return {p,chats,clips,heard};
  }
  const phase=(p,name)=>p.waitForFunction(n=>document.getElementById('callView').dataset.phase===n,name);
  const until=(p,test,arg)=>p.waitForFunction(test,arg);
  async function begin(p){await p.click('#callBtn');await phase(p,'listening');}
  const over=async p=>{assert.equal(await p.locator('#callView[open]').count(),0);assert(await p.evaluate(()=>tracks.length&&tracks.every(t=>t.readyState==='ended')),'the microphone is still on');};
  const shot=async(p,name)=>{if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')});};

  const list=[]; // Run two at a time: more would disturb the timing of the calls.
  list.push(()=>check('Sentences, code, links and tables are turned into speakable text',async()=>{
    const {p}=await open();
    const read=(text,size=3)=>p.evaluate(async([text,size])=>{const {Reader}=await import('./call.js'),r=new Reader(),out=[];for(let i=0;i<text.length;i+=size)out.push(...r.push(text.slice(i,i+size)));return [...out,...r.push('',true)];},[text,size]);
    for(const size of [1,3,500]){
      assert.deepEqual(await read('Hi! Pi is 3.14 and **bold**. Dr. Who has `npm install` ready 😀.\nBye',size),['Hi!','Pi is 3.14 and bold.','Dr. Who has npm install ready.','Bye'],'size '+size);
      assert.deepEqual(await read('Here you go:\n```js\nlet a = 1. ;\nconst x = "`";\n```\nRun it. And:\n```\nmore\n```',size),['Here you go:','The code is in the chat.','Run it.','And:'],'size '+size);
      assert.deepEqual(await read('# Title\n- See [the docs](https://a.example/x) or https://b.example/y?z=1.\n1. Mix it.\n\n| a. b | c |\n|---|---|\n| 1 | 2 |\nDone [1][2].',size),['Title','See the docs or the link in the chat.','1. Mix it.','There’s a table in the chat.','Done.'],'size '+size);
      assert.deepEqual(await read('<think>Secret. Plan.</think>Yes. ```no',size).then(x=>x[0]),'Yes.');
    }
    const more=await p.evaluate(async()=>{const m=await import('./call.js');return {long:m.chunks('word, '.repeat(120)).map(x=>x.length),echo:m.isEcho('the sky is blue today','Well, the sky is blue today.'),mine:m.isEcho('no tell me about cats','The sky is blue today.'),empty:new m.Reader().push('...\n',true)};});
    assert(more.long.every(n=>n>0&&n<=200));assert.equal(more.echo,true);assert.equal(more.mine,false);assert.deepEqual(more.empty,[]);await p.context().close();
  }));
  list.push(()=>check('The first call explains where the voice goes and asks before listening',async()=>{
    const {p,clips}=await open({agree:false});
    await p.click('#callBtn');await phase(p,'intro');assert.match(await p.innerText('#callIntro'),/Kilo and NVIDIA/);await shot(p,'intro');
    assert.equal(await p.evaluate(()=>tracks.length),0);await p.click('#callCancel');assert.equal(await p.locator('#callView[open]').count(),0);
    await p.click('#callBtn');await phase(p,'intro');await p.click('#callBegin');await phase(p,'listening');
    assert.match(await p.innerText('#callNote'),/Kilo and NVIDIA/);await p.click('#callEnd');await over(p);
    await p.click('#callBtn');await phase(p,'listening');await p.keyboard.press('Escape');await over(p);assert.equal(clips.length,0);await p.context().close();
  }));
  list.push(()=>check('A full turn from the real capture path, saved in the chat',async()=>{
    const {p,chats,clips}=await open({heard:['What is the capital of France?'],how:{realMic:true},reply:()=>sse('It is Paris. About two million people live there.')});
    await begin(p);
    await until(p,()=>spoken.length===2);
    assert.deepEqual(await p.evaluate(()=>spoken),['It is Paris.','About two million people live there.']);
    const {data,format}=clips[0].messages[0].content[1].input_audio,w=Buffer.from(data,'base64');
    assert.equal(format,'wav');assert.equal(w.toString('latin1',0,4),'RIFF');assert.equal(w.readUInt16LE(22),1);assert.equal(w.readUInt32LE(24),16000);
    const seconds=(w.length-44)/32000;assert(seconds>1.5&&seconds<3.2,'clip of '+seconds+' s');
    assert.equal(chats.length,1);assert.equal(chats[0].messages.at(-1).content,'What is the capital of France?');assert.match(chats[0].messages[0].content,/voice call/);
    assert.equal(await p.evaluate(()=>wanted.audio.noiseSuppression&&!!wanted.audio.echoCancellation),true);
    await p.click('#callEnd');await over(p);
    assert.match(await p.innerText('#thread'),/capital of France[\s\S]*It is Paris/);assert.equal(await p.evaluate(()=>voiceUsed),'Microsoft Zira - English (United States)');
    await p.context().close();
  }));
  // From here on the microphone speaks on command.
  async function ready(options){
    const o=await open(options);const {p}=o;
    await p.fill('#input','hi');await p.click('#sendBtn');await until(p,()=>document.querySelector('.assistant .md')&&document.getElementById('stopBtn').hidden);
    o.chats.length=0;await p.fill('#input','my draft');await begin(p);return o;
  }
  list.push(()=>check('Speaking starts before the answer is complete, and a second turn follows',async()=>{
    const {p,clips}=await ready({heard:['Tell me a story','And then?']});
    await p.evaluate(()=>{window.slow=true;return talk(900);});await until(p,()=>window.feed);await phase(p,'thinking');
    await p.evaluate(()=>feed('Once upon a time there was a fox. The fox'));await until(p,()=>spoken.length===1);
    assert.equal(await p.locator('#stopBtn').evaluate(b=>b.hidden),false);
    await p.evaluate(()=>feed(' slept.\n```js\nlet fox=1;\n```\nThat was it.',true));await until(p,()=>spoken.length===4);
    assert.deepEqual(await p.evaluate(()=>spoken),['Once upon a time there was a fox.','The fox slept.','The code is in the chat.','That was it.']);
    await phase(p,'listening');await p.evaluate(()=>{window.feed=null;return talk(900);});await until(p,()=>window.feed);
    assert.deepEqual(await p.evaluate(()=>asked.messages.slice(-3).map(m=>m.role)),['user','assistant','user']);
    await p.evaluate(()=>feed('It woke up.',true));await until(p,()=>spoken.length===5);assert.equal(clips.length,2);
    await phase(p,'listening');await p.click('#callEnd');await over(p);assert.equal(await p.inputValue('#input'),'my draft');await p.context().close();
  }));
  list.push(()=>check('Talking interrupts the answer; a cough does not end it',async()=>{
    const {p,heard}=await ready({heard:['Tell me a story',null,'No, tell me about cats']});
    await p.evaluate(()=>{window.slow=true;window.voiceMs=2500;return talk(900);});await until(p,()=>window.feed);
    await p.evaluate(()=>feed('First part of it. Second part of it. Third'));await until(p,()=>spoken.length===1);
    await p.waitForTimeout(800);await p.evaluate(()=>talk(500));await phase(p,'listening');
    await until(p,()=>spoken.length===2);assert.deepEqual(await p.evaluate(()=>spoken),['First part of it.','First part of it.']);
    assert.equal(await p.evaluate(()=>!!window.dropped),false);
    await p.waitForTimeout(800);const before=await p.evaluate(()=>{const n=cancels;window.feed=null;return talk(1100).then(()=>n);});
    assert(await p.evaluate(()=>cancels)>before);await until(p,()=>window.feed&&dropped);
    assert.equal(await p.evaluate(()=>asked.messages.at(-1).content),'No, tell me about cats');
    // The part that was said stays in the conversation.
    assert.match(await p.evaluate(()=>asked.messages.at(-2).content),/First part of it/);
    await p.evaluate(()=>{window.voiceMs=100;feed('Cats purr.',true);});await until(p,()=>spoken.at(-1)==='Cats purr.');
    assert.equal(heard.length,1);await p.click('#callEnd');await over(p);await p.context().close();
  }));
  list.push(()=>check('A tap interrupts, and saying stop only stops',async()=>{
    const {p,chats}=await ready({heard:['Tell me a story','Stop.']});
    await p.evaluate(()=>{window.slow=true;window.voiceMs=3000;return talk(900);});await until(p,()=>window.feed);
    await p.evaluate(()=>feed('A long tale. With parts. '));await phase(p,'speaking');await p.click('#callLight');await phase(p,'listening');await until(p,()=>window.dropped);
    await p.evaluate(()=>{window.feed=null;return talk(900);});await until(p,()=>!document.getElementById('stopBtn').hidden||document.getElementById('callHeard').textContent.includes('Stop'));
    await until(p,()=>window.feed);await p.evaluate(()=>feed('Fine. Really. '));await phase(p,'speaking');await p.waitForTimeout(800);
    await p.evaluate(()=>{window.feed=null;return talk(900);});await phase(p,'thinking').catch(()=>{});await phase(p,'listening');await p.waitForTimeout(300);
    assert.equal(await p.evaluate(()=>window.feed),null);assert.equal(chats.length,0);await p.click('#callEnd');await over(p);await p.context().close();
  }));
  list.push(()=>check('Ending in the middle of an answer stops everything',async()=>{
    const {p}=await ready({heard:['Tell me a story']});
    await p.evaluate(()=>{window.slow=true;window.voiceMs=3000;return talk(900);});await until(p,()=>window.feed);
    await p.evaluate(()=>feed('A long tale. With many parts. '));await phase(p,'speaking');const n=await p.evaluate(()=>cancels);
    await p.click('#callEnd');await over(p);await until(p,()=>window.dropped&&document.getElementById('stopBtn').hidden);
    assert(await p.evaluate(()=>cancels)>n);await p.waitForTimeout(400);assert.equal(await p.evaluate(()=>spoken.length),1);await p.context().close();
  }));
  list.push(()=>check('Ending while the voice service is working sends nothing to the chat',async()=>{
    const {p,chats}=await ready({heard:['Tell me a story']});
    await p.route(/kilo/,async r=>{if(!/input_audio/.test(r.request().postData()||''))return r.fallback();await new Promise(y=>setTimeout(y,700));await r.fulfill({headers:cors,json:{choices:[{message:{content:'late words'}}]}}).catch(()=>{});});
    await p.evaluate(()=>talk(900));await phase(p,'thinking');await p.click('#callEnd');await over(p);await p.waitForTimeout(900);
    assert.equal(chats.length,0);assert.doesNotMatch(await p.innerText('#thread'),/late words/);await p.context().close();
  }));
  list.push(()=>check('Mute stops listening; room noise is not sent as speech',async()=>{
    const {p,clips}=await ready({heard:['hello']});
    await p.click('#callMute');await phase(p,'muted');await p.evaluate(()=>talk(900));await p.waitForTimeout(1100);assert.equal(clips.length,0);
    await p.click('#callMute');await phase(p,'listening');await p.evaluate(()=>talk(60));await p.waitForTimeout(1200);assert.equal(clips.length,0,'a click was sent');
    await p.evaluate(()=>hum(.05));await until(p,()=>document.getElementById('callView').dataset.phase==='listening');await p.waitForTimeout(4500);const steady=clips.length;
    await p.waitForTimeout(3000);assert.equal(clips.length,steady,'steady noise keeps being sent');assert(steady<=1);
    await p.click('#callEnd');await over(p);await p.context().close();
  }));
  list.push(()=>check('Permission denied, a busy service and no connection can be retried',async()=>{
    const {p,heard}=await open({how:{deny:true},heard:[429,'offline','Hello']});
    await p.click('#callBtn');await phase(p,'problem');assert.match(await p.innerText('#callHint'),/Windows Settings.*Microphone/);await shot(p,'denied');
    await p.evaluate(()=>{window.denied=false;});await p.click('#callLight');await phase(p,'listening');
    await p.evaluate(()=>talk(900));await phase(p,'problem');assert.match(await p.innerText('#callHint'),/busy/);
    await p.click('#callLight');await until(p,()=>/reach the voice service/.test(document.getElementById('callHint').textContent));
    await p.click('#callLight');await until(p,()=>spoken.length===2);assert.equal(heard.length,1);
    await p.click('#callEnd');await over(p);await p.context().close();
  }));
  list.push(()=>check('Signing out ends the call',async()=>{
    const {p}=await ready({heard:['hello']});
    await p.evaluate(()=>{const t=tracks[0],stop=t.stop.bind(t);t.stop=()=>{sessionStorage.setItem('released','1');stop();};document.getElementById('logout').click();});
    await p.waitForFunction(()=>sessionStorage.getItem('released')==='1'&&document.getElementById('access')&&!document.getElementById('access').hidden);
    assert.equal(await p.locator('#callView[open]').count(),0);await p.context().close();
  }));
  const iphone=o=>({...phone,agree:false,how:{recognizer:true},...o});
  list.push(()=>check('iPhone: Apple’s recognizer, interruption and going to the background',async()=>{
    const {p,clips}=await open(iphone({viewport:{width:440,height:956},reply:(b,n)=>sse(n===1?'It is sunny. Bring a hat.':'Sure.')}));
    await p.click('#callBtn');await phase(p,'listening');assert.match(await p.innerText('#callNote'),/Apple/);await until(p,()=>window.recognizer);
    await p.evaluate(()=>recognizer.hear('how is'));await until(p,()=>/how is/.test(document.getElementById('callHeard').textContent));
    await p.evaluate(()=>recognizer.hear('how is the weather'));
    await p.evaluate(()=>{window.voiceMs=2500;});await phase(p,'speaking');assert.equal(await p.evaluate(()=>window.recognizer),null,'it listens to its own voice');
    await p.waitForTimeout(800);await p.evaluate(()=>talk(600));await until(p,()=>window.recognizer);await p.evaluate(()=>recognizer.hear('thank you so much'));
    await until(p,()=>spoken.includes('Sure.'));assert.equal(clips.length,0);assert.equal(await p.evaluate(()=>spoken.includes('Bring a hat.')),false);
    await until(p,()=>window.recognizer);const n=await p.evaluate(()=>{const n=starts;recognizer.onend();window.recognizer=null;return n;});await until(p,n=>starts>n,n);
    await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true});document.dispatchEvent(new Event('visibilitychange'));});
    await over(p);assert.equal(await p.evaluate(()=>window.recognizer),null);assert.match(await p.innerText('#toast'),/background/);await p.context().close();
  }));
  list.push(()=>check('iPhone: when the recognizer takes the microphone, words and taps still work',async()=>{
    const {p}=await open(iphone({viewport:{width:440,height:956}}));
    await p.click('#callBtn');await phase(p,'listening');await p.evaluate(()=>{tracks[0].onmute();});
    await p.evaluate(()=>recognizer.hear('hello'));await p.evaluate(()=>{window.voiceMs=3000;});await phase(p,'speaking');assert.match(await p.innerText('#callHint'),/^Tap/);
    await p.click('#callLight');await phase(p,'listening');await p.evaluate(()=>recognizer.onerror({error:'service-not-allowed'}));await phase(p,'intro');
    await p.click('#callCancel');await over(p);await p.context().close();
  }));
  for(const [width,height] of [[440,956],[375,667],[1300,860],[667,375]])list.push(()=>check('The view fits at '+width+' × '+height,async()=>{
    const small=width<800,o=small?iphone({viewport:{width,height}}):{viewport:{width,height}},text='The capital of France is Paris, and a little over two million people live inside the city itself. ';
    const {p,heard}=await open({...o,reducedMotion:'no-preference',heard:['What is the capital of France, and how many people live there?'],reply:()=>sse(text+'Ask me more.')});
    assert.equal(await p.evaluate(()=>{const r=document.querySelector('.composer-row');return r.scrollWidth<=r.clientWidth+1;}),true,'composer overflows');await shot(p,'home-'+width);
    const say=()=>small?p.evaluate(()=>recognizer.hear('What is the capital of France, and how many people live there?')):p.evaluate(()=>talk(900));
    await p.click('#callBtn');await phase(p,'listening');await p.evaluate(()=>{talk(500);});await p.waitForTimeout(400);await shot(p,'listening-'+width);await p.waitForTimeout(1400);
    if(small)await until(p,()=>window.recognizer);await say().catch(()=>{});await p.evaluate(()=>{window.voiceMs=2500;});await phase(p,'speaking');await p.waitForTimeout(500);await shot(p,'speaking-'+width);
    const out=await p.evaluate(()=>[...document.querySelectorAll('#callView :is(h2,p,button,time,select)')].filter(e=>e.offsetParent&&e.getClientRects().length).filter(e=>{const r=e.getBoundingClientRect();return r.left<-1||r.right>innerWidth+1||r.top<-1||r.bottom>innerHeight+1;}).map(e=>e.id));
    assert.deepEqual(out,[]);
    const cover=await p.evaluate(()=>['callMute','callEnd'].filter(id=>{const r=document.getElementById(id).getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !e?.closest('#'+id);}));assert.deepEqual(cover,[]);
    await p.click('#callEnd');await over(p);await p.context().close();
  }));
  await Promise.all((parts>1?[0]:[0,1]).map(async()=>{while(list.length)await list.shift()();}));
  await check('No page errors',async()=>assert.deepEqual(errors,[]));
})().catch(e=>{console.error(e);failed++;}).finally(async()=>{
  await browser?.close();web.closeAllConnections();web.close();
  if(failed){console.log(failed+' failed');process.exitCode=1;}else console.log('All call checks passed');
});
