from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
from pathlib import Path
import json,os,shutil,sys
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
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/dist/大地与冠冕.html'
pw=sync_playwright().start()
browser=pw.chromium.launch(executable_path=find_chromium(),args=['--no-sandbox'])
p=browser.new_page(viewport={'width':1280,'height':800},has_touch=True)
errors=[]
p.on('pageerror',lambda error:errors.append(str(error)))
p.set_default_timeout(4200)
click=p.click
get=p.inner_text
def run(card):
    if len(sys.argv)>1 and card not in sys.argv[1:]:return False
    p.goto(__import__('os').environ.get('EAC_TEST_URL',url));p.wait_for_function('document.querySelector("#city").textContent.length>0');p.evaluate('localStorage.clear()')
    return True
def ok(card):
    assert not errors,errors
    print(card,'OK')
def start():
    click('#new-game');click('#begin')
def search(q):
    p.fill('#query',q);p.press('#query','Enter')
def save():
    click('#files');click('#save-copy')
    p.wait_for_selector('#save-message:text("已保存")')
    click('#saves form button')
if run('T007'):
    start();search('兰斯');click('#plus')
    zoom=get('output')
    save()
    click('#stock-open');click('#reserve');click('#stock-panel form button')
    save()
    old=p.evaluate("localStorage.getItem('earth-and-crown:v7:supply-log')")
    p.evaluate("""raw=>{localStorage.setItem('earth-and-crown:v7:latest-supply-exercise',raw);
    localStorage.removeItem('earth-and-crown:v7:supply-log')}""",old)
    p.reload();click('#new-game');click('#recover');click('#stock-open')
    assert get('#free')=='9'
    click('#release');click('#stock-panel form button')
    assert p.evaluate("localStorage.getItem('earth-and-crown:v7:latest-supply-exercise')")==old
    click('#files');click('#saved button:first-child')
    p.wait_for_selector('#saves',state='hidden')
    assert get('output')==zoom and get('#city')=='兰斯'
    click('#stock-open');assert get('#free')=='9'
    click('#seal');click('#stock-panel form button');click('#advance')
    save()
    click('#files')
    head='earth-and-crown:v7:save:index'
    latest=p.evaluate('k=>JSON.parse(localStorage.getItem(k))[0].key',head)
    clean=p.evaluate('k=>JSON.parse(localStorage.getItem(k))',latest)
    p.evaluate('k=>localStorage.setItem(k,"bad")',latest)
    click('#saved button:first-child')
    p.wait_for_selector('#save-message:text("已退到")')
    assert '第 1 回合' in get('#turn-info')
    p.evaluate("""() => {window.orig=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){
    if(k.endsWith(':index'))throw Error('写入中断');return window.orig.call(this,k,v)}}""")
    click('#save-copy');p.wait_for_selector('#save-message:text("旧档保留")')
    assert p.evaluate('k=>JSON.parse(localStorage.getItem(k)).length',head)==3
    p.evaluate('()=>{Storage.prototype.setItem=window.orig}')
    for raw,token in [(dict(json.loads(old),turn=None),'损坏'),(dict(clean,camera={**clean['camera'],'id':'G1'}),'无法映射地点'),(dict(clean,extra=0),'extra')]:
        if raw.get('turn') is None: del raw['turn'];token='turn'
        p.set_input_files('#import',{'name':'test.json','mimeType':'application/json','buffer':json.dumps(raw).encode()})
        p.wait_for_function('t=>document.querySelector("#save-message").innerText.includes(t)',arg=token)
    click('#saved button:last-child');click('#stock-open')
    assert get('#free')=='21'
    click('#stock-panel form button')
    click('#reset')
    p.mouse.move(780,375);p.mouse.down();p.mouse.move(840,405);p.mouse.up()
    def saved_view():
        return p.evaluate('''()=>{
          const item=JSON.parse(localStorage.getItem('earth-and-crown:v7:save:index'))[0]
          return JSON.parse(localStorage.getItem(item.key)).camera
        }''')
    save()
    original=saved_view()
    assert original['zoom']==1 and original['cx']!=192.25
    click('#reset');click('#files');click('#saved button:first-child')
    p.wait_for_selector('#saves',state='hidden')
    save()
    assert saved_view()==original
    ok('T007')

