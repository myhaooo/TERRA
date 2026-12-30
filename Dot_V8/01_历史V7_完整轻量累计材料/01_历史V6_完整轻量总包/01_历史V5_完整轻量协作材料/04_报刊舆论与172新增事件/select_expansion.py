#!/usr/bin/env python3
"""Read-only proposal router. Does not execute game or apply effects."""
import argparse,collections,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parent
def extract(p):
 d=json.loads(p.read_text(encoding='utf-8'))
 if isinstance(d,list):return d
 for k in ('events','proposals','candidates','rows'):
  if isinstance(d.get(k),list):return d[k]
 raise ValueError(f'{p.name}: event list not found')
def load():
 groups={}
 for name in ('country_west','country_east'):
  ps=[p for p in (ROOT/name).glob('*.json') if 'event' in p.name and ('proposal' in p.name or 'candidate' in p.name)]
  if len(ps)!=1:raise ValueError(f'{name}: expected unique event data, got {ps}')
  groups[name]=extract(ps[0])
 groups['general']=extract(ROOT/'general/general_events.json')
 groups['press']=extract(ROOT/'press/press_events.json')
 return groups
def nations(e):
 x=e.get('nation',e.get('countryId',e.get('countrySelector',e.get('countries',[]))))
 if isinstance(x,str):return [x]
 return x
def chosen(e):
 c=e.get('choices',e.get('options',[]))
 return c if isinstance(c,list) else list(c.values()) if isinstance(c,dict) else []
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('selector',nargs='?',default='LIST');p.add_argument('--titles',action='store_true');p.add_argument('--lint',action='store_true');a=p.parse_args()
 groups=load();events=[e for rows in groups.values() for e in rows];x=a.selector.upper()
 if a.lint:
  assert len(events)==len({e['id'] for e in events})==172
  assert len({e['title'] for e in events})==len(events)
  assert all(len(chosen(e))==2 for e in events)
  assert len(groups['country_east'])==65 and len(groups['country_west'])==60 and len(groups['general'])==35 and len(groups['press'])==12
  counts=collections.Counter(c for k in ('country_east','country_west') for e in groups[k] for c in nations(e))
  assert len(counts)==19,counts
  anchors=extract(ROOT/'titles/stage_title_anchors.json')+extract(ROOT/'titles/supplement_country_anchors.json')
  assert len(anchors)==len({i['anchorId'] for i in anchors})==len({i['title'] for i in anchors})==129
  assert all(e['titleAnchorId'] in {i['anchorId'] for i in anchors} for e in groups['general'])
  print(json.dumps({'status':'STATIC_PASS_ONLY','totalNewProposals':len(events),'choiceCount':sum(len(chosen(e)) for e in events),'nationCounts':dict(counts),'titleAnchors':len(anchors),'gameStatus':'NOT_RUN'},ensure_ascii=False));return
 if x=='LIST':
  for n,rs in groups.items():print(n,len(rs))
  counts=collections.Counter(c for k in ('country_east','country_west') for e in groups[k] for c in nations(e))
  for c,n in sorted(counts.items()):print(c,n)
  return
 if a.titles:
  rows=extract(ROOT/'titles/stage_title_anchors.json')+extract(ROOT/'titles/supplement_country_anchors.json')
  filtered=[i for i in rows if i.get('countryCandidate')==x or i['anchorId'].upper()==x]
 elif x in ('GENERAL','PRESS','COUNTRY_EAST','COUNTRY_WEST'):
  filtered=groups[x.lower()]
 else:
  filtered=[e for e in events if e['id'].upper()==x or x in nations(e)]
 if not filtered: p.error('unknown selector; run LIST first')
 print(json.dumps({'status':'proposal_only_not_integrated','entries':filtered},ensure_ascii=False,separators=(',',':')))
if __name__=='__main__':main()
