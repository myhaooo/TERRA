"""Browser-level exercise with a new Chromium process on the same origin."""
import json, os, shutil, tempfile
from pathlib import Path
from threading import Thread
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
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
errors=[]
with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    def launch():
        ctx=pw.chromium.launch_persistent_context(folder,executable_path=find_chromium(),
             args=['--no-sandbox'],viewport={'width':1024,'height':768},has_touch=True)
        p=ctx.pages[0]
        p.set_default_timeout(4000)
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.goto(url)
        return ctx,p

    def balance():
        return [int(p.inner_text('#'+k)) for k in ('physical','held','free')]

    def position():
        return [p.inner_text(k) for k in ['#city','#turn-info','#country','output']]+[p.eval_on_selector('#map','m=>m.toDataURL()')]

    ctx,p=launch()
    p.tap('#new-game')
    p.tap('#begin')
    p.fill('#query','维杜尼亚')
    p.press('#query','Enter')
    assert '未获情报' in p.inner_text('#details')
    p.fill('#query','兰斯')
    p.press('#query','Enter')
    assert p.inner_text('#city')=='兰斯'
    old=position()
    p.tap('#stock-open')
    assert balance()==[21,0,21] and '可用 9' in p.inner_text('#estimate')
    p.fill('#amount','22')
    assert p.is_disabled('#reserve') and '不足' in p.inner_text('#estimate')
    p.fill('#amount','12')
    p.dblclick('#reserve')
    assert balance()==[21,12,9] and p.locator('#order-log li').count()==1
    p.locator('#stock-panel').screenshot(path='dist/军需预留.png')
    p.tap('#stock-panel form button')
    assert old==position() and '待锁定 12' in p.inner_text('#stock-open')
    p.tap('#advance')
    assert p.is_visible('#stock-panel') and '第 1 回合' in p.inner_text('#turn-info')
    key='earth-and-crown:v7:supply-log'
    record=p.evaluate('k=>localStorage.getItem(k)',key)
    print('seed',json.loads(record)['scenario']['seed'])
    ctx.close()

    ctx,p=launch()
    p.tap('#new-game')
    p.tap('#recover')
    p.tap('#stock-open')
    assert balance()==[21,12,9] and p.evaluate('k=>localStorage.getItem(k)',key)==record
    p.tap('#release')
    assert balance()==[21,0,21]
    p.tap('#reserve')
    p.tap('#seal')
    assert not p.is_visible('#release')
    p.tap('#stock-panel form button')
    p.tap('#advance')
    assert p.inner_text('#date')=='1029 年 8 月 6 日'
    p.tap('#stock-open')
    assert balance()==[21,12,9] and p.locator('#order-log li').count()==4
    p.tap('#stock-panel form button')
    p.tap('#new-game')
    p.tap('#scenarios button:last-child')
    p.tap('#begin')
    p.tap('#stock-open')
    assert p.inner_text('#held')=='0' and p.inner_text('#free')==p.inner_text('#physical')
    assert p.locator('#order-log li').count()==0
    assert not errors,errors
    ctx.close()
    print('T006 OK')
server.shutdown()

