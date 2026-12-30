from pathlib import Path
import json,sys,subprocess
p=Path(__file__).parent
r=p/'02_原著人物美术'
subprocess.run([sys.executable,str(r/'validate_portraits.py')],check=True)
v=p/'03_全游戏CG与视觉槽'
c=json.loads((v/'CG_REFERENCE_INDEX.json').read_text()); rows=c['records']
assert len(rows)==len({x['cgId'].lower() for x in rows})==1271
assert sum(bool(x['directImageReference']) for x in rows)==519
assert all(not x['activate'] and x['usage']=='REFERENCE_ONLY_UNVERIFIED' for x in rows)
assert len(json.loads((v/'CG_应用候选精选.json').read_text())['records'])==142
assert len(json.loads((v/'visual_slots.json').read_text())['records'])==42
e=p/'04_事件覆盖补足'
d=json.loads((e/'validation_report.json').read_text());assert d['newEvents']==143 and d['newChoices']==286 and d['idTitleCollisionCount']==0 and d['totalIfAllIntegrated']==677
subprocess.run([sys.executable,str(e/'build_validate.py'),'--country','HIG'],check=True)
subprocess.run([sys.executable,str(p/'06_迁城网络独立审计'/'audit_migration.py'),'--self-test'],check=True)
m=p/'05_移动城市与航道扩容'
s=json.loads((m/'summary.json').read_text());slots=json.loads((m/'reserved_slots.json').read_text());assert len(slots)==len({x['slotId'] for x in slots})==200
assert all(sum(x['scenario']==y for x in slots)==100 for y in (1029,1096))
assert all(x['active'] is False and x['cityId'] is None for x in slots)
assert s['actualNewNodes']==0 and s['strictNamedMobileCityEvidence']=={'1029':0,'1096':1} and s['trunkRouteTarget']=={'1029':68,'1096':70}
print("PASS PORTABLE STATIC. Actual project integration, image permission, natural play, real iPad and route network NOT_RUN.")
