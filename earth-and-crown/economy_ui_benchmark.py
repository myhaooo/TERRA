"""Profile T025 and T036 side by side with the same dependencies and local Chromium."""
import subprocess, sys, tempfile, zipfile, threading, http.server, functools
from pathlib import Path
from statistics import median
from math import ceil
from playwright.sync_api import sync_playwright

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def stats(values):
    return [round(v, 2) for v in (median(values), sorted(values)[ceil(.95*len(values))-1], max(values))]

def profile(folder):
    if '--turns-only' not in sys.argv:
        subprocess.run([sys.executable, 'benchmark.py', folder / '大地与冠冕.html'], check=True)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
        p = browser.new_page(viewport={'width':1280,'height':800})
        errors = []
        p.on('pageerror', lambda error: errors.append(str(error)))
        p.goto(f'http://127.0.0.1:{server.server_port}/大地与冠冕.html')
        p.click('#new-game')
        p.select_option('#actor','GAU')
        p.click('#seed-details summary')
        p.fill('#scenario-seed','1029')
        p.click('#begin')
        session = p.context.new_cdp_session(p)
        def heap():
            return round(session.send('Runtime.getHeapUsage')['usedSize']/1048576, 2)
        first = heap()
        times = p.evaluate("""async () => {
          const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
          const values=[]
          for(let i=0; i<60; i++){
            await frame()
            const at=performance.now()
            document.querySelector('#advance').click()
            await frame()
            values.push(performance.now()-at)
          }
          return values
        }""")
        assert '第 61 回合' in p.inner_text('#turn-info') and not errors, errors
        print('advance to next frame ms, 50 ordinary / 10 monthly', stats([t for i,t in enumerate(times,1) if i%6]), stats(times[5::6]))
        print('sampled JS heap MiB, turns 1 / 61', first, heap())
        browser.close()
    server.shutdown()

if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(sys.argv[1] if len(sys.argv)>1 and sys.argv[1]!='--turns-only' else '../checkpoints/T025_v0.1.24.zip') as archive:
            archive.extractall(tmp)
        old=Path(tmp)/'earth-and-crown'
        (old/'node_modules').symlink_to(Path('node_modules').resolve())
        subprocess.run(['node_modules/.bin/vite','build'], cwd=old, check=True)
        subprocess.run(['node','offline.mjs'], cwd=old, check=True)
        for tag, path in [('T025',old), ('T036',Path.cwd())]:
            print(tag, flush=True)
            profile(path/'dist')
