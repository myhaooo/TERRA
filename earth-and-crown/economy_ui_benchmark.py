"""Profile T025 and T036 side by side with the same dependencies and local Chromium."""
import os, shutil, subprocess, sys, tempfile, zipfile, threading, http.server, functools
from pathlib import Path
from statistics import median
from math import ceil
from playwright.sync_api import sync_playwright

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def find_chromium():
    env = os.environ.get('EAC_CHROMIUM')
    if env and Path(env).is_file():
        return env
    found = shutil.which('chromium') or shutil.which('chromium-browser') or shutil.which('google-chrome')
    if found:
        return found
    for candidate in (
        r'C:\Program Files\Google\Chrome\Application\chrome.exe',
        r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
        '/usr/bin/chromium',
    ):
        if Path(candidate).is_file():
            return candidate
    return '/usr/bin/chromium'

def stats(values):
    return [round(v, 2) for v in (median(values), sorted(values)[ceil(.95*len(values))-1], max(values))]

def profile(folder):
    if '--turns-only' not in sys.argv:
        subprocess.run([sys.executable, 'benchmark.py', folder / '大地与冠冕.html'], check=True)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=find_chromium(), args=['--no-sandbox'])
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
        src_nm=Path('node_modules').resolve()
        dst_nm=old/'node_modules'
        link_kind=None
        if os.name=='nt':
            res=subprocess.run(['cmd','/c','mklink','/J',str(dst_nm),str(src_nm)],capture_output=True,text=True)
            if res.returncode==0:
                link_kind='junction'
            else:
                shutil.copytree(src_nm,dst_nm)
                link_kind='copy'
        else:
            dst_nm.symlink_to(src_nm)
            link_kind='symlink'
        try:
            vite_js=str((Path.cwd()/'node_modules/vite/bin/vite.js').resolve())
            subprocess.run([shutil.which('node') or 'node',vite_js,'build'], cwd=old, check=True)
            subprocess.run([shutil.which('node') or 'node','offline.mjs'], cwd=old, check=True)
            for tag, path in [('T025',old), ('T036',Path.cwd())]:
                print(tag, flush=True)
                profile(path/'dist')
        finally:
            if link_kind=='junction' and dst_nm.exists():
                os.rmdir(dst_nm)
            elif link_kind=='symlink' and dst_nm.is_symlink():
                dst_nm.unlink()