def gridpoint(x,y,width,height):
    b=p.locator('#map').bounding_box()
    s=min(b['width']/(width+.5),b['height']/(height*.75**.5))
    return (b['x']+b['width']/2+(x+.5+(y%2)*.5-(width+.5)/2)*s,b['y']+b['height']/2+((y+.5)-height/2)*.75**.5*s)
if run('T008'):
    for y in [126,127]:
        p.mouse.click(*gridpoint(186,y,384,256))
        assert get('#cell').startswith(f'186 , {y} ')
    ok('T008')
if run('T009'):
    x,y=gridpoint(177,136,384,256)
    counts=[]
    for _ in range(3):
        p.mouse.click(x,y)
        assert get('#cell').startswith('177 , 136 '),get('#cell')
        counts.append(int(p.get_attribute('#map','data-blocks')))
        p.mouse.wheel(0,-650)
        p.wait_for_timeout(180)
    assert counts[0]>counts[-1] and counts[0]==24,counts
    print('visible',counts)
    for a,b in [(0,0),(383,0),(0,255),(383,255)]:
        click('#reset')
        x,y=gridpoint(a,b,384,256)
        p.mouse.move(x,y);p.mouse.wheel(0,-1600);p.wait_for_timeout(130)
        p.mouse.click(x,y)
        assert get('#cell').startswith(f'{a} , {b} '),get('#cell')
    click('#reset');assert get('output')=='100%'
    ok('T009')
def layer(mode,edges=True):
    click('#layers');p.select_option('#cover',mode)
    p.set_checked('#boundaries',edges);click('#layer-panel form button')
def change_map(year):
    click(f'nav [data-map="{year}"]')
    p.wait_for_selector(f'nav [data-map="{year}"][aria-pressed="true"]')
if run('T010'):
    for y in [1029,1096,1029]:
        change_map(y)
        a=get('#country'),get('#count'),get('#city')
        pixels=lambda:p.eval_on_selector('#map','m=>m.toDataURL()')
        before=pixels()
        layer('terrain',False)
        assert before!=pixels()
        layer('realm')
        from PIL import Image,ImageChops
        import io,base64
        def decode(s):return Image.open(io.BytesIO(base64.b64decode(s.split(',')[1]))).convert('RGB')
        diff=ImageChops.difference(decode(before),decode(pixels()))
        assert max(v for _,v in diff.getextrema())<=4,diff.getextrema()
        assert (get('#country'),get('#count'),get('#city'))==a
    ok('T010')
if run('T011'):
    search('西钟大桥')
    assert get('#city')=='凡尔登' and '行政' in get('#rights')
    change_map(1096);search('维杜尼亚')
    assert get('#city')=='崔林特尔梅'
    search('伦蒂尼姆')
    assert '军事委员会' in get('#rights')
    p.evaluate("()=>{for(const n of [1,0,1,0])document.querySelectorAll('nav button')[n].click()}")
    p.wait_for_selector('nav [data-map="1029"][aria-pressed="true"]')
    assert get('#city')=='林贡斯' and not p.is_visible('#hits')
    ok('T011')
if run('T012'):
    for mode in ['food','timber','iron','ore']:
        layer(mode)
        p.mouse.click(*gridpoint(64,108,384,256))
        assert '/9' in get('#cell')
    click('#layers');p.select_option('#hubs','G23')
    assert get('#city')=='朗斯'
    search('兰斯');click('#industry')
    assert '军需 21' in get('#industry-info') and '民用工厂 2' in get('#industry-info')
    click('#industry-panel button')
    change_map(1096);search('圣骏堡');click('#industry')
    assert '军需 22' in get('#industry-info')
    ok('T012')

