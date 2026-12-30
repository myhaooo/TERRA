"""Optional T099 QA runner for Gemini. No signing or progress edits. Default is a dry run."""
from pathlib import Path
import argparse,hashlib,json,os,shutil,subprocess,sys
root=Path(__file__).resolve().parents[1]
app=root/'earth-and-crown'
ap=argparse.ArgumentParser(description='Creates a new T099 evidence directory only with --run. Install npm dependencies first.')
ap.add_argument('--run',metavar='NEW_DIRECTORY',help='One new folder name under evidence/. Never replace the handoff logs.')
a=ap.parse_args()
name=a.run or 'T099-run01'
if not name or len(name)>72 or name in ('.','..') or not all(c.isalnum() or c in '._-' for c in name):
    raise SystemExit('Expected a short new folder name')
qa=root/'evidence'/name
rel='../evidence/'+name
tests=[
 ('T099_0.log',['node','--test','--test-name-pattern=T099','country-cards.test.mjs']),
 ('ui99_0.log',[shutil.which('npm') or 'npm','run','build']),
 ('ui99_1.log',[sys.executable,'-B','domain_ui.py','T099']),
 ('verify99_0.log',['node','v8-run.mjs',rel,'T099']),
 ('verify99_1.log',[sys.executable,'-B','verify-v8.py',rel,'T099'])]
for f,cmd in tests:print(f,' '.join(cmd))
if not a.run:raise SystemExit(0)
if (root/'evidence').is_symlink() or qa.exists():raise SystemExit('Choose a new directory')
if not (app/'node_modules').is_dir():raise SystemExit('Run npm ci in earth-and-crown first')
qa.mkdir(parents=True)
(qa/'samples').mkdir()
for suffix in ('audit.json','full.json','task.md'):
    f='T099-'+suffix
    shutil.copy2(root/'scratch/v8'/f,qa/f)
env={**os.environ,'EAC_RELEASE_DIR':str(qa/'samples'),'NO_COLOR':'1','PYTHONUTF8':'1'}
data={'card':'T099','source_sha256':{},'steps':[],'status':'INCOMPLETE'}
for p in sorted(app.rglob('*')):
    if p.is_file() and not p.is_symlink() and not set(p.relative_to(app).parts)&{'dist','__pycache__','node_modules','.git'}:
        data['source_sha256'][p.relative_to(app).as_posix()]=hashlib.sha256(p.read_bytes()).hexdigest()
def save():
    (qa/'run.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
save()
for f,cmd in tests:
    with (qa/f).open('wb') as log:
        result=subprocess.run(cmd,cwd=app,env=env,stdout=log,stderr=subprocess.STDOUT)
    data['steps'].append({'command':cmd,'log':f,'exit':result.returncode})
    save()
    if result.returncode:raise SystemExit('Stopped. Inspect '+str(qa/f))
    if f=='ui99_1.log' and not (qa/'samples/URS-7.json').is_file():
        raise SystemExit('Browser did not export URS-7.json')
def read(f):return json.loads((qa/f).read_text('utf8'))
r=read('T099-report.json')
if r['status']!='PASS_REPORTED_RUNTIME_TRACE' or r['pass']!=r['selected'] or r['selected']!=211:
    raise SystemExit('Check the full original acceptance set')
reviews=read('T099-review.json')
if not all(str(v.get('status','')).endswith('_CONSISTENT_REVIEW') for v in reviews.values()):raise SystemExit('Inspect V8 review')
if not all('NURS'+str(i).zfill(2) in reviews for i in range(1,11)) or 'NURS07-normal' not in reviews:
    raise SystemExit('Check all ten cases and the UI route')
observations=[r for r in read('T099-trace.json')['results'] if r['case_id'].startswith('T099/fulfillment/')]
if len(observations)!=2 or not all(r['status']=='observed' and 'transportStatus' in r for r in observations):
    raise SystemExit('Check both status fields and compare transport receipts')
data['status']='TRACE_CHECKS_COMPLETE_REVIEW_REQUIRED'
save()
print('Inspect receipts, logs, effects, and delayed replay in',qa)
print('No signing, no change to PROGRESS.md, no copy over original traces.')
