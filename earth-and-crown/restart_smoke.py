"""Full campaign camera and account isolation across Chromium processes."""
from threading import Thread
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from tempfile import TemporaryDirectory
from pathlib import Path
import os, shutil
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

server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/dist/大地与冠冕.html'
with TemporaryDirectory() as folder,sync_playwright() as pw:
    def launch():
        ctx=pw.chromium.launch_persistent_context(folder,executable_path=find_chromium(),
            args=['--no-sandbox'],viewport={'width':1024,'height':768},has_touch=True)
        p=ctx.pages[0]
        p.goto(url)
        return ctx,p
    def saved():
        p.tap('#files');p.tap('#save-copy')
        p.wait_for_selector('#save-message:text("已保存")')
        p.tap('#saves form button')
        return p.evaluate("""()=>{
          const dir=JSON.parse(localStorage.getItem('earth-and-crown:v7:save:index'))
          return JSON.parse(localStorage.getItem(dir[0].key))
        }""")
    ctx,p=launch()
    records=[]
    for i in [0,1]:
        p.tap('#new-game')
        if i:p.tap('#scenarios button:last-child')
        p.tap('#begin')
        p.set_viewport_size(dict(width=768,height=1024) if i else dict(width=1024,height=768))
        if i:p.tap('#plus');p.tap('#plus')
        p.mouse.move(545,354);p.mouse.down();p.mouse.move(612,391);p.mouse.up()
        before=saved()
        p.tap('#industry');p.tap('#industry-panel button')
        p.tap('#stock-open');p.tap('#stock-panel form button')
        assert saved()==before
        assert p.evaluate("document.body.scrollWidth<=innerWidth")
        records.append(before)
    ctx.close()
    ctx,p=launch()
    for i in [0,1]:
        p.tap('#files')
        p.locator('#saved button').filter(has_text=str(records[i]['map'])+' · 第').first.tap()
        p.wait_for_selector('#saves',state='hidden')
        assert saved()==records[i]
    print('campaign restart OK',[(s['map'],s['actor'],s['seed'],s['camera']['zoom']) for s in records])
    ctx.close()
