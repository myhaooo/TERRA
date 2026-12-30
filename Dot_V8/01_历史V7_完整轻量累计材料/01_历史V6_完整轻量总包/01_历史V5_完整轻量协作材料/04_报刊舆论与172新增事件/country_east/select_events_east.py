#!/usr/bin/env python3
"""Print only candidate events for one nation or explicit event id; no changes to gameplay."""
import argparse,json,pathlib
p=argparse.ArgumentParser()
p.add_argument('selector',help='LIST、国别ID、或完整 EXPE_事件ID')
p.add_argument('--compact',action='store_true',help='one line JSON')
a=p.parse_args()
data=json.loads(pathlib.Path(__file__).with_name('events_east_proposals.json').read_text())
selector=a.selector.upper()
if selector=='LIST':
    print('nation / count / related card')
    for n,k in data['counts'].items():
        card=next(e['dependency']['relatedOriginalCountryCard'] for e in data['events'] if e['nation']==n)
        print(n,k,card)
elif selector in data['counts']:
    print(json.dumps({'status':data['status'],'events':[e for e in data['events'] if e['nation']==selector]},ensure_ascii=False,indent=None if a.compact else 2,separators=(',',':') if a.compact else None))
elif selector.startswith('EXPE_'):
    hit=[e for e in data['events'] if e['id']==selector]
    if not hit:p.error('unknown event')
    print(json.dumps(hit[0],ensure_ascii=False,indent=None if a.compact else 2,separators=(',',':') if a.compact else None))
else:p.error('unknown nation/id; use LIST')
