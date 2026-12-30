from validate import read, keyed, P
from collections import Counter
import csv,math
def verify():
 if not __debug__:raise RuntimeError('use python without -O')
 f=read(6,'formations.json');layers=keyed(f['levels']);cost=f['congestion']
 tech=keyed(read(6,'tech.json'));units=keyed(read(6,'units.json'));hulls=keyed(read(6,'landships.json'));pol=read(7,'culture.json')
 assert len(hulls)==3 and len(pol['policies'])==4
 for a in list(hulls.values())+pol['policies']:assert set(a['requires'])<=set(tech)
 assert all(h['cost']['labor']==units['SHIP']['labor'] and h['cost']['EQ_SHIP']==1 for h in hulls.values())
 def allowed(t,children):
  rule=layers[t];c=Counter(children)
  return rule['min']<=len(children)<=rule['max'] and set(c)<=set(rule['accept']) and (t!='GRP' or (2<=c['ARM']<=f['groupCap']['ARM'] and c['FLT']<=f['groupCap']['FLT']))
 assert allowed('GRP',['ARM']*3+['FLT']*2) and not allowed('GRP',['ARM']*4) and not allowed('GRP',['ARM']*2+['FLT']*3)
 assert layers['ARM']['leaderSlots']==3 and layers['REG']['leaderSlots']==1
 a={(j['map'],j['nation']):j for j in read(6,'starting_forces.json')};b=read(6,'starting_hierarchy.json')
 assert len(a)==len(b)==len({(j['map'],j['nation']) for j in b})==22
 for tree in b:
  origin=a[tree['map'],tree['nation']];nodes=keyed(tree['nodes']);leaves=[n for n in nodes.values() if not n['children']]
  assert Counter((n['at'],n['unit']) for n in leaves)==Counter((g['at'],u) for g in origin['groups'] for u in g['units'])
  assert sum(n['strength'] for n in leaves)==origin['active']
  assert all(n['weapon']==units[n['unit']]['equipment'] for n in leaves)
  links=[i for n in nodes.values() for i in n['children']]
  assert len(links)==len(set(links)) and set(links)<=set(nodes)
  for n in nodes.values():assert allowed(n['level'],[nodes[v]['level'] for v in n['children']])
 for y in ['1029','1096']:
  delta=list(csv.DictReader((P[2]/y/'added7.csv').read_text('utf-8-sig').splitlines()));cities=keyed(read(4,'cities_'+y+'.json'));stats=read(2,y+'/frontiers.json')
  assert len(delta)==(120 if y=='1029' else 170) and sum(j['nearBorder']=='True' for j in delta)==stats['edgeCities']
  assert all(cities[q['source']]['region']==cities[q['id']]['region']==q['region'] and int(q['population'])==cities[q['id']]['population'] for q in delta)
  assert len(stats['contacts'])==stats['after']==(5 if y=='1029' else 40)
  grid=read(2,y+'/grid.json')
  for j in stats['contacts']:
   x,r,z,t=j['sample']
   assert [grid['codes'][ord(grid['claims'][v][u])-65] for u,v in [(x,r),(z,t)]]==j['pair']
  for s in read(4,'starts.json'):
   if str(s['map'])!=y:continue
   group=[n for n in cities.values() if n['region']==s['id']]
   for k,c in s['workforce'].items():assert sum(n['workforce'][k] for n in group)==c
   assert all(v>=0 for n in group for cat in ['storage','workforce','buildings'] for v in n[cat].values())
 def stack(r):
  x=max(0,r-1)
  return [round(v*100,1) for v in [max(cost['speedFloor'],1/(1+cost['speed']*x)),1+cost['supply']*x,max(cost['attackFloor'],1/(1+cost['attack']*x))]]
 assert [stack(v) for v in [1,1.5,2,3]]==[[100,100,100],[85.1,122.5,87.7],[74.1,145,78.1],[58.8,190,64.1]]
 assert [8000*25*(150+t)*(10000+bp)//(1000*200*10000) for t,bp in [(50,0),(50,1200),(20,1200)]]==[200,224,190]
 sent=min(700-420,200);injured=20
 assert (700-sent,500+sent-injured,injured)==(500,680,20)
 print('V7 OK. 22 orders of battle, population, borders, economy, manpower and stacking.')
if __name__=='__main__':verify()
