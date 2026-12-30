"""Pack a manually staged result, without changing game source, status or evidence."""
from pathlib import Path
import sys,json,hashlib,zipfile,subprocess,argparse,re
base=Path(__file__).resolve().parents[1]
roles={'earth-and-crown':'SOURCE','大地与冠冕_开发预备包':'DATA','Dot_V8':'DATA','tests':'TESTS','tools':'TESTS','evidence':'TEST_EVIDENCE','saves':'SAVES','checkpoints':'ROLLBACK','play':'ASSET','docs':'DOCUMENT',
       'PROGRESS.md':'PROGRESS','CHANGELOG.md':'PROGRESS','RETURN.json':'PROGRESS','README.md':'RUN_GUIDE','changes.patch':'DOCUMENT'}
def main():
 ap=argparse.ArgumentParser(description='Package a manually reviewed return folder. Does not run or sign any card.')
 ap.add_argument('folder',type=Path)
 ap.add_argument('output',type=Path)
 args=ap.parse_args()
 folder=args.folder.resolve()
 out=args.output.resolve()
 if not folder.is_dir() or out.exists() or out.is_relative_to(folder) or out.suffix.lower()!='.zip':
  raise SystemExit('Use an existing staging folder and a new ZIP path outside it.')
 def read(name):return (folder/name).read_text(encoding='utf-8')
 record=json.loads(read('RETURN.json'))
 build=record.get('build')
 card=record.get('last_signed_card')
 if not build or not isinstance(build,str) or not re.fullmatch(r'T\d{3}',card or ''):
  raise SystemExit('Set build and last_signed_card in RETURN.json using verified records')
 for name in ['README.md','PROGRESS.md','CHANGELOG.md','earth-and-crown/package.json','earth-and-crown/package-lock.json','earth-and-crown/main.ts','earth-and-crown/index.html']:
  if not (folder/name).is_file():raise SystemExit('Missing '+name)
 if card not in read('PROGRESS.md'):raise SystemExit('Check PROGRESS.md against RETURN.json')
 files=[];rows=[];names=set()
 for f in sorted(folder.rglob('*')):
  rel=f.relative_to(folder)
  if f.is_symlink():raise SystemExit('Symlink in staging folder: '+str(rel))
  if not f.is_file():continue
  key=rel.as_posix()
  if any(part in ('node_modules','__pycache__','dist','.git','.venv') or part.startswith('.') for part in rel.parts):
   raise SystemExit('Remove dependencies, build outputs and hidden files from staging: '+key)
  if f.suffix.lower() in {'.key','.pem','.p12','.pyc'} or ':' in key or '\\' in key or key.casefold() in names:
   raise SystemExit('Inspect path: '+key)
  names.add(key.casefold())
  role=roles.get(rel.parts[0])
  if not role:raise SystemExit('Move unclassified material to the matching folder from the guide: '+key)
  if role=='SOURCE' and (key.endswith('.test.mjs') or f.name in ['domain_ui.py','playtest.py','verify-v8.py']):role='TESTS'
  data=f.read_bytes()
  rows.append({'path':key,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'role':role})
  files.append((f,key))
 missing={'SOURCE','PROGRESS','TESTS','SAVES','ROLLBACK','RUN_GUIDE','TEST_EVIDENCE'}-{r['role'] for r in rows}
 if missing:raise SystemExit('Cannot present this as a complete review archive. Missing roles: '+str(sorted(missing)))
 manifest={'build':build,'taskCheckpoint':card,'members':rows}
 with zipfile.ZipFile(out,'x',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for f,key in files:z.write(f,key)
  z.writestr('delivery_manifest.json',json.dumps(manifest,ensure_ascii=False,indent=2))
 audit=next((base/'Dot_V8').glob('03*/audit_delivery_zip.py'))
 subprocess.run([sys.executable,'-B',str(audit),str(out)],check=True)
 print('ZIP SHA256',hashlib.sha256(out.read_bytes()).hexdigest())
 print('Packaging only. Send actual files for independent verification. No automatic upload.')
if __name__=='__main__':main()
