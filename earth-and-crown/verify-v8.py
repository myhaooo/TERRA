"""Validate traces from the running build using the unchanged Dot tools."""
import json,sys,subprocess,importlib.util
from pathlib import Path
folder=Path(sys.argv[1]).resolve()
card=sys.argv[2]
dot=Path('../Dot_V8')
tool=next(dot.glob('02*/playability_audit.py'))
base=next(dot.glob('01*/01*/01*/01*/01*/base_events'))
def load(p):return json.loads(p.read_text(encoding='utf-8'))
def module(file):
    spec=importlib.util.spec_from_file_location(file.stem,file)
    m=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
auditor=module(tool)
if int(card[1:])>=99:
    base=base.parent/'national_events'
    validator=module(base/'national_acceptance.py')
else:validator=module(base/'event_acceptance.py')
results={}
failed=0
for row in load(folder/f'{card}-audit.json'):
    event=row['id']
    for suffix in ['', '-normal', '-history']:
        f=folder/(event+suffix+'.json')
        if suffix and not f.exists():continue
        report=auditor.verify(row,auditor.load(f))
        results[f.stem]=report
        print(f.stem,report['status'])
        if report['failures'] or report['missing'] or not report['status'].endswith('_CONSISTENT_REVIEW'):
            print(report['failures'][:3],report['missing'][:4]);failed+=1
(folder/f'{card}-review.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
out=validator.check_trace(load(base/'manifest.json'),load(folder/f'{card}-trace.json'),card,'full')
(folder/f'{card}-report.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
print('V7/V5',out['pass'],'/',out['selected'],'checked,',out['not_run'],'not run',str(out['issues'])[:250])
if failed or out['status']!='PASS_REPORTED_RUNTIME_TRACE':sys.exit(1)