if run('T013'):
    click('#routes')
    assert p.locator('#from option').count()==485
    click('#example')
    assert '49 格' in get('#distance') and '9 回合' in get('#distance'),get('#distance')
    click('#swap')
    assert '49 格' in get('#distance') and '帕绍' in get('#legs')
    click('#legs button:first-child')
    assert p.is_visible('#trace') and get('output')!='100%'
    click('#trace');click('#pick-to');search('帕绍')
    assert '0 格' in get('#distance')
    click('#example');click('#follow')
    assert '兰斯 → 帕绍 · 49 格' in get('#trace')
    def gold_pixels():
        return p.eval_on_selector('#map','''m=>{
          const pixels=m.getContext('2d').getImageData(0,0,m.width,m.height).data
          let n=0
          for(let i=0;i<pixels.length;i+=4)
            if(pixels[i]===255 && pixels[i+1]===219 && pixels[i+2]===105)n++
          return n
        }''')
    highlighted=gold_pixels()
    click('#trace');click('#erase')
    assert highlighted>gold_pixels()+50
    change_map(1096);click('#routes')
    assert p.locator('#from option').count()==613 and not p.is_visible('#example')
    p.select_option('#from','YEN02');p.select_option('#to','URS07')
    assert '17 格' in get('#distance')
    click('#follow')
    assert '龙门' in get('#trace')
    ok('T013')

if run('T014'):
    click('#routes');click('#example');click('#conditions > summary');click('#gate-B3')
    assert '110 格' in get('#distance') and '19 回合' in get('#distance')
    click('#gate-B2');click('#gate-B4')
    assert '176 格' in get('#distance') and '30 回合' in get('#distance')
    click('#seal-seven')
    assert '不可达' in get('#distance') and p.is_disabled('#follow')
    click('#swap');assert '不可达' in get('#distance')
    click('#reopen');click('#example');click('#drill summary');click('#dispatch');click('#next-leg')
    assert '凡尔登' in get('#delivery') and '27 格' in get('#delivery')
    click('#seal-seven')
    assert '待命' in get('#delivery') and p.is_disabled('#next-leg')
    click('#reopen');click('#gate-B3')
    assert '97 格' in get('#distance')
    for i in range(16):
        if p.is_enabled('#receive'):break
        click('#next-leg')
    click('#receive')
    assert '124 格' in get('#delivery') and '已签收 1 件' in get('#delivery') and p.is_disabled('#receive')
    click('#clear-drill');p.select_option('#from','B3');click('#seal-seven')
    p.select_option('#travel','foot')
    assert '89 行动点' in get('#distance') and '山地' in get('#legs')
    click('#follow');assert '徒步' in get('#trace')
    click('#trace');click('#dismiss');start();click('#routes')
    assert not p.is_visible('#conditions') and not p.is_visible('#drill')
    ok('T014')

if run('T015'):
    change_map(1096);search('伦蒂尼姆')
    assert '维多利亚' in get('#coords') and '税权 · 维多利亚' in get('#rights') and '军事委员会' in get('#rights')
    search('龙门');assert '边检 · 龙门地方机构' in get('#rights')
    click('#routes');click('#lungmen')
    assert '准予通行' in get('#distance') and '17 格' in get('#distance')
    p.select_option('#purpose','military')
    assert '地方边检' in get('#checks') and p.is_disabled('#follow')
    p.select_option('#purpose','medical');click('#expiry')
    assert '许可已到期' in get('#checks') and p.is_disabled('#follow')
    click('#expiry');assert p.is_enabled('#follow')
    click('#dismiss')
    click('#new-game');p.select_option('#actor','VIC');click('#begin')
    click('#routes')
    assert p.locator('#purpose option').count()==2 and not p.is_visible('#lungmen')
    p.select_option('#from','VIC02');p.select_option('#to','VIC01')
    assert '驻军管制' in get('#checks') and '军事委员会' in get('#checks') and p.is_disabled('#follow')
    click('#dismiss');click('#advance')
    click('#routes');assert '第 2 回合' in get('#checks')
    click('#dismiss')
    search('龙门');click('#industry')
    assert '未获情报' in get('#industry-info')
    click('#industry-panel button');save()
    print('1096 save',p.evaluate("""()=>{
      const item=JSON.parse(localStorage.getItem('earth-and-crown:v7:save:index'))[0]
      const s=JSON.parse(localStorage.getItem(item.key))
      return [s.seed,s.actor,s.turn]
    }"""))
    click('#files');click('#saved button:first-child')
    p.wait_for_selector('#saves',state='hidden')
    assert '第 2 回合' in get('#turn-info') and get('#city')=='龙门'
    click('#routes')
    assert '维多利亚' in get('#checks') and not p.is_visible('#lungmen')
    ok('T015')

