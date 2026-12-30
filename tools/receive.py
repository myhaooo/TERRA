"""Read-only handoff verification and small per-card views. Standard library only."""
from pathlib import Path,PurePosixPath
import argparse,hashlib,json,sys,zipfile,shutil
root=Path(__file__).resolve().parent.parent
def load(p):return json.loads((root/p).read_text('utf-8'))
def require(condition,why):
    if not condition:raise ValueError(why)
def digest(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for chunk in iter(lambda:f.read(1<<20),b''):h.update(chunk)
    return h.hexdigest()
def verify():
    manifest=load('delivery_manifest.json')
    files=set()
    issues=[]
    for r in manifest['members']:
        key=r['path'];q=PurePosixPath(key)
        require(not q.is_absolute() and '..' not in q.parts and '\\' not in key and ':' not in key and key not in files,key)
        files.add(key)
        p=root/q
        if p.is_symlink() or not p.resolve().is_relative_to(root) or not p.is_file():issues.append('missing or invalid '+key)
        elif p.stat().st_size!=r['bytes'] or digest(p)!=r['sha256']:issues.append('changed '+key)
    require(not issues,'\n'.join(issues[:25])+'\n'+str(len(issues))+' files differ from handoff. Use a fresh copy for a baseline check.')
    source=load('handoff/source-lock.json')
    require(len(source)==195 and all(k in files and digest(root/k)==v for k,v in source.items()),'source mismatch')
    p=(root/'PROGRESS.md').read_text('utf8').splitlines()[0]
    require('T098' in p and 'v0.1.97' in p and load('earth-and-crown/package.json')['version']=='0.1.97','baseline mismatch')
    rows=load('handoff/tasks.json')
    require([r['card'] for r in rows]==[f'T{i:03d}' for i in range(99,138)],'39 cards incomplete')
    require(all(r['file'] in files and digest(root/r['file'])==r['sha256'] for r in rows),'task source mismatch')
    require(len({x for r in rows for x in r['events']})==76,'national events incomplete')
    for file in ['T098_v0.1.97.zip','T099_PAUSED_UNVERIFIED.zip']:
        with zipfile.ZipFile(root/'checkpoints'/file) as z:
            require(z.testzip() is None and len(z.namelist())==len(set(z.namelist())),file)
    report=load('scratch/v8/T099-report.json')
    require((report['pass'],report['selected'],report['fail'])==(209,211,2),'unexpected previous T099 report')
    samples=list((root/'play/T098').glob('*.json'))
    require(len(samples)==36 and all(j['journal']['turn']==j['turn'] for j in (json.loads(x.read_text('utf8')) for x in samples)),'sample metadata mismatch')
    print('Intake hashes OK:',manifest['edition'],len(files),'listed files,',len(source),'source files, 39 cards, 76 national events.')
    print('Signed T098 v0.1.97. T099 remains open. No gameplay acceptance was run.')
    print('Tools:',', '.join(x+'='+str(shutil.which(x) or 'missing') for x in ('node','npm','chromium')))
def show(arg):
    arg=arg.upper().removeprefix('T')
    if not arg.isdigit():raise ValueError('Expected T099 through T137')
    item=next((x for x in load('handoff/tasks.json') if x['card']==f'T{int(arg):03}'),None)
    require(item is not None,'Only T099 through T137 are in this handoff')
    print((root/item['file']).read_text(encoding='utf8'))
    print('交接时状态',item['status'],'\n原卡路径',item['file'])
    print('建议查阅',item['modules'])
    if item['events']:print('本卡事件',' '.join(item['events']),'\n触发规则',' '.join(item['rules']))
    print('Dot 复用',item['dot_module'] or '未登记独立模块','\n提示',item['notes'])
    print('实际进度请以当前 PROGRESS.md 和工程验证为准。')
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--card',help='Show one original task and routing notes only')
    args=ap.parse_args()
    try:
        if args.card:show(args.card)
        else:verify()
    except Exception as e:
        print('ERROR:',str(e),file=sys.stderr);sys.exit(1)
