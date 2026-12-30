"""Compile an isolated test scenario. The distributed scenario stays closed."""
import tempfile,shutil,json,subprocess,sys
from pathlib import Path
with tempfile.TemporaryDirectory() as work:
    target=Path(work)
    for file in Path('.').iterdir():
        if file.is_file():shutil.copy(file,target/file)
    for name in ['content','vendor']:shutil.copytree(name,target/name)
    (target/'node_modules').symlink_to(Path('node_modules').resolve())
    file=target/'content/v7/traffic.json'
    rules=json.loads(file.read_text())
    rules['1096']['unlocks']=[dict(actor='IBR',id=x,start=1,until=20) for x in ['light','treaty','survey','SEA2']]
    rules['1096']['changes']=[dict(port='IBR07',closed=True,start=7,until=7)]
    rules['1096']['stations']=['URS05']
    file.write_text(json.dumps(rules))
    for cmd in [['node_modules/.bin/vite','build'],['node','offline.mjs'],[sys.executable,'playtest.py','sea-copy','station-copy']]:
        subprocess.run(cmd,cwd=target,check=True)
