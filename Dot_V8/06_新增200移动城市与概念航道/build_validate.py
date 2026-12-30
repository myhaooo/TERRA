#!/usr/bin/env python3
"""Build independent 200 candidate city proposals + 138 conceptual route edges.
Not game-source integration, positioning or pathfinding. No existing file edited.
"""
from pathlib import Path
from collections import Counter, defaultdict
import argparse,csv,json,re,unicodedata,zipfile,hashlib
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
REGIONS={'GAU':'高卢','LEI':'莱塔尼亚','VIC':'维多利亚','URS':'乌萨斯','YEN':'炎国','COL':'哥伦比亚','SIR':'叙拉古','KAZ':'卡西米尔','HIG':'东国','BOL':'玻利瓦尔','RIM':'雷姆必拓','KZD':'卡兹戴尔','MIN':'米诺斯','SAR':'萨尔贡'}
BUDGET={1029:{'GAU':17,'LEI':17,'VIC':17,'URS':17},
        1096:{'YEN':9,'URS':9,'VIC':9,'LEI':6,'COL':8,'SIR':5,'KAZ':5,'HIG':4,'BOL':3,'RIM':3,'KZD':3,'MIN':3,'SAR':3}}
CLOCK=['中央','北部','东北','东部','南部','西部','西北']
MERGE={
 (1096,'LEI'):{'西北':'西部'},
 (1096,'SIR'):{'西北':'西部','东北':'东部'},
 (1096,'KAZ'):{'东北':'东部'},
 (1096,'BOL'):{'北部':'中央'}}
EXTRA={(1096,'KZD'):['预备接驳区'],(1096,'MIN'):['东侧候选区','西侧候选区'],(1096,'SAR'):['外缘候选区']}
SIZE={'S':('SMALL','小型独立移动城镇'),'M':('MEDIUM','标准独立移动城市'),'L':('LARGE','大型独立移动城市')}
def norm(x):
 return re.sub(r'[\s·・\-—_，,。:：]+','',unicodedata.normalize('NFKC',str(x))).casefold()
def dump(path,obj):
 path.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def baseline_index(path):
 names=defaultdict(list); counts={}
 with zipfile.ZipFile(path) as z:
  for y in (1029,1096):
   f=next(x for x in z.namelist() if x.endswith(f'/{y}/places.json'))
   d=json.loads(z.read(f)); counts[y]=sum(bool(x['isCity']) for x in d)
   for x in d:
    for a in [x['name']]+x.get('otherNames',[]):
     names[norm(a)].append((y,x['id']))
 return names,counts
def connect(pairs,n):
 adjacency=defaultdict(set)
 for u,v in pairs: adjacency[u].add(v);adjacency[v].add(u)
 visit=set();q=[0]
 while q:
  u=q.pop()
  if u in visit: continue
  visit.add(u);q.extend(adjacency[u]-visit)
 assert len(visit)==n and min(map(len,adjacency.values()))>=2
 return adjacency
def graph_for(key,rows):
 year,reg=key; merges=MERGE.get(key,{})
 sectors={merges.get(r['sector'],r['sector']) for r in rows}
 zones=[s for s in CLOCK if s in sectors]+EXTRA.get(key,[])
 n=len(zones); target=BUDGET[year][reg]
 assert 3<=n<=target<=n*(n-1)//2,(key,n,target)
 docks=[]
 for i,s in enumerate(zones,1):
  docks.append({'dockId':f'MD{year}-{reg}-{i:02d}','scenario':year,'region':reg,'sector':s,
     'label':f'{REGIONS[reg]}·{s}候选接驳枢纽{i:02d}',
     'status':'PROPOSED_HUB_UNBOUND','active':False,'coordinates':None,'physicalCapacity':None,
     'require':'真实地形可通行、许可、容量及能源；是否可承载大型城市待实测'})
 pairs=[]
 # Ring gives topology at least one alternate pathway, *not* actual physical reachability.
 for i in range(n):
  e=tuple(sorted((i,(i+1)%n)))
  if e not in pairs:pairs.append(e)
 # Chords: deterministic short-range conceptual redundancy, never straight-line geographic claim.
 for gap in range(2,n):
  for i in range(n):
   e=tuple(sorted((i,(i+gap)%n)))
   if e not in pairs and len(pairs)<target:pairs.append(e)
 assert len(pairs)==target
 adjacency=connect(pairs,n)
 routes=[{'routeDraftId':f'MT{year}-{reg}-{j+1:02d}','scenario':year,'region':reg,'fromDock':docks[u]['dockId'],
          'toDock':docks[v]['dockId'],'undirectedTopology':True,'status':'PROPOSED_EDGE_UNBOUND','active':False,
          'actualTerrainPath':None,'require':'必须运行真实地图连通、坡度、宽度、能源、权限、吞吐、天气测试；无实路则关闭并重规划，不以拓扑数冒充航道数'}
         for j,(u,v) in enumerate(pairs)]
 return zones,docks,pairs,adjacency,routes
