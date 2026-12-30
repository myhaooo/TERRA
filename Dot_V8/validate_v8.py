from pathlib import Path
import json,subprocess,sys,os
ROOT=Path(__file__).parent
def run(dir,file,*args):
 p=ROOT/dir
 subprocess.run([sys.executable,str(p/file),*args],cwd=p,check=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
def unittests(dir,file):
 p=ROOT/dir
 subprocess.run([sys.executable,'-B','-m','unittest','-q',file],cwd=p,check=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
p=ROOT/'02_事件可玩性审计'
a=json.loads((p/'audit_summary.json').read_text()); assert a['originalEvents']==172 and a['originalChoices']==344 and a['upcomingEvents']==142 and a['upcomingChoices']==284
unittests('02_事件可玩性审计','test_playability_audit.py')
unittests('03_最终质量检测工具','test_quality_tools.py')
p=ROOT/'04_系统联动深化';c=json.loads((p/'chains.json').read_text());assert len(c['chains'])==18
run('04_系统联动深化','audit_chain_trace.py','--self-test')
risk=json.loads((ROOT/'05_成果质量验收与风险'/'risk_register.json').read_text());assert len(risk['items'])==20
city=json.loads((ROOT/'06_新增200移动城市与概念航道'/'summary.json').read_text());assert city['newUniqueNames']==200 and city['originalNames']==199 and city['canonStrictNames']==1 and city['proposedTrunkEdges']=={'1029':68,'1096':70}
run('06_新增200移动城市与概念航道','build_validate.py','--check')
print('V8 PASS: portable synthetic tools tests 20+36+9=65; 18 content linkage chains, 200 named expansion proposals, static city topology. Actual game NOT_RUN.')
