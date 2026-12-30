"""Build temporary V7 scenarios with explicit prerequisites. Never publish these as default starts."""
import json,os,sys,shutil,tempfile,subprocess
from pathlib import Path
with tempfile.TemporaryDirectory() as work:
    root=Path(work)
    for f in Path('.').iterdir():
        if f.is_file():shutil.copy(f,root/f)
    for folder in ['content','vendor']:shutil.copytree(folder,root/folder)
    src_nm=Path('node_modules').resolve()
    dst_nm=root/'node_modules'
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
        data=root/'content/v7'
        def read(key):return json.loads((data/(key+'.json')).read_text(encoding='utf-8'))
        def put(key,value):(data/(key+'.json')).write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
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
        vite_js=str((Path.cwd()/'node_modules/vite/bin/vite.js').resolve())
        node_bin=shutil.which('node') or 'node'
        for cmd in [[node_bin,vite_js,'build'],[node_bin,'offline.mjs'],[sys.executable,'playtest.py',*[tag+'-copy' for tag in sys.argv[1:]]]]:
            subprocess.run(cmd,cwd=root,check=True)
    finally:
        if link_kind=='junction' and dst_nm.exists():
            os.rmdir(dst_nm)
        elif link_kind=='symlink' and dst_nm.is_symlink():
            dst_nm.unlink()