def main():
 ap=argparse.ArgumentParser()
 ap.add_argument('--old',type=Path,default=ROOT/'大地与冠冕_V7_含总指令.zip')
 ap.add_argument('--slots',type=Path,default=HERE.parent/'v7_mobile_expansion'/'reserved_slots.json')
 ap.add_argument('--check',action='store_true',help='Validate distributed JSON offline, no old archive required; if archive exists recheck baseline.')
 args=ap.parse_args()
 if args.check:
  c=json.loads((HERE/'city_proposals.json').read_text());g=json.loads((HERE/'route_graph_proposals.json').read_text())
  validate(c,g)
  if args.old.exists():
   names,counts=baseline_index(args.old);assert counts=={1029:360,1096:509}
   assert not {norm(x['displayName']) for x in c}&set(names)
  print('OK: offline schema/counts/topology; no runtime claim');return
 rows=list(csv.DictReader(open(HERE/'city_seed.psv',encoding='utf-8'),delimiter='|'))
 for r in rows:r['scenario']=int(r['scenario'])
 names,counts=baseline_index(args.old)
 slots=json.loads(args.slots.read_text()); assert len(slots)==200
 assert counts=={1029:360,1096:509}
 assert len(rows)==200 and len({norm(x['name']) for x in rows})==200
 assert not {norm(x['name']) for x in rows}&set(names)
 assert not any(re.search(r'山|河|原野|场',x['name']) for x in rows)
 groups=defaultdict(list)
 for r in rows:groups[r['scenario'],r['region']].append(r)
 slotGroups=defaultdict(list)
 for r in slots:slotGroups[r['scenario'],r['region']].append(r)
 assert set(groups)==set(slotGroups)
 result=[]; allDocks=[]; allRoutes=[]
 for key,rs in groups.items():
  y,reg=key; ss=slotGroups[key]; assert len(rs)==len(ss)
  zones,docks,pairs,adj,rr=graph_for(key,rs)
  allDocks+=docks; allRoutes+=rr; merges=MERGE.get(key,{})
  for i,(r,slot) in enumerate(zip(rs,ss)):
   ever=slot['officialNameCandidate']; canon=bool(ever)
   assert not canon or ever==r['name']
   zi=zones.index(merges.get(r['sector'],r['sector']))
   alternatives=sorted(adj[zi]); ai=alternatives[i%len(alternatives)]
   alt2=alternatives[(i+1)%len(alternatives)]
   choice=[zi,ai,alt2]; assert len(set(choice))==3
   routesNear=[r0['routeDraftId'] for r0,(u,v) in zip(rr,pairs) if zi in (u,v)]
   size,desc=SIZE[r['scale']]
   result.append({'slotId':slot['slotId'],'scenario':y,'region':reg,'country':REGIONS[reg],
     'displayName':r['name'],'independentCity':True,'mobilityClass':'SMALL_CITY' if r['scale']=='S' else 'FULL_CITY',
     'migrationSizeHint':size,'scaleDescription':desc,'sectorRelative':r['sector'],'locationHint':r['anchor'],
     'locationEvidence':'ORIGINAL_DESIGN_RELATIVE_ONLY' if not canon else 'CANON_RELATIVE_ONLY_COORDINATES_UNKNOWN',
     'economicSpecialty':r['specialty'],'initialInfrastructureHint':'公开的城市基础设施候选：实际地块形态、资源、人口、建设和接驳能力待验证',
     'designOrigin':'CANON_NAMED_STRICT_EVIDENCE' if canon else 'ORIGINAL_LORE_COMPATIBLE_DESIGN',
     'canonEvidence':{'source':'https://prts.wiki/w/戴菲恩','archive':'戴菲恩档案；《温德米尔的快乐之家》1093.11明信片(3)','limitations':'1093已存在、明确移动城市；1096开局可用待实际项目去重和年代复审'} if canon else None,
     'dockingOpportunities':[{'dockId':docks[k]['dockId'],'label':docks[k]['label'],
        'purpose':['首选停靠','替代停靠一','替代停靠二'][n],
        'reachability':'UNBOUND_NO_ACTUAL_PROOF','coordinates':None} for n,k in enumerate(choice)],
     'candidateIncidentTrunkIds':routesNear,'active':False,'cityId':None,'coordinates':None,
     'status':'DESIGN_ONLY_WAIT_ACTUAL_PROJECT',
     'integrationGuard':'真实城市/别名再去重、城体和旧址区分、时代权限、地形容量、资源守恒、完整真实回归。未绑定时不显示为已实装。'})
 assert sum(x['designOrigin']=='CANON_NAMED_STRICT_EVIDENCE' for x in result)==1
 g={'description':'共享航道概念拓扑，未生成实际格网路径、无坐标；全部关闭。',
    'countryRouteBudget':BUDGET,'docks':allDocks,'trunkRoutes':allRoutes,
    'routingRule':'每城三个候选停靠枢纽（首选+两替代），不存在真实路径证明。必须优先验证两个可达合法泊位和备用路，实际地形不符需重布，不能以概念图替代验收。',
    'crossBorder':'无预设跨国通行授权；如需跨境接驳后续显式申请，不改变领土。东国南北分属及权力边界须核真实剧本。'}
 validate(result,g);dump(HERE/'city_proposals.json',result);dump(HERE/'route_graph_proposals.json',g)
 with (HERE/'city_proposals.tsv').open('w',encoding='utf-8-sig',newline='') as f:
  cols=['slotId','scenario','region','country','displayName','designOrigin','migrationSizeHint','sectorRelative','locationHint','economicSpecialty','dockIds','dockLabels','status','active']
  w=csv.DictWriter(f,fieldnames=cols,delimiter='\t');w.writeheader()
  for r in result:
   row={k:r[k] for k in cols if k in r};row['dockIds']=' / '.join(x['dockId'] for x in r['dockingOpportunities']);row['dockLabels']=' / '.join(x['label'] for x in r['dockingOpportunities']);w.writerow(row)
 summary={'status':'STATIC_PASS_DESIGN_ONLY','baseNamedCityNodes':counts,'addIndependentProposals':{1029:100,1096:100},
   'projectedTotalsIfImplemented':{1029:460,1096:609},'newUniqueNames':200,'originalNames':199,'canonStrictNames':1,
   'sizeDistribution':dict(Counter(x['migrationSizeHint'] for x in result)),'proposedTrunkEdges':{y:sum(x['scenario']==y for x in allRoutes) for y in (1029,1096)},
   'proposedHubCount':{y:sum(x['scenario']==y for x in allDocks) for y in (1029,1096)},'proposedDockReferences':sum(len(x['dockingOpportunities']) for x in result),
   'duplicateNamesOriginalV7':0,'duplicatesAmongProposals':0,'checkedOldDistinctNamesAndAliases':len(names),'oldV7SHA256':hashlib.sha256(args.old.read_bytes()).hexdigest(),
   'cityRuntimeActivated':0,'actualTrunkBound':0,'actualReachability':'NOT_RUN; latest project unavailable','blockedOrUncertainCanonCandidates':'V7 candidate archive retained; no unverified name promoted into new city roster.'}
 dump(HERE/'summary.json',summary);print(json.dumps(summary,ensure_ascii=False,indent=2))