def freight():
    click('#stock-open');click('#freight-open')
def transfer(a,b,qty=1):
    if not p.is_visible('#origin'):click('#transfer summary')
    p.select_option('#origin',a);p.select_option('#destination',b)
    p.fill('#units',str(qty))
    assert p.is_enabled('#send'),get('#trip')
    click('#send')
def turns(n):
    for _ in range(n):click('#freight-next')
def reload_latest():
    click('#files');click('#saved button:first-child')
    p.wait_for_selector('#saves',state='hidden')
if run('T016'):
    start();click('#stock-open');click('#reserve');click('#seal');click('#freight-open')
    click('#holds button')
    assert '在途 12' in get('#freight-summary') and p.locator('#dispatches article').count()==3
    turns(11)
    for i in range(3):click('#dispatches [data-action=Receive]')
    assert '累计签收 12' in get('#freight-summary')
    click('#freight-close');click('#stock-open')
    assert get('#physical')=='9' and get('#held')=='0'
    click('#freight-open');transfer('G1','G18')
    click('[data-action=Pause]');turns(1);click('[data-action=Resume]');turns(8)
    assert '48 / 49 格' in get('#dispatches')
    click('#freight-close');save();reload_latest();freight()
    assert '48 / 49 格' in get('#dispatches')
    turns(1);p.dblclick('[data-action=Receive]')
    assert '累计签收 13' in get('#freight-summary') and not p.is_visible('[data-action=Receive]')
    ok('T016')

if run('T017'):
    start();freight()
    if not p.is_visible('#cargo'):click('#transfer summary')
    p.select_option('#cargo','food')
    transfer('DGAU01','G13',12)
    assert p.locator('#dispatches article').count()==3
    p.select_option('#cargo','supply');transfer('G13','DGAU01',5)
    turns(1)
    assert '民用排队' in get('[data-id=S1]') and '6 / 34 格' in get('[data-id=S4]')
    click('#freight-close');save();reload_latest();freight()
    assert '民用排队' in get('[data-id=S1]')
    transfer('G1','G18')
    turns(1);click('[data-id=S5] [data-action=Reroute]')
    assert '累计 6 格' in get('[data-id=S5]'),get('#freight-note')
    ok('T017')

if run('T018'):
    start();freight();click('#transfer summary')
    assert '铁路 0 段' in get('#mode-note')
    p.select_option('#mode','rail')
    assert p.is_disabled('#send')
    click('#freight-close');click('#new-game');click('#scenarios button:last-child')
    p.select_option('#actor','URS');click('#begin');freight()
    if not p.is_visible('#origin'):click('#transfer summary')
    assert '铁路 177 段' in get('#mode-note')
    p.select_option('#mode','rail')
    transfer('URS01','URS05',3)
    turns(1);assert '已装车' in get('#dispatches') and '0 / 15' in get('#dispatches')
    turns(1);assert '待卸车' in get('#dispatches') and not p.is_visible('[data-action=Receive]')
    click('#freight-close');save();reload_latest();freight()
    turns(1);click('[data-action=Receive]')
    assert '累计签收 3' in get('#freight-summary')
    ok('T018')

