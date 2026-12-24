"""Device-only recovery and encrypted transfer. Simulated phone and PC, no external calls."""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
from functools import partial
import os,threading,secrets,base64
root=Path("test-output");root.mkdir(exist_ok=True)
server=ThreadingHTTPServer(("127.0.0.1",8787),partial(SimpleHTTPRequestHandler,directory="app"))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.getenv("XEROYO_CHROME") or None)
  errors=[]
  def page(mobile):
   p=b.new_page(viewport={"width":440,"height":956} if mobile else {"width":1300,"height":860},is_mobile=mobile,has_touch=mobile,reduced_motion="reduce")
   p.set_default_timeout(8000)
   p.on("pageerror",lambda err:errors.append(str(err)))
   p.route("**/*",lambda r:r.continue_() if r.request.url.startswith("http://127.0.0.1:8787/") else r.abort())
   p.goto('http://127.0.0.1:8787/');p.wait_for_timeout(300);return p
  phone=page(True);pc=page(False)
  name="Studio";email="studio@example.org";first=secrets.token_urlsafe(18);second=secrets.token_urlsafe(18)
  def submit(p,who,secret):
   p.fill('#username',who);p.fill('#password',secret);p.click('#enterBtn')
  def account():
   phone.tap('#moreBtn');phone.tap('#quickIdentity')
  def logout():
   phone.wait_for_timeout(200);account();phone.tap('#logout');phone.wait_for_selector('#forgot:visible')
  phone.fill('#email',email);phone.fill('#repeatPassword',first);submit(phone,name,first);phone.wait_for_selector('#app:visible')
  phone.fill('#input','123 + 200');phone.click('#sendBtn');phone.wait_for_selector('.assistant .md');phone.wait_for_timeout(500)
  account();phone.click('#recoverySetup');phone.fill('#keyAuth',first);phone.click('#makeKey button')
  phone.wait_for_selector('#keyValue:visible')
  key=phone.input_value('#keyValue');assert key.startswith('XRY1.')
  phone.click('#acceptKey');phone.wait_for_selector('#keySetup',state='hidden');phone.click('#accountClose')
  phone.fill('#input','8 + 9');phone.click('#sendBtn');expect(phone.locator('.assistant .md').last).to_have_text('17')
  logout()
  phone.tap('#forgot');phone.wait_for_selector('#deviceReset:visible')
  phone.screenshot(path=str(root/'Recovery-phone.png'))
  phone.fill('#deviceKey','XRY1.studio.'+'A'*43);phone.fill('#deviceNew',second);phone.fill('#deviceRepeat',second);phone.click('#deviceGo')
  expect(phone.locator('#deviceError')).to_contain_text('does not match')
  phone.fill('#deviceKey',key);phone.click('#deviceGo');phone.wait_for_selector('#deviceReset',state='hidden')
  submit(phone,name,first);expect(phone.locator('#authError')).to_contain_text('Check')
  phone.click('#forgot');phone.fill('#deviceKey',key);phone.fill('#deviceNew',first);phone.fill('#deviceRepeat',first);phone.click('#deviceGo')
  expect(phone.locator('#deviceError')).to_contain_text('does not match');phone.click('#deviceReset [data-dismiss]')
  submit(phone,email.upper(),second);expect(phone.locator('.assistant .md').last).to_have_text('17')
  print("PASS key creation, wrong key rejected, reset preserving chats, old password rejected, key single use, sign in by email")
  account();phone.tap('#sendBackup');phone.wait_for_selector('#transfer:visible');phone.screenshot(path=str(root/'Transfer-phone.png'))
  with phone.expect_download() as d:phone.click('#saveTransfer')
  data=Path(d.value.path()).read_bytes()
  for value in [key,email,second,first,'123 + 200']:assert value.encode() not in data
  phone.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.copied=t}})")
  phone.click('#copyBackup');expect(phone.locator('#transferIssue')).to_contain_text('copied')
  text=phone.evaluate("window.copied")
  assert text=='XRYBACKUP1.'+base64.b64encode(data).decode()
  pc.click('#pasteBackup');pc.fill('#pasteValue',text);pc.click('#pasteForm .btn-primary')
  expect(pc.locator('#username')).to_have_value('studio');pc.fill('#password',first);pc.click('#enterBtn')
  expect(pc.locator('#authError')).to_contain_text('backup was made')
  pc.fill('#password',second);pc.click('#enterBtn');expect(pc.locator('.assistant .md').last).to_have_text("17")
  expect(pc.locator('.assistant .md').first).to_have_text("323")
  pc.reload();pc.wait_for_selector('#forgot:visible');submit(pc,email,second);expect(pc.locator('.assistant .md').first).to_have_text("323")
  print("PASS encrypted file export, text transfer, wrong backup password rejected, PC import and email login after restart")
  assert not errors,errors
  b.close()
finally:server.shutdown();server.server_close()
