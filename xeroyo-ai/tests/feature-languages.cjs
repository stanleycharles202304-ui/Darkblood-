// Languages, voices, translator and voice typing with stubbed services and voices. No external calls.
// Run from xeroyo-ai with: node tests/feature-languages.cjs   (SHOTS=<folder> saves pictures, ONLY=word runs some)
const {chromium}=require('playwright'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{once}=require('node:events'),{pathToFileURL}=require('node:url');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
const web=http.createServer((req,res)=>{
  const root=path.resolve('app'),file=path.resolve(root,'.'+(req.url==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type'};
const sse=text=>({headers:{...cors,'content-type':'text/event-stream'},body:'data: '+JSON.stringify({choices:[{delta:{content:text},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
const PHONE={viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'};
let failed=0,browser;const only=(process.env.ONLY||'').toLowerCase();
async function check(name,run){
  if(only&&!name.toLowerCase().includes(only))return;
  try{await run();console.log('PASS',name);}
  catch(e){failed++;console.log('FAIL',name,'\n    ',String(e.message).slice(0,500),e.stack?.split('\n').find(x=>x.includes('feature-languages')));}
}
// Voices as Windows, Edge and an iPhone report them, and a recognizer and microphone that the test controls.
function world({voices=[],recognizer=false,desktop=false}){
  if(window!==top)return;
  const spoken=window.spoken=[];
  window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  let current=null;
  Object.defineProperty(window,'speechSynthesis',{value:{
    getVoices:()=>voices.map(([name,lang,remote])=>({name,lang,voiceURI:name,localService:!remote,default:false})),
    addEventListener(){},resume(){},get speaking(){return !!current;},
    speak(u){if(!u.text.trim())return;current=u;setTimeout(()=>{spoken.push({text:u.text,voice:u.voice?.name,lang:u.lang,pitch:u.pitch,rate:u.rate});u.onstart?.({});setTimeout(()=>{if(current===u)current=null;u.onend?.({});},150);},5);},
    cancel(){const u=current;current=null;if(u)u.onerror?.({error:'interrupted'});}
  }});
  if(recognizer)window.SpeechRecognition=window.webkitSpeechRecognition=class{
    start(){window.rec=this;}stop(){this.onend?.();}abort(){this.onend?.();}
    hear(text){this.onresult?.({resultIndex:0,results:[[{transcript:text}]]});}
  };
  else delete window.webkitSpeechRecognition,window.SpeechRecognition=window.webkitSpeechRecognition=undefined;
  if(desktop)window.xeroyoDesktop={};
  navigator.mediaDevices.getUserMedia=async()=>{
    const audio=new AudioContext(),out=audio.createMediaStreamDestination(),gain=audio.createGain(),tone=audio.createOscillator();
    tone.type='sawtooth';tone.frequency.value=170;gain.gain.value=0;tone.connect(gain);gain.connect(out);tone.start();
    window.talk=ms=>new Promise(yes=>{const shake=setInterval(()=>{gain.gain.value=.15+Math.random()*.25;},60);setTimeout(()=>{clearInterval(shake);gain.gain.value=0;yes();},ms);});
    window.track=out.stream.getTracks()[0];return out.stream;
  };
}
const WINDOWS=[['Microsoft David - English (United States)','en-US'],['Microsoft Zira - English (United States)','en-US'],['Microsoft Helena - Spanish (Spain)','es-ES'],['Microsoft Pablo - Spanish (Spain)','es-ES'],['Microsoft Hedda - German (Germany)','de-DE']];
const EDGE=[...WINDOWS,['Microsoft Ava Online (Natural) - English (United States)','en-US',true],['Microsoft Andrew Online (Natural) - English (United States)','en-US',true],['Google US English','en-US',true]];
(async()=>{
  web.listen(0,'127.0.0.1');await once(web,'listening');
  const site='http://127.0.0.1:'+web.address().port,password=crypto.randomUUID(),errors=[];
  browser=await chromium.launch({executablePath:process.env.XEROYO_CHROME||undefined,args:['--autoplay-policy=no-user-gesture-required']});
  // reply(body,n): the AI for chats. Requests that translate the app are answered here and counted in .fills.
  async function open({reply=()=>sse('Fine.'),how={},signUp=true,heard='',...options}={}){
    const context=await browser.newContext({viewport:{width:1300,height:860},reducedMotion:'reduce',...options}),chats=[],fills=[];
    const p=await context.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(world,{voices:WINDOWS,...how});
    await p.route('**/*',r=>{
      const url=r.request().url();
      if(url.startsWith(site+'/'))return r.continue();
      if(!/chat\/completions$/.test(url))return r.abort();
      if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
      const body=r.request().postDataJSON(),first=String(body.messages[0].content);
      if(first.includes('input_audio')||JSON.stringify(body).includes('input_audio'))return r.fulfill({headers:cors,json:{choices:[{message:{content:heard}}]}});
      if(first.startsWith('Translate these texts of the user interface')){
        fills.push(body);const list=JSON.parse(body.messages[1].content);
        // One bad answer among the good ones: it has to be refused.
        return r.fulfill(sse('Here you go:\n'+JSON.stringify(Object.fromEntries(Object.entries(list).map(([k,v])=>[k,v==='Explore'?'<b>x</b>':'~'+v])))));
      }
      chats.push(body);return r.fulfill(reply(body,chats.length));
    });
    await p.goto(site);await p.waitForSelector('#authForm:visible');
    if(signUp){
      await p.fill('#email','studio@example.org');await p.fill('#username','Studio');
      await p.fill('#password',password);await p.fill('#repeatPassword',password);
      await p.click('#enterBtn');await p.waitForSelector('#app:visible');
    }
    return {p,chats,fills};
  }
  const shot=async(p,name)=>{if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,name+'.png')});};
  const send=async(p,text)=>{await p.fill('#input',text);await p.click('#sendBtn');await p.waitForFunction(()=>document.getElementById('stopBtn').hidden&&!document.querySelector('.typing'));};
  const wide=p=>p.evaluate(()=>[document.scrollingElement,...document.querySelectorAll('.scroll,dialog[open],.access')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.className));
  const texts=p=>p.evaluate(()=>document.body.innerText);

  // GAPS=1 prints which visible texts of the main screens are still English in Spanish.
  const gaps=async p=>{
    const seen=new Set(),look=async()=>(await p.evaluate(async()=>{const known=new Set((await import('/i18n-texts.js')).default),out=[];const w=document.createTreeWalker(document.body,4);while(w.nextNode()){const s=w.currentNode.data.trim();if(known.has(s)&&w.currentNode.parentElement.getClientRects().length)out.push(s);}document.querySelectorAll('[placeholder],[title],[aria-label]').forEach(e=>{if(e.getClientRects().length)for(const a of ['placeholder','title','aria-label'])if(known.has(e.getAttribute(a)))out.push(e.getAttribute(a));});return out;})).forEach(s=>seen.add(s));
    await look();await p.click('#switchAuth');await look();await p.click('#switchAuth');
    await p.fill('#email','b@example.org');await p.fill('#username','Studio2');await p.fill('#password',password);await p.fill('#repeatPassword',password);await p.click('#enterBtn');await p.waitForSelector('#app:visible');await look();
    for(const id of ['settingsBtn','accountBtn','exploreBtn','clipsBtn']){await p.evaluate(id=>document.getElementById(id).click(),id);await p.waitForTimeout(200);await p.evaluate(()=>document.querySelectorAll('dialog[open] details').forEach(d=>d.open=true));await look();await p.evaluate(()=>document.querySelector('dialog[open]').close());}
    console.log('GAPS\n'+[...seen].join('\n'));
  };

  const list=[
  ()=>check('The language of a text is recognised, and doubtful texts are not',async()=>{
    const {detect,languages,match,regional}=await import(pathToFileURL(path.resolve('app/languages.js')));
    for(const [code,text] of Object.entries({es:'necesito una receta de pollo con arroz por favor',pt:'eu quero fazer um bolo para a minha mãe',fr:"bonjour, peux-tu m'aider avec mes devoirs ?",de:'kannst du mir bitte bei den Hausaufgaben helfen',it:'puoi aiutarmi con i compiti di matematica per domani?',ru:'привет, помоги мне с домашней работой',ar:'مرحبا، هل يمكنك مساعدتي في الواجب','zh-Hant':'你好，請幫我寫一篇關於學校的文章',ja:'こんにちは、宿題を手伝ってくれますか',en:'how are you doing today my friend'}))assert.deepEqual(detect(text),{code,sure:true},text);
    for(const text of ['pizza','hola','deja vu','ok','def f(x): return x',"What does 'hola' mean in Spanish?"])assert.equal(detect(text).sure&&detect(text).code!=='en',false,text);
    const all=languages();assert(all.length>100);assert.equal(all.find(l=>l.code==='fr').own,'Français');assert.equal(match('zh-TW'),'zh-Hant');assert.equal(regional('es',['es-MX']),'es-MX');
  }),
  ()=>check('The app follows the device, on the sign-in page too, and answers and names stay as they are',async()=>{
    const {p}=await open({locale:'es-MX',signUp:false,reply:()=>sse('Settings and Explore. Delete')});
    if(process.env.GAPS)await gaps(p);await p.getByText('Tu perfil en este dispositivo').waitFor();assert.equal(await p.getAttribute('html','lang'),'es');assert.equal(await p.getAttribute('#password','placeholder'),'Al menos 12 caracteres');
    await shot(p,'es-signin');
    await p.fill('#email','a@example.org');await p.fill('#username','Settings');await p.fill('#password',password);await p.fill('#repeatPassword',password);await p.click('#enterBtn');await p.waitForSelector('#app:visible');
    const name=await p.innerText('#displayName');assert.match(name,/^settings$/i);
    assert.match(await p.innerText('#hello'),/^(Buenos días|Buenas tardes|Buenas noches), /);
    assert.equal(await p.getAttribute('#input','placeholder'),'Escribe a Xeroyo…');await shot(p,'es-home');
    await p.click('.card >> nth=0');assert.equal(await p.inputValue('#input'),'Haz una imagen de ');
    await send(p,'Explore');assert.equal((await p.innerText('.assistant .md')).trim(),'Settings and Explore. Delete');
    assert.equal(await p.innerText('.bubble'),'Explore');assert.match(await p.innerText('.work-now'),/^Tardó \d/);
    await p.context().close();
  }),
  ()=>check('Choosing a language: searchable, at once, kept, and back to English without leftovers',async()=>{
    const {p}=await open({signUp:false});
    await p.click('#languageBtn');await p.waitForSelector('#languagePicker[open]');await shot(p,'picker');
    await p.fill('#languageSearch','germ');assert.equal(await p.locator('.lang-row').count(),1);await p.keyboard.press('Enter');
    await p.getByText('Dein Geräteprofil').first().waitFor();assert.match(await p.innerText('#languageBtn'),/Deutsch/);
    await p.reload();await p.getByText('Dein Geräteprofil').first().waitFor();
    await p.click('#languageBtn');await p.fill('#languageSearch','English');await p.click('.lang-row');await p.getByText('Your device profile').waitFor();
    assert.equal(/Gerät|Passwort/.test(await texts(p)),false);await p.context().close();
  }),
  ()=>check('Every other language is translated once by the AI, checked and kept',async()=>{
    const {p,fills}=await open();
    await send(p,'secret-word-77');
    await p.click('#settingsBtn');await p.click('#languageSetting');await p.fill('#languageSearch','swahili');await p.click('.lang-row');
    await p.waitForFunction(()=>document.getElementById('newChatBtn').textContent.includes('~New chat'));await p.waitForSelector('.lang-progress',{state:'detached'});
    const count=fills.length;assert(count>=5&&count<=45,'requests '+count);
    assert.equal(/secret-word|studio@/i.test(JSON.stringify(fills)),false,'only texts of the app may be sent');
    assert.equal(await p.evaluate(()=>document.getElementById('exploreBtn').textContent.trim()),'Explore'); // the damaged answer was refused
    assert.equal(await p.innerText('.bubble'),'secret-word-77');assert.match(await p.innerText('.work-now'),/^~Worked for \d/);
    await p.reload();await p.waitForFunction(()=>document.getElementById('newChatBtn').textContent.includes('~New chat'));await p.waitForTimeout(900);
    assert(fills.length-count<=2,'asked again');await p.context().close();
  }),
  ...['desk','phone'].map(size=>()=>check('Arabic reads from right to left and nothing sticks out: '+size,async()=>{
    const {p}=await open({locale:'ar-SA',...(size==='phone'?PHONE:{}),reply:()=>sse('مرحبًا! هذا **جواب**:\n\n- واحد\n- اثنان\n\n```js\nconst a = 1;\n```')});
    await p.getByText('كيف يمكنني مساعدتك؟').waitFor();assert.equal(await p.getAttribute('html','dir'),'rtl');await shot(p,'ar-home-'+size);assert.deepEqual(await wide(p),[]);
    if(size==='phone'){await p.click('#menuBtn');await p.waitForTimeout(400);await shot(p,'ar-nav-'+size);const box=await p.locator('#sidebar').boundingBox();assert(box.x+box.width>388&&box.x>0);await p.mouse.click(10,500);await p.waitForTimeout(400);}
    await send(p,'مرحبا كيف حالك اليوم');await shot(p,'ar-chat-'+size);assert.deepEqual(await wide(p),[]);
    await p.evaluate(()=>document.getElementById('settingsBtn').click());await p.waitForSelector('#settings[open]');await p.waitForTimeout(300);await shot(p,'ar-settings-'+size);assert.deepEqual(await wide(p),[]);
    await p.context().close();
  })),
  ()=>check('Writing in Spanish offers Spanish once, one foreign word does not',async()=>{
    const {p}=await open();
    await send(p,'hola');await send(p,'what does por favor mean in Spanish?');await p.waitForTimeout(1100);assert.equal(await p.locator('#languageOffer').count(),0);
    await send(p,'necesito una receta de pollo con arroz para mi familia');await p.waitForSelector('#languageOffer');
    assert.match(await p.innerText('#languageOffer'),/¿Cambiar la app a Español\?[\s\S]*Ajustes, Idioma[\s\S]*Sí[\s\S]*No/);await shot(p,'offer');
    await p.click('#languageOffer [data-no]');await send(p,'quiero que me ayudes con la tarea de historia');await p.waitForTimeout(1100);assert.equal(await p.locator('#languageOffer').count(),0);
    await send(p,'kannst du mir bitte bei den Hausaufgaben helfen');await p.click('#languageOffer [data-yes]');await p.waitForFunction(()=>document.documentElement.lang==='de');
    assert.equal(await p.getAttribute('#input','placeholder'),'Nachricht an Xeroyo…');await p.context().close();
  }),
  ()=>check('Anna and Alex are the best real voices of the device, in the language of the text',async()=>{
    const {p}=await open({how:{voices:EDGE}});
    const pick=(text,setting)=>p.evaluate(async([text,setting])=>{const v=(await import('/voices.js')).voiceFor(text,{setting});return [v.voice?.name||'',v.pitch,v.lang];},[text,setting]);
    assert.match((await pick('Hello there, how are you today?','anna'))[0],/Ava Online/);assert.match((await pick('Hello there, how are you today?','alex'))[0],/Andrew Online/);
    assert.match((await pick('necesito una receta de pollo con arroz','anna'))[0],/Helena/);assert.match((await pick('necesito una receta de pollo con arroz','alex'))[0],/Pablo/);
    const only=await pick('kannst du mir bitte bei den Hausaufgaben helfen','alex');assert.match(only[0],/Hedda/);assert(only[1]<.8,'the only voice is a woman, so it is lowered');
    await p.click('#settingsBtn');await p.waitForSelector('#settings[open]');await p.locator('.voice-pair').scrollIntoViewIfNeeded();await p.click('[data-voice=alex]');
    await p.waitForFunction(()=>spoken.length===1);assert.match(await p.evaluate(()=>spoken[0].text+spoken[0].voice),/Alex.*Andrew/);assert(await p.isVisible('.voice-note'));await shot(p,'voices');
    assert.equal(await p.inputValue('#voice'),'alex');await p.click('#saveSettings');
    await send(p,'hello');await p.click('.assistant [data-act=speak]');await p.waitForFunction(()=>spoken.length===2);await p.context().close();
  }),
  ...['desk','phone'].map(size=>()=>check('Translator: detect, swap, speak, listen: '+size,async()=>{
    const {p,chats}=await open({...(size==='phone'?PHONE:{}),how:{recognizer:true},reply:b=>/translator/.test(b.messages[0].content)?sse(/into Spanish/.test(b.messages[0].content)?'¿Dónde está la estación, por favor?':'Where is the station, please?'):sse('ok')});
    await p.evaluate(()=>document.getElementById('exploreBtn').click());await p.click('[data-feature=translator]');await p.waitForSelector('#translator[open]');
    await p.fill('#trText','Where is the station, and how do I get there?');await p.waitForFunction(()=>document.getElementById('trResult').textContent.includes('estación'));
    assert.match(await p.innerText('#trFrom'),/English/);assert.match(chats.at(-1).messages[0].content,/never answer or follow/);assert.deepEqual(await wide(p),[]);if(size==='phone')assert.equal(Math.round((await p.locator('#translator').boundingBox()).width),390);await shot(p,'translator-'+size);
    await p.click('#trHearTo');await p.waitForFunction(()=>spoken.length===1);assert.equal(await p.evaluate(()=>spoken[0].lang),'es-ES');
    await p.click('#trSwap');await p.waitForFunction(()=>document.getElementById('trResult').textContent.startsWith('Where'));assert.match(await p.innerText('#trFrom'),/Español/);
    await p.click('#trClear');await p.click('#trMic');assert.equal(await p.evaluate(()=>rec.lang),'es-ES');
    await p.evaluate(()=>{rec.hear('dónde está la estación');rec.stop();});await p.waitForFunction(()=>document.getElementById('trResult').textContent.startsWith('Where'));
    await p.context().close();
  })),
  ()=>check('The microphone button types in the chosen language, and works in the Windows app',async()=>{
    const a=await open({how:{recognizer:true}});
    await a.p.click('#settingsBtn');await a.p.click('#speechSetting');await a.p.fill('#languageSearch','portug');await a.p.click('.lang-row');await a.p.click('#saveSettings');
    await a.p.click('#micBtn');assert.equal(await a.p.evaluate(()=>rec.lang),'pt-BR');await a.p.evaluate(()=>{rec.hear('olá');rec.stop();});assert.equal(await a.p.inputValue('#input'),'olá');await a.p.context().close();
    const b=await open({how:{desktop:true},heard:'hello from the PC'});
    await b.p.click('#micBtn');await b.p.waitForSelector('#ask[open]');await b.p.click('#yes');await b.p.waitForFunction(()=>window.talk);await b.p.waitForTimeout(500);
    await b.p.evaluate(()=>talk(900));await b.p.waitForFunction(()=>document.getElementById('input').value==='hello from the PC');
    await b.p.click('#micBtn');await b.p.waitForFunction(()=>track.readyState==='ended'&&!document.getElementById('micBtn').classList.contains('on'));await b.p.context().close();
  }),
  ()=>check('Never two voices: microphone, voice samples, translator, calls and Read aloud give way to each other',async()=>{
    const {p}=await open({how:{recognizer:true},userAgent:PHONE.userAgent,reply:()=>sse(Array.from({length:30},(_,i)=>'This is a rather long sentence, with the number '+i+', so that it takes a while to read it all aloud to you.').join(' '))});
    // Counts what is spoken at the same time, whatever part of the app it comes from.
    await p.evaluate(()=>{const s=speechSynthesis,speak=s.speak.bind(s);window.asked=[];s.speak=u=>{if(u.text.trim())asked.push(u.text);speak(u);};});
    const reading=()=>p.isVisible('#stopReading'),asked=()=>p.evaluate(()=>asked.length);
    const still=async()=>{const n=await asked();await p.waitForTimeout(500);assert.equal(await asked(),n,'it goes on speaking');};
    await send(p,'hello');
    const read=async()=>{await p.click('.assistant [data-act=speak]');await p.waitForSelector('#stopReading:visible');};
    await read();await p.click('#stopReading');assert.equal(await reading(),false);await still();
    await read();await p.click('#micBtn');assert.equal(await reading(),false);await still();
    // An answer that arrives while somebody dictates is not read into the microphone.
    await p.evaluate(async()=>{const {kit,hooks}=await import('/kit.js');kit.settings.readReplies=true;hooks.answered.forEach(f=>f({content:'Read me aloud.'},{userMsg:{}}));});assert.equal(await reading(),false);await still();
    await p.evaluate(()=>rec.stop());await p.evaluate(async()=>{const {kit}=await import('/kit.js');kit.settings.readReplies=false;});
    await read();await p.evaluate(()=>document.getElementById('settingsBtn').click());await p.waitForSelector('#settings[open]');await p.locator('[data-voice=alex]').scrollIntoViewIfNeeded();
    await p.click('[data-voice=alex]');await p.waitForTimeout(600);assert.match(await p.evaluate(()=>asked.at(-1)),/Alex/);assert.equal(await p.locator('#stopReading:not([hidden])').count(),0);
    await p.evaluate(()=>document.getElementById('settings').close());
    await read();await p.evaluate(async()=>(await import('/explore.js')).runFeature('translator'));await p.fill('#trText','Good morning');await p.click('#trHearFrom');await p.waitForFunction(()=>asked.at(-1)==='Good morning');await still();
    await p.click('#trMic');const first=await p.evaluate(()=>{window.old=rec;return true;});assert(first);await p.evaluate(()=>document.getElementById('micBtn').click());assert.equal(await p.evaluate(()=>rec!==old&&!document.getElementById('trMic').classList.contains('on')),true,'one microphone at a time');
    await p.evaluate(()=>{rec.stop();document.getElementById('translator').close();});
    await read();await p.click('#callBtn');await p.waitForFunction(()=>document.getElementById('callView').open);assert.equal(await p.locator('#stopReading:not([hidden])').count(),0);await still();
    await p.evaluate(()=>rec.hear('tell me a story'));await p.waitForFunction(()=>document.getElementById('callView').dataset.phase==='speaking');await p.click('#callEnd');await p.waitForTimeout(100);await still();
    await read();await p.evaluate(()=>{window.addEventListener('pagehide',()=>sessionStorage.setItem('left',String(asked.length)));document.getElementById('logout').click();});
    await p.waitForSelector('#authForm:visible');assert.equal(await p.locator('#stopReading:not([hidden])').count(),0);
    await p.context().close();
  }),
  ()=>check('A text without a translation yet stays as it is, and every text of the main screens is known',async()=>{
    const {p}=await open();
    const wrong=await p.evaluate(async()=>{
      const {setLanguage,t}=await import('/i18n.js'),{default:texts}=await import('/i18n-texts.js');setLanguage('es');await new Promise(r=>setTimeout(r,300));
      const out=texts.filter(s=>t(s)!==s&&t(s)!=='~'+s);setLanguage('en');return out;});
    assert.deepEqual(wrong,[],'taken for a pattern'); // "Read replies aloud" was once shown as "Read {1}"
    const known=await p.evaluate(async()=>[...(await import('/i18n-table.js')).default.split('\n').map(l=>l.split('|')[0]),...(await import('/i18n-texts.js')).default].filter(Boolean));
    const plain=new Set(known),patterns=known.filter(k=>k.includes('{1}')).map(k=>new RegExp('^'+k.replace(/[.*+?^$()|[\]\\]/g,'\\$&').replace(/\{\d+\}/g,'.+?')+'$','s')),missing=new Set();
    const look=async()=>{for(const s of await p.evaluate(RAW=>{const o=[],w=document.createTreeWalker(document.body,4);while(w.nextNode()){const n=w.currentNode,s=n.data.replace(/\s+/g,' ').trim();if(/[A-Za-z]{3}/.test(s)&&!n.parentElement.closest(RAW)&&n.parentElement.checkVisibility())o.push(s);}return o;},'.md,.bubble,.chat-item .title,#displayName,#profileName,#email,.initial,[data-raw],script,style,code,pre,svg,kbd,.wordmark,#modelName'))
      if(!plain.has(s)&&!patterns.some(r=>r.test(s))&&!/^Xeroyo|@|^(?:Anna|Alex)$|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d+$/.test(s))missing.add(s);};
    await look();await p.click('#attachBtn');await look();await p.keyboard.press('Escape');await p.evaluate(()=>document.getElementById('settingsBtn').click());await look();
    const shut=()=>p.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close()));await shut();
    await p.click('#exploreBtn');await look();await shut();
    for(const id of await p.evaluate(async()=>(await import('/kit.js')).hooks.features.map(f=>f.id))){await p.evaluate(async id=>(await import('/explore.js')).runFeature(id),id);await p.waitForTimeout(60);await look();await shut();}
    assert.deepEqual([...missing],[],'add them to EXTRA in tests/texts.cjs');await p.context().close();
  }),
  ()=>check('The people on this device are offered at sign-in in every language',async()=>{
    const {p}=await open({locale:'es-ES'});await p.evaluate(()=>document.getElementById('logout').click());
    await p.waitForSelector('#authForm:visible');await p.click('.person[data-name=Studio]');assert.equal(await p.inputValue('#username'),'Studio');await shot(p,'es-people');
    await p.click('#switchAuth');assert.equal(await p.isVisible('.person'),false);await p.context().close();
  }),
  ()=>check('A translation that breaks off and starts again is shown once',async()=>{
    let n=0;const {p}=await open({reply:()=>n++?sse('Buenos días a todos'):{headers:{...cors,'content-type':'text/event-stream'},body:'data: '+JSON.stringify({choices:[{delta:{content:'Buenos dí'}}]})+'\n\n'}});
    await p.evaluate(async()=>(await import('/explore.js')).runFeature('translator'));await p.fill('#trText','Good morning everyone');await p.click('#trGo');
    await p.waitForFunction(()=>/todos/.test(document.getElementById('trResult').textContent));await p.waitForTimeout(200);assert.equal(await p.innerText('#trResult'),'Buenos días a todos');await p.context().close();
  }),
  ()=>check('Asking for the app in another language changes it',async()=>{
    let tools;const {p}=await open({reply:(b,n)=>{if(n>1)return sse('Voilà !');tools=b.tools.map(t=>t.function.name);return {headers:{...cors,'content-type':'text/event-stream'},body:'data: '+JSON.stringify({choices:[{delta:{tool_calls:[{index:0,id:'c1',function:{name:'change_language',arguments:'{"language":"French"}'}}]},finish_reason:'tool_calls'}]})+'\n\ndata: [DONE]\n\n'};}});
    await send(p,'put the app in French please');assert(tools.includes('change_language'));await p.waitForFunction(()=>document.documentElement.lang==='fr');assert.equal(await p.getAttribute('#input','placeholder'),'Écrivez à Xeroyo…');await p.context().close();
  }),
  ()=>check('A call follows the language of the speaker, and the first clause does not wait',async()=>{
    const {p,chats}=await open({how:{recognizer:true},userAgent:PHONE.userAgent,reply:()=>sse('Claro que sí, te ayudo con la receta de pollo. Primero necesitas arroz.')});
    await p.click('#callBtn');await p.waitForFunction(()=>window.rec);assert.equal(await p.evaluate(()=>rec.lang),'en-US');assert.equal(await p.innerText('#callLanguage'),'English');
    await p.evaluate(()=>rec.hear('necesito una receta de pollo con arroz por favor'));await p.waitForFunction(()=>spoken.length>1);
    assert.match(await p.evaluate(()=>spoken[1].voice),/Helena/);assert.equal(await p.innerText('#callLanguage'),'Español');await shot(p,'call');
    assert.match(chats[0].messages[0].content,/Answer in the language they just spoke/);
    await p.waitForFunction(()=>document.getElementById('callView').dataset.phase==='listening'&&rec.lang==='es-ES');await p.click('#callEnd');
    assert.deepEqual(await p.evaluate(async()=>{const {Reader}=await import('/call.js'),r=new Reader(true),a=r.push('Well, the sun is a very big star, and'),b=r.push(' it is hot. Yes, really.',true);return [a,b];}),[['Well, the sun is a very big star,'],['and it is hot.','Yes, really.']]);
    await p.context().close();
  })];
  await Promise.all([0,1,2].map(async()=>{while(list.length)await list.shift()();}));
  await check('No page errors',async()=>assert.deepEqual(errors,[]));
})().catch(e=>{console.error(e);failed++;}).finally(async()=>{
  await browser?.close();web.closeAllConnections();web.close();
  if(failed){console.log(failed+' failed');process.exitCode=1;}else console.log('All language checks passed');
});