def iberia():
    change_map(1096);click('#new-game');p.select_option('#actor','IBR');click('#begin')
    freight();click('#transfer summary')
    p.select_option('#mode','sea');p.select_option('#cargo','food')
    p.select_option('#origin','IBR07');p.select_option('#destination','IBR02')
if run('T019'):
    iberia()
    assert p.is_disabled('#send') and '未获许可' in get('#trip')
    click('#sea-info summary')
    assert get('#sea-list').count('航路未开放')==4 and '地下联络许可' in get('#sea-list')
    ok('T019')
if 'sea-copy' in sys.argv and run('sea-copy'):
    iberia()
    turns(3);transfer('IBR07','IBR02')
    turns(2);click('[data-action=Receive]')
    transfer('IBR02','IBR07')
    turns(1);assert '余 4 天' in get('#dispatches')
    click('#freight-close');save();reload_latest();freight()
    turns(1);assert '封港待命' in get('#dispatches')
    turns(1);click('[data-action=Receive]')
    assert '仓容不足' in get('#freight-note') and '累计签收 1' in get('#freight-summary')
    if not p.is_visible('#origin'):click('#transfer summary')
    p.select_option('#mode','sea');p.select_option('#cargo','food')
    transfer('IBR07','IBR02')
    click('[data-id=S2] [data-action=Receive]')
    assert '累计签收 2' in get('#freight-summary')
    ok('T019 authorized scenario copy')

def launch_as(actor):
    click('#new-game');p.select_option('#actor',actor);click('#begin')
def relocation(city):
    if not p.is_visible('#mobile'):click('#relocate summary')
    p.select_option('#mobile',city)
if run('T020'):
    launch_as('LEI');search('林茨');freight();relocation('L2')
    p.fill('#people','85')
    assert '27 回合' in get('#move-plan') and '能源 12' in get('#move-plan')
    click('[data-action=Move]');turns(1);click('[data-action=CancelMove]')
    assert '可用 12' in get('#move-plan')
    click('[data-action=Move]');turns(26)
    assert '接驳 · 余 1' in get('#move-plan'),get('#move-plan')
    click('#freight-close');save();reload_latest();freight();relocation('L2')
    turns(1)
    assert '已接驳' in get('#move-plan') and '已耗 12' in get('#move-plan') and '韦尔斯' in get('#move-plan')
    click('#freight-close')
    assert '261 , 89' in get('#coords') and '70,550' in get('#details')
    click('#industry')
    assert '留守 12450' in get('#industry-info') and '能源 0' in get('#industry-info')
    ok('T020')

if run('T021'):
    start();freight();click('#transfer summary')
    p.select_option('#destination','G1')
    p.select_option('#address','site')
    transfer('G18','G1')
    p.select_option('#address','mobile')
    transfer('G18','G1',2);turns(1)
    relocation('G1');click('[data-action=Move]');turns(9)
    assert '待接驳' in get('[data-id=S2]')
    click('[data-id=S1] [data-action=Receive]')
    assert '旧址库存 1' in get('#move-plan')
    turns(25);click('[data-id=S2] [data-action=Receive]')
    assert '埃佩尔奈' in get('[data-id=S2]') and '累计签收 3' in get('#freight-summary')
    click('#freight-close');click('#new-game');click('#scenarios button:last-child')
    p.select_option('#actor','URS');click('#begin');freight();relocation('URS01')
    assert '尚未确认接驳许可' in get('#move-plan') and not p.is_visible('[data-action=Move]')
    ok('T021')
if 'station-copy' in sys.argv and run('station-copy'):
    change_map(1096);launch_as('URS');freight();relocation('URS01')
    p.select_option('#dock','URS05')
    assert '14 格' in get('#move-plan')
    click('[data-action=Move]');turns(11)
    assert '已接驳' in get('#move-plan') and '图利斯卡亚' in get('#move-plan')
    ok('T021 authorized station copy')

