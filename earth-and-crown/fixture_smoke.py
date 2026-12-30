"""Compile an isolated test scenario. The distributed scenario stays closed."""
import tempfile,shutil,json,subprocess,sys,os
from pathlib import Path
with tempfile.TemporaryDirectory() as work:
    target=Path(work)
    for file in Path('.').iterdir():
        if file.is_file():shutil.copy(file,target/file)
    for name in ['content','vendor']:shutil.copytree(name,target/name)
    src_nm=Path('node_modules').resolve()
    dst_nm=target/'node_modules'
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
        file=target/'content/v7/traffic.json'
        rules=json.loads(file.read_text(encoding='utf-8'))
        rules['1096']['unlocks']=[dict(actor='IBR',id=x,start=1,until=20) for x in ['light','treaty','survey','SEA2']]
        rules['1096']['changes']=[dict(port='IBR07',closed=True,start=7,until=7)]
        rules['1096']['stations']=['URS05']
        file.write_text(json.dumps(rules),encoding='utf-8')
        vite_js=str((Path.cwd()/'node_modules/vite/bin/vite.js').resolve())
        node_bin=shutil.which('node') or 'node'
        for cmd in [[node_bin,vite_js,'build'],[node_bin,'offline.mjs'],[sys.executable,'playtest.py','sea-copy','station-copy']]:
            subprocess.run(cmd,cwd=target,check=True)
    finally:
        if link_kind=='junction' and dst_nm.exists():
            os.rmdir(dst_nm)
        elif link_kind=='symlink' and dst_nm.is_symlink():
            dst_nm.unlink()
