import json,zipfile,sys
if len(sys.argv)!=3:raise SystemExit('usage: python extract_spec.py V7.zip fixtures.json')
with zipfile.ZipFile(sys.argv[1]) as z:
 def load(name):
  return json.loads(z.read(next(n for n in z.namelist() if n.endswith('/06_军事与科研数据库/'+name+'.json'))))
 def pick(row,keys):return {k:row[k] for k in keys if k in row}
 data={k:load(k) for k in ['starting_hierarchy','starting_forces']}
 data['rules']=pick(load('formations'),['levels','groupCap','roles'])
 data['units']=[pick(r,['id','labor','equipment']) for r in load('units')]
 data['officers']=[pick(r,['id','nation','period','availableUntil','unlock']) for r in load('officers')]
with open(sys.argv[2],'w',encoding='utf8') as f:json.dump(data,f,ensure_ascii=False)
