"""Profile the real map event handlers without changing game state outside the test page."""
from playwright.sync_api import sync_playwright
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from statistics import median
from pathlib import Path
import os,shutil,sys,tempfile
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
    def log_message(self,*args): pass
def stats(v):
    return [round(x,2) for x in [median(v),sorted(v)[int(.95*len(v)+.999)-1],max(v)]]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    src=Path(sys.argv[1]) if len(sys.argv)>1 else Path('dist/大地与冠冕.html')
    shutil.copyfile(src,Path(tmp)/'test.html')
    server=ThreadingHTTPServer(('127.0.0.1',0),lambda *a,**kw:Quiet(*a,directory=tmp,**kw))
    Thread(target=server.serve_forever,daemon=True).start()
    b=pw.chromium.launch(executable_path=find_chromium(),args=['--no-sandbox'])
    cold=[];warm=[]
    for i in range(5):
        p=b.new_page(viewport={'width':1280,'height':800})
        p.goto(f'http://127.0.0.1:{server.server_port}/test.html')
        cold.append(p.evaluate('performance.now()'))
        p.reload();warm.append(p.evaluate('performance.now()'))
        if i!=4:p.close()
    print('cold/warm ms',stats(cold),stats(warm))
    for k in [1,3,9]:
        runs=p.evaluate("""k=>{
          const m=document.querySelector('#map'),b=m.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2
          const zoom=(+document.querySelector('output').textContent.replace('%',''))/100
          m.dispatchEvent(new WheelEvent('wheel',{clientX:x,clientY:y,deltaY:-Math.log(k/zoom)/.0017}))
          const v=[]
          for(let i=0;i<40;i++){
            const t=performance.now()
            m.dispatchEvent(new WheelEvent('wheel',{clientX:x,clientY:y,deltaY:i%2?-1:1}))
            v.push(performance.now()-t)
          }
          return [m.dataset.blocks,v]
        }""",k)
        print(k,runs[0],stats(runs[1]))
    b.close()
    server.shutdown()