if run('T022'):
    launch_as('LEI');search('林茨');click('#forecast')
    assert '林茨' in get('#warnings') and '第 4–6 回合' in get('#warnings')
    click('#warnings button');assert get('output')!='100%'
    for _ in range(4):click('#advance')
    save();reload_latest()
    for _ in range(2):click('#advance')
    click('#forecast')
    assert get('#damage').count('林茨')==1 and '设施 80%' in get('#damage')
    click('#weather-panel form button')
    for _ in range(18):click('#advance')
    click('#forecast');assert '暴雪' in get('#warnings') and 'FR0053' in get('#warnings')
    click('#weather-panel form button')
    freight();assert '受阻' in get('#road-alert')
    turns(6);click('#freight-close');click('#forecast')
    assert '供暖需求' in get('#heating') and '1030 年 1 月' in get('#date')
    ok('T022')

def books():
    click('#stock-open');click('#books-open')
def close_books():
    click('#books form button');click('#stock-panel form button')
if run('T024'):
    start();click('#stock-open');click('#reserve');click('#books-open')
    assert '现存 21' in get('#book-trace') and '可用 9' in get('#book-trace')
    assert p.is_disabled('#books-next')
    click('#books form button');click('#release');click('#books-open')
    assert '归还可用' in get('#book-trace') and '可用 21' in get('#book-trace')
    p.select_option('#book-city','G1');click('#book-items button:first-child')
    assert '本仓开局 113' in get('#book-trace')
    close_books();save();reload_latest();books()
    assert '归还可用' in get('#book-trace')
    close_books();click('#new-game');click('#scenarios button:last-child')
    p.select_option('#actor','VIC');click('#begin');books()
    assert '受限城市' in get('#book-top') and not p.locator('#book-city [value=VIC01]').count()
    ok('T024')

if run('T025'):
    start();books();click('#jobs summary')
    before=get('#job-current')
    p.fill('#workers','2437');assert p.is_disabled('#job-submit')
    p.check('#urgent');click('#job-submit')
    assert '动荡 2' in get('#job-current') and '紧急改派 2437' in get('#job-result')
    p.fill('#workers','1');p.select_option('#job-kind','Recruit');click('#job-submit')
    after=get('#job-current')
    assert '征募登记 1' in get('#job-result') and before.split('（')[0]!=after.split('（')[0]
    close_books();save();reload_latest();books()
    if not p.is_visible('#job-current'):click('#jobs summary')
    assert get('#job-current')==after
    p.select_option('#job-kind','Demobilize');click('#job-submit')
    assert before.split('（')[0]==get('#job-current').split('（')[0]
    click('#books-next');assert '第 2 回合' in get('#book-top')
    ok('T025')

def economic(mode,city='G4'):
    books()
    p.select_option('#book-city',city)
    if not p.is_visible('#econ-mode'):click('#economics summary')
    p.select_option('#econ-mode',mode)
def months(n):
    for _ in range(6*n):click('#books-next')
if run('T026'):
    start();economic('people')
    p.select_option('#migrant-target','G3');click('#depart')
    assert '迁出 100' in get('#econ-note')
    months(1)
    assert '剩 1 回合' in get('#econ-body') and '自然增量' in get('#econ-body')
    close_books();save();reload_latest();economic('people')
    click('#books-next');click('#settle-M1')
    assert '已安置' in get('#econ-body') and not p.locator('#settle-M1').count()
    ok('T026')

if run('T027'):
    start();economic('gather');p.select_option('#clinic','1');click('#gather-save');months(1)
    assert '诊疗 500 人' in get('#econ-body') and '口粮 12 / 12' in get('#econ-body')
    close_books();save();reload_latest();economic('gather')
    assert p.input_value('#clinic')=='1' and '诊疗 500 人' in get('#econ-body')
    ok('T027')

