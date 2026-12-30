import hashlib,json,sys,zipfile
from pathlib import Path
src=Path(sys.argv[1]);out=Path(sys.argv[2])
z=zipfile.ZipFile(src) if src.is_file() else None
names=z.namelist() if z else [p.relative_to(src).as_posix() for p in src.rglob('*') if p.is_file()]
data={}; hashes={}
for key,filename in [('tasks','field_tasks.json'),('culture','culture.json'),('interface','interface_zh.json')]:
 hits=[n for n in names if n.endswith('/'+filename)]
 if len(hits)!=1: raise ValueError(hits)
 raw=z.read(hits[0]) if z else (src/hits[0]).read_bytes()
 data[key]=json.loads(raw);hashes[filename]=hashlib.sha256(raw).hexdigest()
out.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
print(json.dumps({'tasks':len(data['tasks']),'policies':len(data['culture']['policies']),'sha256':hashes},ensure_ascii=False))
