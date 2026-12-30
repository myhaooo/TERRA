"""Run with Python 3.10+ in any directory. No game code or network calls."""
from pathlib import Path
import json, csv, heapq, re, math, collections
from collections import Counter,defaultdict
from xml.etree import ElementTree
R=Path(__file__).resolve().parents[1]
P={int(p.name[:2]):p for p in R.iterdir() if p.is_dir() and p.name[:2].isdigit()}
def read(i,s):return json.loads((P[i]/s).read_text(encoding='utf8'))
def keyed(a):
 d={n['id']:n for n in a};assert len(a)==len(d);return d
def linked(d):
 stack=[next(iter(d))];seen=set()
 while stack:
  v=stack.pop()
  if v in seen:continue
  seen.add(v);stack += [i for i in d[v]['adjacent'] if i in d]
 return seen==set(d)
def dist(a,b):
 x,y=a;u,v=b;q=x-y//2-u+v//2;r=y-v;return max(abs(q),abs(r),abs(q+r))
def coords(n):return (n['col'],n['row'])
def route(graph,closed):
 q=[(0,'G4')];seen=set()
 while q:
  c,x=heapq.heappop(q)
  if x=='T1':return c
  if x in seen:continue
  seen.add(x)
  for n,l,g in graph[x]:
   if n not in seen and not closed.intersection(g):heapq.heappush(q,(c+l,n))
def dag(records,ks):
 visited=set();stack=set()
 def visit(i):
  if i in visited:return
  assert i not in stack,i;stack.add(i)
  for k in ks:
   for t in records[i][k]:assert t in records;visit(t)
  stack.remove(i);visited.add(i)
 for k in records:visit(k)
