from playwright.sync_api import sync_playwright
import os
from pathlib import Path
import shutil
here=Path(__file__).resolve().parent
(here/'evidence').mkdir(exist_ok=True)
errors=[]
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1180,'height':820},has_touch=True,is_mobile=True)
 p.set_default_timeout(18000)
 p.on('pageerror',lambda e:errors.append(e.stack))
 p.on('console',lambda msg: print('CONSOLE',msg.text,flush=True) if msg.type=='error' else None)
 p.goto(os.environ.get('GAUL_URL','http://127.0.0.1:4207/terra.html'))
 def begin(which='GAU'):
  p.click('#new-game')
  p.click('#scenarios button:nth-child('+('1' if which=='GAU' else '2')+')')
  p.click('#nation-grid [data-actor='+which+']')
  p.locator('#seed-details').evaluate('d=>d.open=true')
  p.fill('#scenario-seed','17')
  p.click('#begin')
  p.locator('#turn-bar').wait_for()
  p.click('.nav [data-panel=focus]')
  p.wait_for_selector('#econ-body .act-node')
 def snap(name,x=0,y=0):
  if x:p.set_viewport_size({'width':x,'height':y})
  p.wait_for_timeout(100)
  print(name,p.locator('#books').evaluate("d=>[d.scrollWidth,d.clientWidth,d.scrollTop,d.scrollHeight]"),flush=True)
  assert p.locator('#books').evaluate('d=>d.scrollWidth<=d.clientWidth+1')
  if name=='tablet':p.screenshot(path=here/'evidence'/'Tablet.png')
 def click(sel):p.tap(sel)
 begin()
 snap('desktop')
 print('layout',p.locator('#economics').evaluate('e=>[...e.children].map(n=>[n.id,n.getBoundingClientRect().x,n.getBoundingClientRect().y])'))
 click('#focus-all')
 click('#focus-expand')
 click('#focus-advanced')
 snap('advanced-full')
 print('graph results',p.evaluate("""() =>{
   const start=performance.now()
   const all=[...document.querySelectorAll('.focus-results .act-node')]
   const out={len:all.length,ids:new Set(all.map(b=>b.dataset.action)).size,visible:0,links:document.querySelectorAll('.focus-results svg path').length}
   for(const b of all){
     const id=b.dataset.action.slice(5)
     b.click()
     const control=document.getElementById('focus-'+id)
     const k=b.dataset.binding+' '+b.dataset.phase
     if(b.clientWidth)out.visible++
     out[k]=(out[k]??0)+1
     const details=document.getElementById('focus-detail')
     if(!control||!details.textContent.includes(id)||details.textContent.includes('undefined')||(control.disabled===(b.dataset.phase==='可推行'))||b.ariaPressed!=='true')throw Error(id+' '+details.textContent)
   }
   out.ms=performance.now()-start
   return out
 }"""))
 print('query results',p.evaluate("""() =>{
   const start=performance.now()
   const ids=[...document.querySelectorAll('.focus-results .act-node')].map(b=>b.dataset.action.slice(5))
   const search=document.getElementById('focus-search')
   for(const id of ids){
     search.value=id.toLowerCase()
     search.dispatchEvent(new Event('input'))
     const match=document.querySelector('.focus-results .act-node')
     if(!match||match.dataset.action!=='node-'+id||match.ariaPressed!=='true')throw Error(id)
   }
   return {len:ids.length,ms:performance.now()-start}
 }"""))
 p.fill('#focus-search','大型移动城市')
 assert p.is_disabled('#focus-V10_GAU_CITY_A2')
 p.fill('#focus-search','no_such_focus')
 assert not p.locator('.act-node').count()
 p.fill('#focus-search','V10_GAU_GOVERNANCE_A1')
 click('#focus-all')
 snap('selected')
 p.locator('[data-era="1029"] > summary').click()
 assert p.locator('.act-node:visible').count()==0
 p.locator('[data-era="1029"] > summary').click()
 assert p.locator('.act-node:visible').count()==100
 p.locator('[data-branch=GOVERNANCE] > summary').click()
 assert p.locator('.act-node:visible').count()==90
 p.locator('[data-branch=GOVERNANCE] > summary').click()
 click('#focus-zoom-in')
 snap('tablet',820,1180)
 p.fill('#focus-search','V10_GAU_GOVERNANCE_R')
 click('#focus-V10_GAU_GOVERNANCE_R')
 click('#books-next')
 assert '0.66' in p.inner_text('#stop-focus')
 click('#stop-focus')
 assert '0.66' in p.inner_text('#econ-note')
 click('#focus-V10_GAU_GOVERNANCE_R')
 for i in range(3):click('#books-next')
 p.fill('#focus-search','V10_GAU_GOVERNANCE_A1')
 assert p.is_enabled('#focus-V10_GAU_GOVERNANCE_A1')
 click('#focus-V10_GAU_GOVERNANCE_A1')
 for i in range(5):click('#books-next')
 p.fill('#focus-search','V10_GAU_GOVERNANCE_B1')
 assert '互斥' in p.inner_text('#focus-detail') and p.is_disabled('#focus-V10_GAU_GOVERNANCE_B1')
 click('#focus-all')
 click('#focus-completed')
 assert p.locator('.act-node').count()==98
 p.fill('#focus-search','V10_GAU_GOVERNANCE_A2')
 snap('A2')
 p.locator('#books .close button').click()
 begin('YEN')
 print('YEN',p.locator('.act-node').count())
 assert p.locator('.act-node').count()==6
 assert p.is_enabled('#focus-YEN_F1')
 p.locator('#books .close button').click()
 begin()
 assert p.locator('.act-node').count()==2
 click('#focus-GAU_F1')
 print('original receipt',p.inner_text('#econ-note'))
 assert p.is_enabled('#stop-focus')
 b.close()
 assert not errors,errors
