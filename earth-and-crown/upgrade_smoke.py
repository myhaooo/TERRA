"""Import an actual v0.1.14 campaign into the current packaged build."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
import tempfile,shutil,sys,json,os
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
old=Path(sys.argv[1]) if len(sys.argv)>1 else Path('../shared/downloads/大地与冠冕_v0.1.14.html')
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    for name,src in [('old',old),('current','dist/大地与冠冕.html')]:
        shutil.copyfile(src,Path(tmp)/(name+'.html'))
    server=ThreadingHTTPServer(('127.0.0.1',0),lambda *a,**kw:Quiet(*a,directory=tmp,**kw))
    Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path=find_chromium(),args=['--no-sandbox'])
    p=browser.new_page(viewport={'width':1024,'height':768},has_touch=True)
    p.set_default_timeout(4200)
    url=f'http://127.0.0.1:{server.server_port}/'
    def tap(selector):p.tap('#'+selector)
    def head(index=0):
        return p.evaluate("""i=>{
          const rows=JSON.parse(localStorage.getItem('earth-and-crown:v7:save:index'))
          return JSON.parse(localStorage.getItem(rows[i].key))
        }""",index)
    def save():
        tap('files');tap('save-copy')
        p.wait_for_selector('#save-message:text("已保存")')
        tap('saves form button')
    p.goto(url+'old.html')
    tap('new-game');tap('begin');tap('plus')
    tap('stock-open');tap('reserve');tap('seal');tap('stock-panel form button')
    save()
    original=head()
    assert original['schemaVersion']==1
    p.goto(url+'current.html')
    tap('files');tap('saved button:first-child')
    p.wait_for_selector('#saves',state='hidden')
    tap('stock-open')
    assert p.inner_text('#free')=='9' and p.inner_text('#held')=='12'
    tap('freight-open');tap('holds button')
    assert '在途 12' in p.inner_text('#freight-summary')
    tap('freight-next');tap('freight-close');save()
    updated=head()
    assert head(1)==original
    assert updated['schemaVersion']==2 and updated['turn']==2
    assert all(updated['camera'][k]==v for k,v in original['camera'].items()) and updated['campaignId']==original['campaignId']
    print('T015 v1 -> T021 v2 OK, seed',original['seed'])
    browser.close()
    server.shutdown()
