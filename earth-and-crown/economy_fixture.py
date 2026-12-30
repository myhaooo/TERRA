"""Build temporary V7 scenarios with explicit prerequisites. Never publish these as default starts."""
import json,sys,shutil,tempfile,subprocess
from pathlib import Path
with tempfile.TemporaryDirectory() as work:
    root=Path(work)
    for f in Path('.').iterdir():
        if f.is_file():shutil.copy(f,root/f)
    for folder in ['content','vendor']:shutil.copytree(folder,root/folder)
    (root/'node_modules').symlink_to(Path('node_modules').resolve())
    data=root/'content/v7'
    def read(key):return json.loads((data/(key+'.json')).read_text())
    def put(key,value):(data/(key+'.json')).write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')))
    prod=read('production')
    if 'T035' in sys.argv:
        prod['ready']['1029/GAU'].append('T09')
        fields=read('fields')
        civic=read('civic')
        city=fields['1029']['info']['G1']
        nation=next(t for t in civic['starts'] if t['map']==1029 and t['id']=='GAU')
        for key,item,extra in [('storage','steel',18),('storage','timber',28),('storage','energy',120),('buildings','CIV',1),('buildings','DEPOT',4)]:
            city[key][item]+=extra
            nation['stocks' if key=='storage' else key][item]+=extra
        put('fields',fields);put('civic',civic)
    put('production',prod)
    for cmd in [['node_modules/.bin/vite','build'],['node','offline.mjs'],[sys.executable,'playtest.py',*[tag+'-copy' for tag in sys.argv[1:]]]]:
        subprocess.run(cmd,cwd=root,check=True)
