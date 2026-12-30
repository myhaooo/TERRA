#!/usr/bin/env python3
"""Offline structural checks; never implies actual picture or game runtime review."""
from pathlib import Path
from collections import defaultdict,Counter
import json,csv,re
P=Path(__file__).resolve().parent
d=json.loads((P/'portrait_manifest.json').read_text(encoding='utf-8'));r=d['records']; s=d['summary']
assert len(r)==s['count']==121
assert len({x['candidate_id'] for x in r})==121
assert len({(x['nation'],x['rosterName']) for x in r})==121
assert all(not x['integrate'] and not x['actualImageDownloaded'] and x['rightsStatus']=='REFERENCE_ONLY_UNVERIFIED_REUSE' for x in r)
links=defaultdict(set)
all_assets=[]
for x in r:
 a=x['storySprites']+[z for y in x['operatorProfiles'] for z in y['assets']]
 assert bool(a)==(x['visualStatus']=='SOURCE_LINKED_UNREVIEWED')
 for v in a:
  assert v['url'].startswith('https://media.prts.wiki/')
  links[v['url']].add(x['candidate_id'])
 all_assets+=a
assert len(links)==len(all_assets)==328
assert all(len(v)==1 for v in links.values())
assert sum(x['visualStatus']=='SOURCE_LINKED_UNREVIEWED' for x in r)==s['withNamedArtURL']==113
assert s['unresolved']==8
assert sum(len(x['storySprites']) for x in r)==166
assert sum(len(p['assets']) for x in r for p in x['operatorProfiles'])==162
with open(P/'portrait_manifest.tsv',encoding='utf-8-sig') as f: assert len(list(csv.DictReader(f,delimiter='\t')))==121
doc=(P/'portrait_index.html').read_text()
assert doc.count('<tbody>')==1 and doc.count('<tr data-nation=')==121
assert '<img ' not in doc and not re.search(r'<(?:link|script|iframe)\b[^>]*\b(?:href|src)=',doc)
x={x['rosterName']:x for x in r}
assert x['西蒙娜（雪绒）']['canonicalName']=='西蒙娜（寒檀）'
assert all(p['name']!='雪绒' for p in x['西蒙娜（雪绒）']['operatorProfiles'])
assert x['当朝真龙（姓名未核）']['canonicalName']=='炎礼'
print('PASS STATIC: 121 records; 113 linked / 8 unresolved; 328 unique source-image URLs; cross-person duplicate URL zero; reference-only, no image bytes/assets published; actual visual/era/engine review NOT_RUN.')
