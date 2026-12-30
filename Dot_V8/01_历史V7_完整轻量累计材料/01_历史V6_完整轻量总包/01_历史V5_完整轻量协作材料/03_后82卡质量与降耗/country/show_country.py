#!/usr/bin/env python3
"""Output only one country profile or a specific axis to preserve context."""
import argparse,json
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('country',nargs='?',default='LIST',help='V7 polity ID or LIST')
p.add_argument('--axis',choices=['G','I','C'])
p.add_argument('--era',type=int,choices=[1029,1096])
a=p.parse_args()
d=json.loads((Path(__file__).resolve().parent/'country_profiles_proposals.json').read_text())
if a.country.upper()=='LIST':
    print('ID\t国家\t时代\t既有验收入口\t拟议治理/产业/文化各2')
    for c in d['countries']:
        print(c['countryId'], c['name'], '/'.join(map(str,c['eras'])), ','.join(str(h['map'])+':'+str(h['id'] or 'MANUAL') for h in c['existingEventHooks']),sep='\t')
else:
    c=next((c for c in d['countries'] if c['countryId']==a.country.upper()),None)
    if c is None:p.error('invalid country ID')
    if a.era is not None and a.era not in c['eras']:p.error('country not available in this era')
    if a.era is not None:
        c['existingEventHooks']=[h for h in c['existingEventHooks'] if h['map']==a.era]
        c['baselineGameDesign']['startData']=[s for s in c['baselineGameDesign']['startData'] if s['map']==a.era]
        if a.era==1029 and c['countryId'] in ('URS','VIC','LEI'):
            c['activationWarning']='1029只读既有开局和国策；下列候选现代默认关闭，先做时代证据核实。'
    if a.axis is not None:
        c['axes']=[axis for axis in c['axes'] if axis['id']==a.axis]
    print(json.dumps({'status':d['status'],'rules':d['controlRules'],'sharedChoiceContract':d['sharedChoiceContract'],'country':c},ensure_ascii=False,separators=(',',':')))
