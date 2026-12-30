from playwright.sync_api import sync_playwright
from pathlib import Path
import json,os,shutil
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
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
data=json.load(open('atlas.json',encoding='utf-8'))
table=Path('content/v7/polities.json')
polities={n['id']: n for n in json.loads(table.read_text(encoding='utf-8'))} if table.exists() else {}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=find_chromium(),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1366,'height':820})
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_default_timeout(3500)
 page.goto(url)
 page.screenshot(path='dist/预览.png')
 get=lambda q:page.locator(q).inner_text()
 print(errors,get('#count'),get('#city'))
 assert get('#city')=='林贡斯' and '64 , 108' in get('#coords')
 assert not page.is_visible('#profile')
 assert not page.is_visible('#turn-bar')
 box=page.locator('#map').bounding_box()
 scale=min(box['width']/384.5,box['height']/(256*.75**.5))
 page.mouse.click(box['x']+box['width']/2+(317.5-384.5/2)*scale,box['y']+box['height']/2+8.5*.75**.5*scale)
 assert get('#city')=='维杜尼亚',get('#city')
 page.click('#plus')
 assert get('output')=='150%'
 before=page.locator('#map').screenshot()
 page.mouse.move(800,400);page.mouse.down();page.mouse.move(870,440);page.mouse.up()
 assert page.locator('#map').screenshot()!=before
 page.click('#reset')
 assert get('output')=='100%'
 for y in ['1029','1096']:
  page.click('[data-map="'+y+'"]')
  page.wait_for_selector('[data-map="'+y+'"][aria-pressed=true]')
  if y=='1096':
   assert get('#city')=='圣骏堡' and '540 , 94' in get('#coords') and '509' in get('#count')
  for n in data[y]['countries']:
   page.select_option('#nation',n['id'])
   t=next(c for c in data[y]['cities'] if c['id']==n['seat'])
   assert get('#city')==t['name'] and 'undefined' not in get('aside')
   previous=(get('aside'),get('output'))
   page.click('#archives')
   if polities:
    row=polities[n['id']]
    assert get('#profile-name')==n['name']+' · '+y+' 年' and int(y) in row['era']
    assert all(get('#'+key)==row[key] for key in ['factions','system','objective'])
    assert '19 个政权' in get('#diagnostic')
   else:
    assert 'polities.json' in get('#diagnostic') and not page.is_visible('#profile-body')
   page.click('#profile button')
   assert not page.is_visible('#profile') and (get('aside'),get('output'))==previous
 page.fill('#query','圣骏堡');page.press('#query','Enter')
 assert get('#city')=='圣骏堡'
 page.click('[data-map="1029"]')
 page.wait_for_selector('[data-map="1029"][aria-pressed=true]')
 assert '360' in get('#count') and get('#city')=='林贡斯'
 page.evaluate("document.querySelector('nav button').dataset.map='9999'")
 page.click('nav button')
 assert page.is_visible('#error') and '360' in get('#count') and get('#city')=='林贡斯'
 page.reload()
 assert get('#date')=='1029 年 8 月 1 日'
 page.select_option('#nation','VIC')
 page.fill('#query','林贡斯');page.press('#query','Enter')
 page.click('#plus')
 def current():
  # Compare the rendered map itself, excluding hover styles on overlaid controls.
  return (get('#date'),get('#country'),get('#city'),get('output'),page.eval_on_selector('#map','c=>c.toDataURL()'))
 original=current()
 page.click('#new-game')
 page.click('#scenarios button:last-child')
 assert page.locator('#actor option').count()==18 and not page.locator('#actor option[value="GAU"]').count()
 page.eval_on_selector('#actor',"""s=>{s.add(new Option('高卢','GAU'));s.value='GAU';s.dispatchEvent(new Event('change'))}""")
 page.wait_for_selector('#setup-status:text("该年代无法选择")')
 assert page.is_disabled('#begin')
 page.click('#cancel-start')
 assert current()==original
 # Hold a background validation until after its dialog is gone.
 page.evaluate("""() => {
  window.originalIdle=window.requestIdleCallback;
  window.requestIdleCallback=fn=>{window.held=fn}
 }""")
 page.click('#new-game')
 page.click('#scenarios button:last-child')
 assert page.is_disabled('#begin')
 page.keyboard.press('Escape')
 page.evaluate("()=>{window.requestIdleCallback=window.originalIdle;window.held()}")
 assert current()==original
 for _ in range(2):
  for i,code,capital,date in [(2,'SAM','察帕特','1096 年 11 月 1 日'),(1,'GAU','林贡斯','1029 年 8 月 1 日')]:
   page.click('#new-game')
   page.click('#scenarios button:nth-child('+str(i)+')')
   page.select_option('#actor',code)
   page.wait_for_selector('#begin:enabled')
   assert capital in get('#capital') and date!=get('#date')
   page.click('#begin')
   assert get('#date')==date and get('#city')==capital
   assert '第 1 回合' in get('#turn-info')
   if i==2:
    page.click('#advance')
    assert get('#date')=='1096 年 11 月 6 日'
 page.eval_on_selector('#advance','b=>{for(let i=0;i<24;i++)b.click()}')
 assert get('#date')=='1029 年 12 月 1 日' and '第 25 回合' in get('#turn-info')
 page.click('#archives')
 page.click('#profile button')
 page.click('#plus')
 original=current()
 page.click('nav [data-map="1096"]')
 page.click('#cancel-start')
 assert current()==original
 page.eval_on_selector('#advance','b=>{for(let i=0;i<137;i++)b.click()}')
 assert get('#date')=='1031 年 10 月 26 日' and '第 162 回合 · 6 天'==get('#turn-info')
 page.click('#advance')
 assert get('#date')=='1031 年 11 月 1 日'
 page.set_viewport_size({'width':390,'height':844})
 page.reload()
 page.click('#new-game')
 page.click('#scenarios button:last-child')
 page.wait_for_selector('#begin:enabled')
 assert page.eval_on_selector('#setup','d=>d.scrollWidth<=d.clientWidth')
 page.locator('#setup').screenshot(path='dist/开局预览.png')
 page.click('#begin')
 page.click('#advance')
 assert get('#date')=='1096 年 11 月 6 日'
 assert page.eval_on_selector('#turn-bar','bar=>{const a=bar.getBoundingClientRect(), b=document.querySelector(".controls").getBoundingClientRect();return a.right<=b.left||a.bottom<=b.top}')
 page.click('#archives')
 assert page.is_visible('#profile')
 page.keyboard.press('Escape')
 assert not page.is_visible('#profile')
 assert page.evaluate("document.body.scrollWidth<=390")
 assert not errors,errors
 print('OK')
