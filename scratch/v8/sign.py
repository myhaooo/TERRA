from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import sys,json,re
n=int(sys.argv[1]);card=f'T{n:03}';v=f'0.1.{n-1}'
d=Path(__file__).parent
p=Path('../PROGRESS.md');h=Path('../CHANGELOG.md')
old=p.read_text()
assert f'T{n-1:03}' in old.splitlines()[0]
report=json.loads((d/f'{card}-report.json').read_text())
assert report['pass']==report['selected']>0 and report['status']=='PASS_REPORTED_RUNTIME_TRACE'
review=json.loads((d/(card+'-review.json')).read_text())
ids=[row['id'] for row in json.loads((d/(card+'-audit.json')).read_text())]
assert ids and set(ids)<=set(review) and all(a['status'].endswith('_CONSISTENT_REVIEW') for a in review.values())
log=(d/f'{card}_0.log').read_text()
assert 'ℹ fail 0' in log
count=int(log.split('ℹ pass ')[-1].split()[0])
assert count>=2*len(ids)+(5 if n>=99 else 0)
assert all(all(k+'.'+side in log for side in 'AB') for k in ids)
assert card+' OK' in (d/('ui'+str(n)+'_1.log')).read_text()
out=Path(f'../checkpoints/{card}_v{v}.zip')
assert not out.exists()
local={}
for name in ['package.json','package-lock.json']:
 file=Path(name);obj=json.loads(file.read_text())
 assert obj['version']==f'0.1.{n-2}'
 obj['version']=v
 if 'packages' in obj:obj['packages']['']['version']=v
 local[file]=json.dumps(obj,ensure_ascii=False,indent=2)+'\n'
entry=f'\n## {card} · v{v}\n\n通过。{sys.argv[2]} 定向 {count} 项，原验收 {report["pass"]}/{report["selected"]}，V8 轨迹见 PLAYTEST_T109.md。下一卡 T{n+1:03}。回退至 T{n-1:03}_v0.1.{n-2}.zip。\n'
local[p]=f'# 《泰拉：帝国时代》当前交接 · {card} · v{v}\n\n原工程 earth-and-crown。下一项 T{n+1:03}。Dot V8 的 02 目录按卡切片，参见 DOT_V8.md 和 PLAYTEST_T109.md。\n\n'+old[old.index('---\n\n以下按时间'):]+entry
local[h]=h.read_text()+entry
dest=out.with_suffix('.tmp')
files=[f for f in [*Path().glob('*'),*Path('content').rglob('*'),*Path('vendor').rglob('*'),*Path('golden').rglob('*')] if f.is_file()]
with ZipFile(dest,'w',ZIP_DEFLATED) as z:
 for f in files:z.writestr('earth-and-crown/'+str(f),local[f] if f in local else f.read_bytes())
 for f in [p,h,Path('../PLAYTEST_T109.md'),Path('../DOT_V8.md')]:z.writestr(f.name,local[f] if f in local else f.read_bytes())
 ids=[r['id'] for r in json.loads((d/(card+'-audit.json')).read_text())]
 for pat in [card+'*','ui'+str(n)+'_*.log','verify'+str(n)+'_*.log',*[k+'*.json' for k in ids]]:
  for f in d.glob(pat):
   if f.is_file():z.write(f,'evidence/'+f.name)
 for f in (d/'samples').glob('*.json'):z.write(f,'evidence/samples/'+f.name)
with ZipFile(dest) as z:assert z.testzip() is None
for f,data in local.items():f.write_text(data)
dest.replace(out)
with ZipFile(out) as z:assert all(z.read('earth-and-crown/'+str(f))==f.read_bytes() for f in files)
print(out,'source + CRC OK',count,report['pass'])
