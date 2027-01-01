"""Run both Chromium checks against the offline game built by npm run build."""
import os
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
import subprocess,sys

here = Path(__file__).resolve().parent
html = (here.parents[1] / 'earth-and-crown/dist/泰拉：帝国时代.html').read_bytes()

class SingleGame(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/terra.html':
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(html)))
        self.end_headers()
        self.wfile.write(html)

with ThreadingHTTPServer(('127.0.0.1',0),SingleGame) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        env=dict(os.environ,GAUL_URL=f'http://127.0.0.1:{server.server_port}/terra.html')
        for script in ('catalog-ui.py','browser.py'):
            subprocess.run([sys.executable,'-X','utf8','-u',str(here/script)],env=env,check=True)
    finally:
        server.shutdown()
