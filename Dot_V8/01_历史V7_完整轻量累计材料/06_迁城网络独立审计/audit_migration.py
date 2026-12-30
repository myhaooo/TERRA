"""Portable audit of an exported fictional-city route graph, not the game engine.
Only evaluates actual data supplied by Codex. A synthetic self-test is optional.
"""
from collections import defaultdict,deque
from pathlib import Path
import argparse,json,sys
SIZE={"small":1,"medium":2,"large":3,"mega":4}
def audit(d):
 stations={s["id"]:s for s in d["stations"]}; assert len(stations)==len(d["stations"])
 routes=d["routes"]; cities=d["cities"]; assert len({c["id"] for c in cities})==len(cities)
 assert len({e["id"] for e in routes})==len(routes)
 # Unique physical segment keys; reverse duplicate geometry cannot increase count.
 physical={}; ambiguous=[]; duplicates=[]
 graph=defaultdict(list)
 for e in routes:
  a,b=e["a"],e["b"]; assert a in stations and b in stations and a!=b
  assert e["kind"] in ("trunk","branch")
  assert e["max_size"] in SIZE
  geom=e.get("geometryKey")
  if not geom: ambiguous.append(e["id"])
  identity=geom or e.get("physicalId")
  if not identity: identity="UNVERIFIED:"+e["id"]
  if identity in physical: duplicates.append([physical[identity]["id"],e["id"]])
  elif e.get("active",False) and e.get("terrainValidated",False):
   physical[identity]=e
  if not e.get("active",False) or not e.get("terrainValidated",False) or e.get("capacity",0)<=0: continue
  graph[a].append((b,e,identity))
  if e.get("bidirectional",True):graph[b].append((a,e,identity))
 trunks=[e for e in physical.values() if e["kind"]=="trunk" and e.get("geometryKey")]
 branches=[e for e in physical.values() if e["kind"]=="branch" and e.get("geometryKey")]
 def allowed(record,country,size):
  return SIZE[record["max_size"]]>=SIZE[size] and country in record.get("allowedCountries",[])
 cache={}
 def reach(start,country,size,closed=None):
  key=(start,country,size,closed)
  if key in cache:return cache[key]
  visited={start}; q=deque([start])
  while q:
   i=q.popleft()
   for j,e,identity in graph[i]:
    if identity==closed or j in visited or not allowed(e,country,size):continue
    if not stations[j].get("active",False) or not allowed(stations[j],country,size):continue
    visited.add(j);q.append(j)
  dest=sorted(j for j in visited-{start} if stations[j].get("dock",False) and stations[j].get("energyCompatible",False))
  cache[key]=dest;return dest
 results=[];fail=[];exceptions=[]
 for c in cities:
  if c.get("mobileClass") not in ("FULL_CITY","SMALL_CITY","INDEPENDENT_PLATFORM"):continue
  start=c.get("stationId");country=c["country"];size=c["size"];assert size in SIZE
  if start not in stations or not stations[start].get("active",False) or not allowed(stations[start],country,size):
   dest=[];outage=[]
  else:
   dest=reach(start,country,size)
   # Screen first segment outage for an alternative path; inspect full network
   # isolated segments separately in game, not proof against every calamity.
   starts={ident for _,e,ident in graph[start] if allowed(e,country,size)}
   outage=[i for i in starts if not reach(start,country,size,closed=i)]
  status="PASS" if len(dest)>=2 and not outage else "GAP"
  if status=="GAP":
   if c.get("exceptionReason") and c.get("emergencyEvacuationVerified",False):
    status="DOCUMENTED_EXCEPTION";exceptions.append(c["id"])
   else:fail.append(c["id"])
  results.append({"cityId":c["id"],"country":country,"size":size,"reachableAlternativeDocks":len(dest),"reachableDockIds":dest,"firstSegmentOutageNoDock":outage,"status":status})
 return {"scenario":d["scenario"],"verifiedUniqueActiveTrunks":len(trunks),"verifiedUniqueActiveBranches":len(branches),"unverifiedGeometryRows":ambiguous,"duplicateGeometryRows":duplicates,"independentMobileCities":len(results),"gaps":fail,"documentedExceptionIds":exceptions,"cityCoverage":results,"status":"AUDIT_DATA_ONLY; actual movement, scheduling, weather and save/load require real engine tests"}
def demo():
 def s(i):return {"id":i,"active":True,"dock":True,"energyCompatible":True,"max_size":"large","allowedCountries":["A"]}
 def e(i,a,b):return {"id":i,"a":a,"b":b,"kind":"trunk","active":True,"terrainValidated":True,"capacity":1,"max_size":"large","allowedCountries":["A"],"geometryKey":i}
 d={"scenario":"SYNTHETIC_FIXTURE_NOT_GAME","stations":[s(i) for i in "abc"],"routes":[e("x","a","b"),e("y","a","c"),e("z","b","c")],"cities":[{"id":"q","stationId":"a","country":"A","size":"large","mobileClass":"FULL_CITY"}]}
 r=audit(d);assert r["verifiedUniqueActiveTrunks"]==3 and not r["gaps"] and r["cityCoverage"][0]["reachableAlternativeDocks"]==2
 d["routes"][0]["active"]=False;d["routes"][1]["max_size"]="small"
 assert audit(d)["gaps"]==["q"]
 print("PASS synthetic coverage and closure/size fixture. Real game NOT_RUN.")
if __name__=="__main__":
 p=argparse.ArgumentParser();p.add_argument("json",nargs="?");p.add_argument("--self-test",action="store_true");args=p.parse_args()
 if args.self_test:demo()
 elif args.json:print(json.dumps(audit(json.loads(Path(args.json).read_text())),ensure_ascii=False,indent=2))
 else:p.error("Supply exported graph JSON or --self-test")
