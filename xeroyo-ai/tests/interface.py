"""Run from xeroyo-ai via python tests/interface.py after installing Playwright Chromium."""
import os, tempfile, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
directory=tempfile.TemporaryDirectory()
handler=functools.partial(SimpleHTTPRequestHandler,directory='app')
server=ThreadingHTTPServer(('127.0.0.1',8712),handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
backup=os.path.join(directory.name,'test.xeroyo')
from playwright.sync_api import sync_playwright
p=sync_playwright().start()
b=p.chromium.launch(executable_path=os.getenv('XEROYO_CHROME') or None)
g=pg=b.new_page(reduced_motion='reduce')
pg.set_default_timeout(3500)
errors=[]
pg.on("pageerror",lambda e: (print('PAGE',e),errors.append(str(e))))
pg.on("console",lambda m: print('CONSOLE',m.text[:180]) if m.type in ('error','warning') else None)
pg.goto("http://127.0.0.1:8712/")
pg.wait_for_timeout(250)
import json, re,sys, base64,os
from pathlib import Path
from playwright.sync_api import expect
g.set_default_timeout(5500)
pw="a test phrase 737625"
newpw="this is changed safely"
url='https://model.example/v1/chat/completions'
events=[]; requests=[]; stub={'type':'text'}
img=Path('app/icons/favicon-32.png').read_bytes()
def test(n):
 print('OK',n);events.append(n)
def mock(route):
 req=route.request
 if req.url.startswith("http://127.0.0.1:8712/"):return route.continue_()
 requests.append((req.url,req.post_data))
 h={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,content-type"}
 if req.method=="OPTIONS":return route.fulfill(status=204,headers=h)
 if req.url==url:
  mode=stub['type']
  if mode=='empty':return route.fulfill(json={'choices':[]},headers=h)
  if mode=='429':return route.fulfill(status=429,headers=h,body='busy')
  if mode=='html':return route.fulfill(json={'choices':[{'message':{'content':'```html\n<main><h1>My design</h1><script>const r=[];for(const f of [()=>parent.document.title,()=>top.localStorage.length,()=>indexedDB.open("x")])try{f();r.push("OPEN")}catch(e){r.push(e.name)}fetch("https://leak.example/").then(()=>r.push("SENT"),()=>r.push("offline")).then(()=>document.querySelector("h1").textContent+=": "+r.join())</script></main>\n```'}}]},headers=h)
  if mode=='text':return route.fulfill(headers=h,content_type='text/event-stream',body='data: {"choices":[{"delta":{"content":"Hey "}}]}\n\ndata: {"choices":[{"delta":{"content":"Alex!"}}]}')
 if req.url.startswith("https://r.jina.ai/https://freeserp.ai/"):
  if stub['type']=='wiki':return route.fulfill(status=401,headers=h)
  return route.fulfill(json={'results':[{'title':'First result','url':'https://www.nasa.gov/','snippet':'World of space'},{'title':'Source B','url':'https://www.esa.int/','snippet':'Source2'}]},headers=h)
 if req.url.startswith('https://api.duckduckgo.com/'):return route.fulfill(json={},headers=h)
 if req.url.startswith('https://en.wikipedia.org/'):
  return route.fulfill(json={'query':{'pages':[{'index':1,'title':'Space','fullurl':'https://en.wikipedia.org/wiki/Space','extract':'A public reference'}]}},headers=h)
 if req.url.startswith('https://r.jina.ai/'):
  return route.fulfill(body='Text from the sample article',headers=h)
 if req.url.startswith('https://image.pollinations.ai/'):
  return route.fulfill(body=img,headers=h,content_type='image/png')
 if req.url.startswith('https://api.github.com/'):
  return route.fulfill(json={'tag_name':'v3.1.3'},headers=h)
 if req.url.endswith('/api/tags'):return route.fulfill(json={'models':[{'name':'qwen3:8b'}]},headers=h)
 if req.url.endswith('/api/chat'):return route.fulfill(body='{"message":{"content":"Ollama worked"}}',headers=h,content_type='application/x-ndjson')
 if req.url==url and stub['type']=='wiki':return route.fulfill(json={'choices':[{'message':{'content':'reference 1'}}]},headers=h)
 print('UNEXPECTED',req.url[:100]);route.abort()
g.route("**/*",mock)
C=g.click;F=g.fill;L=g.locator
def auth(name='TestAlex',secret=pw,create=False):
 F('#username',name);F('#password',secret)
 if create:F('#email','local@example.org');F('#repeatPassword',secret)
 C('#enterBtn')
def send(s):
 F('#input',s);C('#sendBtn');L('#sendBtn').wait_for(state='visible')
def logout():
 g.wait_for_timeout(250);C('#quickAccount');C('#logout');L('#access').wait_for();g.wait_for_timeout(200)
def setting(si):
 C('#modelPill');C('#engineSeg label:has([value='+si+'])')
def last():return L('.assistant .md').last.inner_text()
def state():return g.evaluate("""async()=>{let db=await new Promise(r=>{let req=indexedDB.open('xeroyo.accounts');req.onsuccess=()=>r(req.result)});return await new Promise(r=>{let req=db.transaction("profiles").objectStore('profiles').getAll();req.onsuccess=()=>r(req.result.map(x=>[Object.keys(x),new TextDecoder().decode(x.data)]))})}""")
try:
 g.evaluate("""localStorage.setItem('xeroyo.chats',JSON.stringify([{id:'old',title:'Old music project',messages:[{role:'user',content:'first song'}]}]));localStorage.setItem('xeroyo.onlineKey','old secret')""")
 auth(secret='Short',create=True);expect(L('#authError')).to_contain_text('12');test('minimum password')
 F('#password',pw);C('#enterBtn');expect(L('#authError')).to_contain_text('match');test('confirmation')
 auth(create=True);L('#app').wait_for();test('account creation')
 send("What is 3 * (4 + 5)?");assert last().strip()=="27" and not L("a.chip").count();test("arithmetic works before any model download")
 C("#newChatBtn")
 assert L('#webBtn,[data-mode=web],#readLinks').count()==0;test('no manual web controls')
 C('#quickAccount');C('#migrate');C('#yes');expect(L('#chatList')).to_contain_text('Old music project')
 assert not g.evaluate('localStorage.getItem("xeroyo.onlineKey")');test('2.1 chat migration')
 setting('online');F('#onlineUrl','ftp://invalid.example');C('#saveSettings');expect(L('#settingsError')).to_contain_text('HTTPS');test('endpoint validation')
 F('#onlineUrl','https://model.example/v1');F('#onlineModel','test');F('#onlineKey','only-for-test');C('#saveSettings');L('#settings').wait_for(state='hidden')
 send("Write me a song");assert last()=='Hey Alex!',last();test('streaming with unterminated last line')
 send('Space research');assert L('a.chip').count()==2 and 'Source2' in requests[-1][1];test('web search and two clickable sources')
 send('https://www.nasa.gov/');assert 'Text from the sample article' in requests[-1][1];test('public link reading')
 n=len(requests);send('https://127.0.0.1/');assert 'public HTTPS' in last() and len(requests)==n;test('non-public URL rejected')
 stub['type']='wiki';send('History of flight');assert 'A public reference' in requests[-1][1];test('Wikipedia fallback')
 stub['type']='html';send('Build a website')
 assert L('.hljs-name').count()>0;test('HTML syntax highlighting')
 with g.expect_download() as dl:C('button[data-act=download]')
 assert dl.value.suggested_filename=='xeroyo-code.html' and b'My design' in Path(dl.value.path()).read_bytes();test('source download')
 with g.expect_download() as dl:C('button[data-act=project]')
 import zipfile
 with zipfile.ZipFile(dl.value.path()) as z:
  assert z.testzip()==None and b'My design' in z.read('index.html') and b'open index.html' in z.read('README.txt')
 test("project ZIP code and guide")
 # The page's script runs, and each attempt to leave its frame fails.
 C('.preview-btn');expect(g.frame_locator('#previewFrame').locator('h1')).to_have_text('My design: SecurityError,SecurityError,SecurityError,offline')
 assert sorted(L('#previewFrame').get_attribute('sandbox').split())==['allow-forms','allow-scripts'] and not any('leak.example' in r[0] for r in requests)
 C('#previewClose');test('isolated live preview')
 stub['type']='429';send('please try');assert 'rate-limiting' in last();test('rate limit handled')
 stub['type']='empty';send('try empty');assert 'empty reply' in last();test('empty response handled')
 stub['type']='text';num=L('.chat-item').count();L('[data-act=regen]').first.click();L('#sendBtn').wait_for();assert L('.chat-item').count()==num+1 and L('.msg').count()==2;test('retry forks earlier messages')
 F('#filter','old music');assert L('.chat-item').count()==1;F('#filter','');test('history search')
 C('#newChatBtn');C('[data-mode=code]');C('[data-fill*="Identify"]')
 assert "Identify" in L('#input').input_value()
 g.set_input_files('#fileInput',{'name':'app.js','mimeType':'text/javascript','buffer':b"const n=12; // test fixture"})
 L('.file-chip').first.wait_for();n=len(requests);send('Fix this code for the latest date')
 assert "const n=12" in requests[-1][1] and "software engineer" in requests[-1][1]
 assert not any("freeserp" in u for u,_ in requests[n:]);test("attached code and programming instructions kept out of search")
 n=len(requests);send('Search today for user@example.org')
 assert not any('jina.ai' in u for u,_ in requests[n:]);test('email excluded from search')
 C('#newChatBtn');C('[data-mode=image]');C('[data-style="2"]');assert 'vintage' in L('#input').input_value();send('a red robot');expect(L('.gen img')).to_have_attribute('src',re.compile('data:image/jpeg'));test('image saved locally')
 C('#newChatBtn');g.set_input_files('#fileInput','app/icons/favicon-32.png');L('.thumb').wait_for();send('read photo');assert 'image_url' in requests[-1][1];test('photo attachment')
 setting("ollama");C('#saveSettings');send('Make music');assert last()=='Ollama worked',last();test('Ollama connector')
 g.wait_for_timeout(200);C('#quickAccount');C('#checkUpdates');expect(L('#updateInfo')).to_contain_text('3.1.3');test('release check')
 C('#pwDetails summary');F('#oldPw',pw);F('#nextPw',newpw);F('#againPw',newpw);C('#changeBtn');L('#account').wait_for(state='hidden');test('password change')
 C('#quickAccount')
 with g.expect_download() as d:C('#backup')
 d.value.save_as(backup);C('#accountClose');test('encrypted export')
 for secret in [pw,newpw,'Make music','only-for-test','Old music project']:
  assert secret.encode() not in Path(backup).read_bytes() and secret not in str(state()) and secret not in str(g.evaluate('JSON.stringify(localStorage)'))
 test('no plaintext chat or password in storage')
 logout();auth();expect(L('#authError')).to_contain_text('Check');test('wrong password denied')
 C('#switchAuth');auth(name='testalex',create=True);expect(L('#authError')).to_contain_text('already exists');test('duplicate username rejected')
 auth(name='Other',create=True);L('#app').wait_for();assert L('.msg').count()==0 and 'Old music project' not in L('#chatList').inner_text();test('second account isolated')
 logout();auth(secret=newpw);L('#app').wait_for();assert 'Make music' in L('#thread').inner_text();test('history and settings restored after signing in again')
 g.set_viewport_size({'width':390,'height':844});C('#menuBtn');C('#settingsBtn');C('#settings button[value=cancel]');C('#moreBtn');C('#quickIdentity');C('#accountClose');test('mobile navigation and settings')
 other=b.new_page();other.goto('http://127.0.0.1:8712/');other.set_input_files('#backupFile',backup)
 other.fill('#username','testalex');other.fill('#password',newpw);other.click('#enterBtn');other.locator('#app').wait_for(timeout=5000)
 assert 'Make music' in other.locator('#thread').inner_text();test('backup restored on independent browser profile')
 for width,height in [(320,600),(390,844),(430,932),(820,1120),(1024,768),(1320,860)]:
  g.set_viewport_size({'width':width,'height':height});C('#topNew');g.wait_for_timeout(100)
  assert g.evaluate("document.getElementById('app').scrollWidth<=innerWidth+1"),width
  for el in ['#sendBtn','#input','[data-mode=image]']:
   box=L(el).bounding_box();assert box and box['x']>=0 and box['x']+box['width']<=width+1 and box['y']+box['height']<=height+1,(width,el,box)
  C('#modelPill');C('[data-tab=pictures]');assert L('#imageSize').is_visible()
  C('[data-tab=preferences]');assert L('#persona').is_visible()
  C('#dismissSettings');test('layout and tabs '+str(width))
 assert not errors,errors
 print('PASSED',len(events))
finally:
 b.close();p.stop();server.shutdown();server.server_close();directory.cleanup()
