from pathlib import Path
import json,sys,subprocess as sp
root=Path('..')
folder=Path(__file__).parent
dot=root/'Dot_V8'
pack=root/'大地与冠冕_开发预备包'
base=next(dot.glob('01*/01*/01*/01*/01*/base_events'))
event_source=json.loads(next(pack.glob('08*/events.json')).read_text())
audit=next(dot.glob('02*/playability_audit.py'))
def run(*args):return sp.check_output([sys.executable,'-B',*args]).decode()
n=int(sys.argv[1]);card=f'T{n:03d}'
task=next(pack.glob(f'10*/tasks/{card}.md')).read_text()
h=run(audit,'--card',card,'--json')
s=json.loads(h)
if n<99:assert len(s)==6
else:
 import re
 ids=list(dict.fromkeys(re.findall(r'N[A-Z]{3}\d{2}',task)))
 assert ids and set(ids)=={r['id'] for r in s}
 base=base.parent/'national_events'
 assert base.is_dir()
 nav=base.parent/'card_route.py'
 assert 'national_events' in sp.check_output([sys.executable,'-B',nav.name,card],cwd=nav.parent).decode()
(folder/(card+'-audit.json')).write_text(h)
(folder/(card+'-task.md')).write_text(task)
for tier in ['full']:
 run(base/('event_acceptance.py' if n<99 else 'national_acceptance.py'),'list',base/'manifest.json','--card',card,'--tier',tier,'--out',folder/f'{card}-{tier}.json')
print(task.splitlines()[0],next(l for l in task.splitlines() if l.startswith('7.')))
for r in s:
 e=next(e for e in event_source if e['id']==r['id'])
 t=e['trigger'];assert r['trigger']==t
 print(e['id'],e['nation'],e['title'],','.join(e['places']),t['rule'],t['window'],t.get('condition'),{k:v for k,v in t.items() if k not in ('window','rule','condition','priority','once','phase')},t['phase'],e.get('afterText',''))
 for c,a in zip(e['choices'],r['choices']):
  assert c['effects']==a['expectedEffects']
  print(' ',c['text'],','.join(x['key']+str(x.get('args',x.get('value')))+('@'+str(x['after']) if x['after'] else '') for x in c['effects'] if x['op']!='flag'),*c.get('followUps',[]))
