from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from shutil import copy2
import sys,json,hashlib
d=Path(__file__).parent
n=int(sys.argv[1])
assert json.loads(Path('package.json').read_text())['version']==f'0.1.{n-1}'
samples=sorted((d/'samples').glob('*.json'))
name=f'泰拉：帝国时代_T{n:03d}_v0.1.{n-1}'
directory=d/f'play{n}'
directory.mkdir(exist_ok=True)
out=Path('../shared/downloads')/(name+'_试玩.zip')
with ZipFile(out,'w',ZIP_DEFLATED) as z:
 z.write('dist/泰拉：帝国时代.html',name+'.html')
 for file in samples:z.write(file,file.name)
 z.write('../PLAYTEST_T109.md','阶段测试.md')
 z.write(d/f'guide{n}.txt','如何试玩.txt')
with ZipFile(out) as z:
 assert z.testzip() is None
 z.extractall(directory)
 assert len(list(directory.glob('*.json')))==len(samples)
dst=Path('../library-files')/out.name
copy2(out,dst)
assert out.read_bytes()==dst.read_bytes()
print(out.name,len(samples),out.stat().st_size,hashlib.sha256(out.read_bytes()).hexdigest())