def audit():
 if not __debug__:raise RuntimeError('Run without -O')
 for path in R.rglob('*.json'):json.loads(path.read_text(encoding='utf8'))
 summary={};T={};ids=read(2,'identities.json')
 for y in ('1029','1096'):
  grid=read(2,y+'/grid.json');sites=keyed(read(2,y+'/places.json'));T[y]=sites
  a=read(2,y+'/routes.json');reg=grid['codes'];g=grid['rows'];c=grid['claims'];rv=a['river'];W=grid['width'];H=grid['height']
  assert len({s['name'] for s in sites.values()})==len({coords(s) for s in sites.values()})==len(sites)
  assert len({s['placeId'] for s in sites.values()})==len(sites)
  assert len(g)==len(c)==H and all(len(t)==W for t in g+c)
  assert set(''.join(g))<=set(grid['key'])
  assert set(''.join(c))<=set(' '+''.join(chr(65+i) for i in range(len(reg))))
  for n in sites.values():
   x,z=coords(n);assert g[z][x] not in '#?~' and n['terrain']==g[z][x] and c[z][x]==chr(65+reg.index(n['region'])),n['id']
   assert ids[n['placeId']][y]==dict(id=n['id'],name=n['name'])
   assert abs((x+.5+.5*(z%2))/(W+.5)-n['u'])<1e-6 and abs(n['v']-(z+.5)/H)<1e-6
   assert not any(k in n for k in ('source','nameOrigin','placement'))
  assert linked(sites) and all(linked({k:v for k,v in sites.items() if v['region']==a1}) for a1 in reg)
  assert len(a['roads'])==len(keyed(a['roads']))==len(set(tuple(sorted(d['ends'])) for d in a['roads']))
  # Validate the packaged old-to-new index without requiring the old archive.
  moves=list(csv.DictReader((P[2]/y/'v5_to_v6.csv').read_text('utf-8-sig').splitlines()))
  assert len(moves)==(365 if y=='1029' else 443) and {j['id'] for j in moves}=={z for z in sites if not z.startswith('D')}
  for j in moves:
   v=sites[j['id']]
   assert (int(j['v6Col']),int(j['v6Row']))==tuple(coords(v))
   assert j['name']==v['name'] and j['placeId']==v['placeId'] and j['toTerrain']==v['terrain']
   assert 0<=int(j['v5Col'])<W and 0<=int(j['v5Row'])<H
  joins=list(csv.DictReader((P[2]/y/'roads_v5_to_v6.csv').read_text('utf-8-sig').splitlines()))
  lookup={tuple(sorted(v['ends'])):v['id'] for v in a['roads'] if not any(k.startswith('D') for k in v['ends'])}
  assert len(joins)==len({j['v5'] for j in joins})==(739 if y=='1029' else 874)
  assert sum(not j['v6'] for j in joins)==(0 if y=='1029' else 729)
  for j in joins:
   assert {j['start'],j['end']}<=set(sites)
   assert j['v6']==lookup.get(tuple(sorted([j['start'],j['end']])),'')
   assert j['operation']==('复核路权与剩余格数' if j['v6'] else '从在途末站重寻')
  def walk(p,sea=False):
   check=[]
   for j,(x,z) in enumerate(p):
    assert 0<=x<W and 0<=z<H and (g[z][x]=='~' if sea else g[z][x] not in '~#?')
    if not j:continue
    assert dist(p[j-1],p[j])==1
   return check
  graph=defaultdict(list);adj=read(2,y+'/adjacency.json')
  cts=keyed(a.get('corridors',[]))
  assert rv is None and len(cts)==(7 if y=='1029' else 0)
  assert set(cts)==({f'B{j}' for j in range(1,8)} if y=='1029' else set())
  for ed in a['roads']:
   x,z=ed['ends'];p=ed['path'];assert p[0]==list(coords(sites[x])) and p[-1]==list(coords(sites[z]))
   assert len(p)-1==ed['length']>0 and ed['capacity']>0
   crossed=walk(p)
   if y=='1029':
    linkedCuts=[v for v in cts.values() if v['roadId']==ed['id']]
    assert set(k['id'] for k in linkedCuts)|{o for o in (x,z) if o.startswith('P')}==set(ed['gates'])
    for cut in linkedCuts:
     assert not cut['blocksOffRoad'] and cut['ends']==ed['ends'] and cut['capacity']==ed['capacity'] and cut['at'] in ed['ends']
   rights=list(dict.fromkeys(reg[ord(c[v][u])-65] for u,v in p if c[v][u]!=' '))
   assert rights==ed['through']
   for u,v in [(x,z),(z,x)]:graph[u].append((v,ed['length'],ed['gates']))
  for k,v in sites.items():assert sorted(v['adjacent'])==sorted(adj[k])==sorted(q[0] for q in graph[k])
  for r in a['sea']:
   walk(r['path'],True)
   assert [r['path'][0],r['path'][-1]]==r['berths']
   assert all(dist(coords(sites[i]),b)==1 for i,b in zip(r['ports'],r['berths']))
  for r in a['moves']:
   assert not walk(r['path']);assert r['path'][0]==list(coords(sites[r['id']])) and list(coords(sites[r['via']])) in r['path'] and r['path'][-1]==r['stop'] and len(r['path'])==r['length']+1
  if y=='1029':
   checks=[route(graph,set(k)) for k in ([],['B3'],['B2','B3','B4'],cts)]
   assert checks==[49,110,176,None];assert len(a['moves'])==10 and a['moves'][0]['length']==46
   assert {v['id'] for v in sites.values() if v['mobile']}=={v['id'] for v in a['moves']}
   assert len(set(i for e in a['towers'] for i in e))==8
   summary['detours']=checks
  def onecomponent(test):
   fill={j*W+i for j,line in enumerate(g) for i,v in enumerate(line) if test(v)}
   if not fill:return 0
   size=len(fill);fifo=[fill.pop()]
   for pos in fifo:
    j,i=divmod(pos,W);o=j%2
    for x,z in ((i+1,j),(i-1,j),(i+o,j+1),(i+o-1,j+1),(i+o,j-1),(i+o-1,j-1)):
     q=z*W+x
     if 0<=x<W and 0<=z<H and q in fill:fill.remove(q);fifo.append(q)
   assert not fill,(y,'isolated cells',len(fill))
   return size
  seaCount=onecomponent(lambda v:v=='~')
  dryCount=onecomponent(lambda v:v not in '#?~')
  assert seaCount==(0 if y=='1029' else 109522) and dryCount==read(2,'scale.json')[y]['passable']
  if y=='1096':assert g[-1][-1]=='~'
  for loc in sites.values():
   if not loc['port']:continue
   i,j=coords(loc);o=j%2
   assert any(g[z][x]=='~' for x,z in ((i+1,j),(i-1,j),(i+o,j+1),(i+o-1,j+1),(i+o,j-1),(i+o-1,j-1)))
  summary[y+'_seaCells']=seaCount
  resources=read(2,y+'/resources.json')['layers']
  assert len(resources)==4
  for lyr in resources.values():
   assert len(lyr)==H and all(len(s)==W and s.isdigit() for s in lyr)
   assert all(lyr[j][i]=='0' for j in range(H) for i in range(W) if g[j][i] in '~#?')
  b=read(2,y+'/boundaries.json');assert {v['region'] for v in b['zones']}==set(reg)
  for i,z in enumerate(b['zones']):
   ar=sum(x*t-u*h for ring in z['rings'] for (x,h),(u,t) in zip(ring,ring[1:]))/2
   assert all(r[0]==r[-1] for r in z['rings']) and abs(ar-math.sqrt(3)/2*sum(r.count(chr(65+i)) for r in c))<.1,(i,ar)
  svg=ElementTree.parse(next(P[2].glob('*'+y+'.svg')))
  index={e.get('id') for e in svg.iter()};assert all('name_'+k in index for k in sites)
  cities=read(4,'cities_'+y+'.json');assert keyed(cities)=={i:v for i,v in sites.items() if v['isCity']}
  allStarts=[q for q in read(4,'starts.json') if str(q['map'])==y]
  assert len(allStarts)==len(reg)
  for s in allStarts:
   group=[n for n in cities if n['region']==s['id']]
   assert s['cityCount']==len(group) and sum(n['population'] for n in group)==s['population']
   assert all(sum(j['workforce'].values())==j['available']==j['population']*42//100 for j in group)
   assert s['workers']==sum(v['available'] for v in group) and s['workers']==sum(s['workforce'].values())
   assert s['seat'] in sites and sites[s['seat']]['region']==s['id']
   for key,target in [('storage','stocks'),('buildings','buildings')]:
    assert all(sum(p[key][r] for p in group)==q for r,q in s[target].items())
  prev=read(2,'scale.json')[y]
  assert 1.5<=prev['areaMultiple']<=2 and len(cities)==math.ceil(1.5*prev['v6Cities'])
  assert prev['roads']==len(a['roads']) and prev['rail']==sum(j['rail'] for j in a['roads'])
  assert prev['landSteps']==sum(j['length'] for j in a['roads'])
  assert prev['passable']==sum(q not in '#~?' for r in g for q in r)
  summary[y]=[len(sites),len(cities),len(a['roads']),sum(v['length'] for v in a['roads']),len(a['sea']),sum(v['rail'] for v in a['roads'])]
 E=keyed(read(8,'events.json'));assert len(E)==172
 refs=read(1,'sources.json');pred=read(8,'predicates.json');nats=keyed(read(4,'polities.json'));cmd=read(9,'event_commands.json');st=read(9,'stat_registry.json')
 for k,e in E.items():
  assert set(e['places'])<=set(T[str(e['map'])]) and e['nation'] in nats and set(e['sources'])<=set(refs) and e['trigger']['rule'] in pred
  assert len(e['choices'])==2 and sum(p['aiWeight'] for p in e['choices'])==100 and e['body'] and e['afterText']
  assert set(e['followUps'])<=set(E)
  for opt in e['choices']:
   assert len(opt['effects'])>=2 and opt['text']
   for g in opt['effects']:
    assert g['op']=='flag' or (g['op']=='delta' and g['key'] in st) or (g['op']=='command' and g['key'] in cmd)
 assert len(read(8,'field_tasks.json'))==18
 tech=keyed(read(6,'tech.json'));focus=keyed(read(7,'focus.json'));weap=keyed(read(6,'weapons.json'));units=keyed(read(6,'units.json'))
 dag(tech,['requires']);dag(focus,['allOf','anyOf'])
 for k,v in focus.items():
  for q in v['exclusive']:assert k in focus[q]['exclusive']
  assert v['effects'] and v['turns']>0
 for a in nats:
  assert len([f for f in focus.values() if f['nation']==a])==6 and 'SPEC_'+a in units
  assert read(8,'by_country/'+a+'.json')==[e for e in E.values() if e['nation']==a]
  assert read(7,'by_country/'+a+'.json')['nationalTech']==[v for v in tech.values() if v['nation']==a]
 for j in [*units.values(),*weap.values(),*read(5,'buildings.json')]:assert set(j['requires'])<=set(tech)
 for j in units.values():assert j['equipment'] in weap and set(j['counters'])<=set(units)
 for j in read(5,'items.json'):assert set(j['tech'])<=set(tech)
 people=keyed(read(6,'officers.json'));assert len(people)==54
 for p in people.values():assert p['nation'] in nats and set(p['specialties'])<=set(units) and p['unlock'] in ['开局在册',*focus]
 for a in read(6,'starting_forces.json'):
  members=[v for g in a['groups'] for v in g['units']]
  s=next(v for v in read(4,'starts.json') if v['id']==a['nation'] and v['map']==a['map'])
  assert sum(units[k]['labor'] for k in members)==a['active']<=s['workforce']['military']+s['workforce']['free']
  assert 'SPEC_'+a['nation'] in members and all(T[str(a['map'])][v['at']]['region']==a['nation'] for v in a['groups'])
  assert set(a['readyTech'])<=set(tech)
 assert len(read(7,'relations.json'))==159
 n=read(2,'eras.json')['layers'][3];p=read(2,'1096/grid.json')
 assert len(n['coastalPatch'])==174 and all(p['rows'][y][x]==post for x,y,pre,post in n['coastalPatch'])
 change={(x,y) for x,y,pre,post in n['coastalPatch']}
 for z in read(2,'1096/routes.json')['sea']:
  if z['id'] in n['seaRoutesEnabled']:assert not any(tuple(t) in change for t in z['path'])
 assert len(read(2,'1029/boundaries.json')['water'])==0
 assert len(read(2,'1096/boundaries.json')['water'])==1
 summary['events']=len(E);summary['choices']=sum(len(j['choices']) for j in E.values());summary['nations']=len(nats)
 summary['technology']=len(tech);summary['focus']=len(focus);summary['units']=len(units);summary['crossEra']=sum(len(v)==2 for v in ids.values())
 # Cross-file completeness and handoff audit. The oracles are for this release.
 opening=read(4,'starts.json');troops=read(6,'starting_forces.json')
 pairs={(i['map'],i['id']) for i in opening}
 assert len(pairs)==len(opening)==len(troops)==22
 assert pairs=={(i['map'],i['nation']) for i in troops}=={(i['period'],i['nation']) for i in people.values() if i['unlock']=='开局在册'}
 obj=read(9,'objectives.json')
 assert set(obj['1029']['rules'])=={a for y,a in pairs if y==1029}
 assert set(obj['1096']['active'])=={a for y,a in pairs if y==1096}
 for a in nats:assert read(7,'by_country/'+a+'.json')['nationalFocus']==[p for p in focus.values() if p['nation']==a]
 assert all(set(i['onComplete'])<=set(st) for i in focus.values())
 assert all(k['skill']['when'] in read(6,'ability_conditions.json') for k in people.values())
 assert set(read(9,'operation_index.json'))==set(cmd)
 choices={q['id']:q for evt in E.values() for q in evt['choices']}
 vec=keyed(read(9,'choice_vectors.json'));assert len(vec)==len(choices)==344
 for cid,case in vec.items():
  assert choices[cid]['effects']==case['expected'] and set(case['observe'])<=set(E)
 for t in read(1,'timeline.json'):
  assert set(t['events'])<=set(E) and set(t['source'])<=set(refs)
 assert all(set(i['sources'])<=set(refs) for i in read(1,'人物考据.json'))
 records=list(csv.DictReader((P[1]/'names_internal.csv').read_text('utf-8-sig').splitlines()))
 assert len(records)==1098 and all(T[i['map']][i['id']]['name']==i['display'] for i in records)
 checks=list(csv.DictReader((P[5]/'财政敏感性.csv').read_text('utf-8-sig').splitlines()))
 assert len(checks)==66 and len([q for q in checks if float(q['net'])<0 and q['case']=='封锁'])==19 and all(float(q['net'])>0 for q in checks if q['case']=='基准')
 taskRows=list(csv.DictReader((P[10]/'分阶段任务表.csv').read_text('utf-8-sig').splitlines()))
 assert len(taskRows)==137
 for k,record in enumerate(taskRows,1):
  tag=f'T{k:03}';assert record['任务']==tag
  content=(P[10]/'tasks'/(tag+'.md')).read_text('utf-8')
  assert len(re.findall(r'^[1-8]\. \*\*',content,re.M))==8 and record['本次目标'] in content
 for path in R.rglob('*.md'):
  for link in re.findall(r'\]\(([^\s)]+)\)',path.read_text('utf8')):
   if '://' not in link and not link.startswith('#'):assert (path.parent/link.split('#')[0]).exists(),(path,link)
 summary.update(orders=len(cmd),openingPairs=len(pairs),officers=len(people),budgetCases=len(checks),taskCards=len(taskRows))
 return summary
if __name__=='__main__':print(json.dumps(audit(),ensure_ascii=False,indent=2))
