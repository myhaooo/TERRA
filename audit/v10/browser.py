"""V10 Gaul. Open single-file game via local HTTP, Python + Playwright Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,shutil,json
here=Path(__file__).resolve().parent
evidence=here/'evidence'
evidence.mkdir(exist_ok=True)
url=os.environ.get('GAUL_URL','http://127.0.0.1:4207/terra.html')
err=[]
def game():
 p=b.new_page(viewport={'width':1366,'height':910},has_touch=True,is_mobile=True)
 p.on('pageerror',lambda e:err.append(e.stack[:230]))
 p.on('request',lambda r:err.append(r.url[:140]) if r.url.startswith('http') and not r.url.startswith(url) else None)
 p.set_default_timeout(7000)
 p.goto(url)
 p.wait_for_function("document.querySelector('#city').textContent.length>0")
 return p
def snap(p,k):
 p.mouse.move(1,1);p.wait_for_timeout(220);p.screenshot(path=evidence/(k+'.png'))
def close(p):
 p.locator('dialog[open] .close button').click()
def openTree(p):
 p.tap('.nav [data-panel=focus]')
 p.locator('#focus-search').wait_for()
def save(p,name):
 p.tap('#files')
 with p.expect_download() as d:p.tap('#export')
 path=evidence/(name+'.json')
 d.value.save_as(path)
 p.keyboard.press('Escape')
 return path
def load(p,path):
 p.tap('#files');p.set_input_files('#import',path)
 p.locator('#saves').wait_for(state='hidden')
def begin(p):
 p.tap('#play')
 p.locator('#seed-details').evaluate('x=>x.open=true')
 p.fill('#scenario-seed','17')
 p.tap('#begin')
 assert p.inner_text('#country')=='高卢'
def start(p,key):
 openTree(p)
 p.fill('#focus-search',key)
 p.tap('#focus-'+key)
 msg=p.inner_text('#econ-note')
 assert '回执' in msg,(msg,key)
 print(p.inner_text('#turn-info'),msg,flush=True)
 close(p)
def run(side):
 p=game()
 begin(p)
 if side=='A':
  p.tap('#industry')
  text=p.inner_text('#industry-info')
  assert all(x in text for x in ['城市潜力','当前','地块潜力','地质储量','仓储数量'])
  snap(p,'Resources');p.keyboard.press('Escape')
  p.tap('#layers');p.select_option('#cover','ore');p.tap('#layer-panel form button')
  snap(p,'Ore')
  openTree(p)
  assert p.locator('[data-action^="node-"]').count()==2
  snap(p,'First')
  p.tap('#focus-all');p.tap('#focus-expand');p.wait_for_timeout(250)
  buttons=p.locator('[data-action^="node-"]')
  ids=buttons.evaluate_all("bs=>bs.map(b=>b.dataset.action.slice(5))")
  assert len(set(ids))==len(ids)==100
  assert buttons.evaluate_all('bs=>bs.every(b=>b.offsetHeight>0)')
  assert p.locator('#books').evaluate('d=>d.scrollWidth<=d.clientWidth+2')
  p.tap('#focus-zoom-in');p.tap('#focus-zoom-out')
  p.tap('[data-action=node-V10_GAU_GOVERNANCE_R]')
  snap(p,'Tree')
  p.fill('#focus-search','V10_GAU_MINERAL_A1')
  assert p.is_disabled('#focus-V10_GAU_MINERAL_A1')
  p.fill('#focus-search','V10_GAU_GOVERNANCE_A2')
  assert p.is_disabled('#focus-V10_GAU_GOVERNANCE_A2')
  p.tap('#focus-advanced')
  snap(p,'Requirements')
  close(p)
 for suffix,t in zip(('R',side+'1',side+'2',side+'3',side+'4','Z'),([4,9,17,23,32,36] if side=='A' else [4,8,15,21,31,35])):
  key='V10_GAU_GOVERNANCE_'+suffix
  start(p,key)
  while not p.inner_text('#turn-info').startswith('第 '+str(t)+' 回合'):
   p.locator('#advance').click()
   current=int(p.inner_text('#turn-info').split()[1])
   assert current<=t
   if suffix==side+'2' and current==12:
    path=save(p,side+'-mid')
    p.tap('#advance');load(p,path)
    assert p.inner_text('#turn-info').startswith('第 12 回合')
  if suffix==side+'1':
   openTree(p)
   opp='V10_GAU_GOVERNANCE_'+('B1' if side=='A' else 'A1')
   p.fill('#focus-search',opp)
   assert p.is_disabled('#focus-'+opp)
   close(p)
 path=save(p,side+'-history')
 p.tap('#advance');load(p,path)
 p.tap('.nav [data-panel=news]')
 text=p.inner_text('#desk-body')
 assert ('履约 2 期' in text and ('18.00' if side=='A' else '15.00') in text),text[:180]
 snap(p,side+'-news')
 print(side,text[:110],flush=True)
 p.keyboard.press('Escape')
 p.tap('#advance')
 p.close()
def legacy():
 for filename in ('baseline-1029','desk-1029','baseline-1096','desk-1096'):
  p=game()
  load(p,here.parents[1]/'saves'/(filename+'.json'))
  assert '第 2 回合' in p.inner_text('#turn-info')
  p.tap('.nav [data-panel=focus]')
  if '1096' in filename:
   assert not p.locator('#focus-search').count()
   assert p.locator('[data-action^="node-"]').count()==6
  elif filename=='desk-1029':
   assert p.is_visible('#stop-focus')
  close(p);p.tap('#advance')
  assert '第 3 回合' in p.inner_text('#turn-info')
  print(filename,'resumed OK',flush=True)
  p.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 try:
  print('Chromium',b.version,flush=True)
  run('A');run('B');legacy()
  assert not err,err
  print('PASS')
 finally:
  print('page errors, external requests',err)
  b.close()