if run('T028'):
    start();economic('produce')
    for r in ['REC04','REC03','REC01','REC05']:p.check('#'+r)
    click('#plan');months(1)
    assert '能源精制 · 满产' in get('#econ-body') and '钢材冶炼 · 满产' in get('#econ-body'),get('#econ-body')
    before=get('#econ-body');close_books();save();reload_latest();economic('produce')
    assert before==get('#econ-body')
    ok('T028')

if run('T029'):
    change_map(1096);launch_as('URS');economic('budget','URS01')
    assert '195.06' in get('#econ-body') and '126.79' in get('#econ-body')
    months(1);assert '1096-11' in get('#econ-body') and '实控 30 天' in get('#econ-body')
    ok('T029')

if run('T030'):
    start();economic('market')
    assert '钢铁　7.00' in get('#econ-body')
    months(1);assert '目标' in get('#econ-body') and '第 12 回合' in get('#econ-body')
    ok('T030')

if run('T031'):
    change_map(1096);launch_as('YEN');economic('trade','YEN63')
    click('#import-TR08');click('#CancelImportI1');click('#import-TR08');click('#ShipImportI2')
    assert '在途' in get('#econ-body')
    for _ in range(8):click('#books-next')
    close_books();save();reload_latest();economic('trade','YEN63')
    click('#ReceiveImportI2')
    assert '已签收' in get('#econ-body') and '卖方' in get('#econ-body'),get('#econ-body')
    ok('T031')

def plan(lines):
    p.select_option('#econ-mode','produce')
    for line in lines:p.check('#'+line)
    click('#plan');p.select_option('#econ-mode','build')
if run('T032'):
    start();economic('build');plan(['REC01'])
    assert '钢铁缺 1' in get('#econ-body') and p.is_disabled('#construct')
    p.select_option('#building','DEPOT');click('#construct');click('#pause-P1')
    close_books();save();reload_latest();economic('build')
    assert '暂停' in get('#econ-body')
    click('#pause-P1');months(2)
    assert '已完工' in get('#econ-body'),get('#econ-body')
    ok('T032')

if run('T033'):
    start();economic('build');plan(['REC01']);p.select_option('#building','FARM')
    assert '潜力 3' in get('#plot')
    click('#construct');months(2)
    assert '已完工' in get('#econ-body')
    p.select_option('#econ-mode','gather');assert '粮食9' in get('#econ-body'),get('#econ-body')
    ok('T033')

if run('T034'):
    start();economic('build');plan(['REC01']);p.select_option('#building','ROAD')
    p.select_option('#road-work','built-G4-G51');click('#construct');months(1)
    assert '路网版本 1' in get('#econ-body'),get('#econ-body')
    click('#road-control');assert '恢复通行' in get('#econ-body')
    click('#road-control');assert '路网版本 3' in get('#econ-body')
    ok('T034')

if run('T035-copy'):
    start();economic('build','G1');plan(['REC01']);p.select_option('#building','TOWN')
    p.fill('#town-name','兰斯');click('#construct')
    assert '名称重复' in get('#econ-note'),get('#econ-note')
    p.fill('#town-name','青柳埠');click('#construct')
    assert '施工' in get('#econ-note'),get('#econ-body')
    months(9)
    assert '已完工' in get('#econ-body'),get('#econ-body')
    close_books();search('青柳埠')
    assert get('#city')=='青柳埠' and '6,000' in get('#details')
    click('#industry');assert '新建城镇' in get('#industry-info');click('#industry-panel form button')
    save();p.reload();reload_latest()
    assert get('#city')=='青柳埠'
    books();p.select_option('#book-city','NEW1029-1')
    assert '6,000' in get('#book-town')
    close_books();start();search('青柳埠')
    assert get('#city')!='青柳埠'
    ok('T035 authorized copy')