def validate(c,g):
 assert len(c)==200 and Counter(x['scenario'] for x in c)=={1029:100,1096:100}
 assert len({x['slotId'] for x in c})==200 and len({norm(x['displayName']) for x in c})==200
 assert not any(x['active'] or x['cityId'] is not None or x['coordinates'] is not None for x in c)
 assert Counter(x['designOrigin'] for x in c)=={'ORIGINAL_LORE_COMPATIBLE_DESIGN':199,'CANON_NAMED_STRICT_EVIDENCE':1}
 assert not any(re.search(r'山|河|原野|场',x['displayName']) for x in c)
 ds={x['dockId']:x for x in g['docks']}; rs=g['trunkRoutes']
 assert len(ds)==len(g['docks']) and len({x['routeDraftId'] for x in rs})==138
 assert Counter(x['scenario'] for x in rs)=={1029:68,1096:70}
 assert len({(x['scenario'],x['region'],tuple(sorted((x['fromDock'],x['toDock'])))) for x in rs})==138
 for x in rs:
  for d in (x['fromDock'],x['toDock']):
   assert d in ds and ds[d]['region']==x['region'] and ds[d]['scenario']==x['scenario']
  assert x['fromDock']!=x['toDock'] and not x['active'] and x['actualTerrainPath'] is None
 for r in c:
  ops=r['dockingOpportunities']; assert len(ops)==len({x['dockId'] for x in ops})==3
  for o in ops:
   d=ds[o['dockId']]; assert d['scenario']==r['scenario'] and d['region']==r['region'] and not d['active']
   assert o['reachability']=='UNBOUND_NO_ACTUAL_PROOF'
 for y,regs in BUDGET.items():
  for reg,ct in regs.items():
   nodes=[d for d in ds.values() if d['scenario']==y and d['region']==reg]
   keys={d['dockId']:i for i,d in enumerate(nodes)}
   edges=[(keys[x['fromDock']],keys[x['toDock']]) for x in rs if x['scenario']==y and x['region']==reg]
   assert len(edges)==ct;connect(edges,len(nodes))
if __name__=='__main__':main()
