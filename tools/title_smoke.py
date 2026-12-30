"""Only verify packaged offline titles and exported filename. Do not play or advance the game."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,sys,hashlib,os,shutil
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from urllib.parse import quote
def find_chromium():
 env=os.environ.get('EAC_CHROMIUM')
 if env and Path(env).is_file():return env
 found=shutil.which('chromium') or shutil.which('chromium-browser') or shutil.which('google-chrome')
 if found:return found
 for candidate in (
  r'C:\Program Files\Google\Chrome\Application\chrome.exe',
  r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
  '/usr/bin/chromium',
 ):
  if Path(candidate).is_file():return candidate
 return '/usr/bin/chromium'
root=Path(sys.argv[1]).resolve()
name='泰拉：帝国时代'
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root/'play')))
Thread(target=server.serve_forever,daemon=True).start()
host='http://127.0.0.1:'+str(server.server_port)+'/'
report=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=find_chromium(),headless=True,args=['--no-sandbox'])
 for version in ['T098','T099_WIP']:
  f=root/'play'/version/(name+'.html')
  tab=b.new_page(viewport={'width':1280,'height':800})
  errors=[];external=[]
  tab.on('pageerror',lambda err:errors.append(str(err)))
  tab.on('request',lambda r:external.append(r.url) if r.url.startswith(('https://','http://')) and not r.url.startswith(host) else None)
  tab.goto(host+version+'/'+quote(f.name),wait_until='load')
  tab.locator('#new-game').wait_for(state='visible')
  title=tab.title()
  heading=tab.locator('header .brand div').evaluate('e=>e.firstChild.textContent')
  assert heading==title==name and not errors and not external,(title,heading,errors,external)
  assert '大地与冠冕' not in tab.locator('body').inner_text()
  report.append({'build':version,'title':title,'visibleBrand':heading,'chromium':b.version,'externalRequests':len(external),'startupPageErrors':len(errors),'html_sha256':hashlib.sha256(f.read_bytes()).hexdigest()})
  tab.close()
 b.close()
server.shutdown();server.server_close()
main=(root/'earth-and-crown/main.ts').read_text(encoding='utf-8')
assert "link.download='泰拉：帝国时代_'" in main
assert "const prefix='earth-and-crown:v7:save:'" in (root/'earth-and-crown/saves.ts').read_text(encoding='utf-8')
print(json.dumps({'localHttpStartupOnly':report,'exportFilenameSource':'泰拉：帝国时代_','storagePrefixUnchanged':True,'note':'No card acceptance, turn advance, save import or physical iPad test.'},ensure_ascii=False,indent=2))