if run('T036-demo'):
    assert '第 49 回合' in get('#book-top') and '在途' in get('#econ-body')
    months(1)
    assert '封路' in get('#econ-body'),get('#econ-body')
    p.select_option('#econ-mode','build')
    click('#construct');assert '施工' in get('#econ-note'),get('#econ-body')
    p.select_option('#econ-mode','trade')
    for i in range(30):
        if p.is_visible('#ReceiveImportI1'):click('#ReceiveImportI1')
        click('#books-next')
    assert '已签收' in get('#econ-body')
    p.select_option('#econ-mode','build')
    assert '已完工' in get('#econ-body')
    p.select_option('#econ-mode','budget')
    assert '343.02' in get('#book-top') and '1097-12' in get('#econ-body')
    print(get('#book-top'))
    ok('T036-demo')

if run('T037'):
    def studies(city):
        p.tap('#economy-open')
        p.select_option('#book-city',city)
        p.select_option('#econ-mode','research')
        assert p.eval_on_selector('#books','d=>d.scrollWidth<=d.clientWidth+1')
    def reload_studies(city):
        click('#books form button')
        save()
        p.reload()
        reload_latest()
        studies(city)
    p.set_viewport_size({'width':390,'height':844})
    click('#files')
    p.set_input_files('#import',Path('golden/T036/1029-GAU.json'))
    p.wait_for_selector('#saves',state='hidden')
    studies('G1')
    assert p.locator('#study-slots button').count()==4
    assert '第 6 回合' in get('#book-top')
    p.tap('#study-graph summary')
    p.wait_for_selector('#tech-T06')
    assert p.locator('#study-graph button').count()==22
    p.tap('#tech-T06')
    assert p.is_disabled('#study-start') and '1070' in get('#study-detail')
    p.select_option('#econ-mode','produce')
    p.check('#REC09')
    p.tap('#plan')
    p.select_option('#econ-mode','research')
    p.select_option('#study-topic','T02')
    p.tap('#study-start')
    p.tap('#books-next')
    assert '6.18' in get('#study-points'),get('#research')
    p.tap('#books-next')
    assert '3 / 18' in get('#slot-0') and '0.18' in get('#study-points')
    p.tap('#study-pause')
    p.tap('#books-next')
    assert '暂停 3 / 18' in get('#slot-0')
    reload_studies('G1')
    assert '暂停 3 / 18' in get('#slot-0') and '本月加速 1 / 2' in get('#research')
    p.tap('#study-pause')
    p.select_option('#study-topic','T05')
    assert '保留 2 / 18' in get('#study-detail') and '首次免费' in get('#study-detail')
    p.tap('#study-start')
    reload_studies('G1')
    p.select_option('#study-topic','T02')
    assert '费用 1.00' in get('#study-detail')
    p.tap('#study-start')
    assert '研究中 2 / 18' in get('#slot-0') and '支付 1.00' in get('#econ-note')
    p.tap('#slot-1')
    p.select_option('#study-topic','T02')
    assert p.is_disabled('#study-start')
    p.select_option('#study-topic','T05')
    p.tap('#study-start')
    assert '联运货单' in get('#slot-1')
    assert p.eval_on_selector('#books','d=>d.scrollWidth<=d.clientWidth+1')
    click('#books form button')
    p.set_viewport_size({'width':1024,'height':768})
    click('#new-game')
    click('#scenarios button:last-child')
    p.select_option('#actor','URS')
    click('#begin')
    studies('URS01')
    assert p.locator('#study-slots button').count()==5
    p.select_option('#study-topic','T16')
    assert 'T12' in get('#study-detail') and p.is_disabled('#study-start')
    p.select_option('#study-topic','T04')
    p.tap('#study-start')
    p.tap('#books-next')
    p.tap('#study-pause')
    p.select_option('#study-topic','T12')
    p.tap('#study-start')
    reload_studies('URS01')
    assert '跨境清算' in get('#slot-0') and '研究中' in get('#slot-0')
    ok('T037')
