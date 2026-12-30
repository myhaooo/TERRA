"""Static auditor for causal evidence exported by the real game.
No world simulation; supplied evidence still requires source and regression verification.
"""
from pathlib import Path
from collections import Counter
import json,argparse,sys,hashlib
ROOT=Path(__file__).parent
CHAINS={c['id']:c for c in json.loads((ROOT/'chains.json').read_text())['chains']}
STAGES=['trigger','first_stage','second_stage','third_stage','fourth_stage','closure']
MUTATION_STAGES={'second_stage','third_stage','fourth_stage'}
def review(bundle):
 errors=[];warnings=[];checks=[]
 def err(x):errors.append(x)
 if bundle.get('schema')!='terra.causal.trace.v1':err('SCHEMA_MISMATCH')
 mode=bundle.get('source')
 if mode not in ('ACTUAL_ENGINE_EXPORT','SYNTHETIC_FIXTURE'):err('UNKNOWN_SOURCE')
 cid=bundle.get('chainId')
 if cid not in CHAINS:return {'status':'FAIL_STRUCTURE','errors':errors+['UNKNOWN_CHAIN']}
 c=CHAINS[cid];branches=bundle.get('branches',[])
 if not isinstance(branches,list) or len(branches)!=2:return {'status':'FAIL_STRUCTURE','errors':errors+['TWO_BRANCHES_REQUIRED']}
 if len({b.get('branchId') for b in branches})!=2:err('DUPLICATE_BRANCH_ID')
 if not bundle.get('build') or not bundle.get('scenario') or not bundle.get('seed') and bundle.get('seed')!=0:err('MISSING_BUILD_SCENARIO_SEED')
 if not bundle.get('baselineStateHash'):err('MISSING_BASELINE')
 if branches[0].get('choiceId')==branches[1].get('choiceId') or not all(b.get('choiceId') for b in branches):err('BRANCH_CHOICES_NOT_DISTINCT')
 observed_outcomes=[]
 for b in branches:
  bid=b.get('branchId','?');prefix=f'{bid}:'
  if b.get('baselineStateHash')!=bundle.get('baselineStateHash'):err(prefix+'BASELINE_MISMATCH')
  if b.get('seed')!=bundle.get('seed'):err(prefix+'SEED_MISMATCH')
  steps=b.get('steps',[])
  if not isinstance(steps,list):err(prefix+'STEPS_NOT_LIST');continue
  ids=set();mutations=set();stage_index=-1;prior_tick=-1;covered=set();changes=[];blocked=False
  for t in steps:
   sid=t.get('stage')
   if sid not in STAGES:err(prefix+'UNKNOWN_STAGE '+str(sid));continue
   index=STAGES.index(sid);fact=t.get('factId');tid=t.get('tick');domain=t.get('domain');status=t.get('status')
   if not fact or fact in ids:err(prefix+'FACT_NOT_UNIQUE '+str(fact))
   if not isinstance(tid,int) or tid<prior_tick:err(prefix+'TIME_ORDER')
   elif isinstance(tid,int):prior_tick=tid
   if index<stage_index:err(prefix+'STAGE_ORDER')
   if index>stage_index+1:err(prefix+'STAGE_GAP '+sid)
   stage_index=max(stage_index,index)
   parents=t.get('causes',[])
   if not isinstance(parents,list):err(prefix+'CAUSES_NOT_LIST');parents=[]
   if index!=0 and (not parents or not set(parents)<=ids):err(prefix+'BROKEN_CAUSAL_LINK '+sid)
   if index==0 and parents and not set(parents)<=ids:err(prefix+'UNTRACKED_TRIGGER_PARENT')
   if not t.get('evidenceRef') or not t.get('objectIds') or not t.get('oracleId'):err(prefix+'NO_EVIDENCE_OR_OBJECT_ORACLE '+sid)
   if domain not in c['domains']:err(prefix+'UNEXPECTED_DOMAIN '+str(domain))
   else:covered.add(domain)
   if status not in ('observed','applied','settled','blocked','failed'):err(prefix+'INVALID_STATUS '+str(status))
   state=t.get('stateChanges',[])
   if not isinstance(state,list):err(prefix+'CHANGES_NOT_LIST');state=[]
   if blocked and status in ('applied','settled') and not t.get('resolvedEarlierFailure'):err(prefix+'MUTATION_AFTER_BLOCK_WITHOUT_RECOVERY_EVIDENCE')
   if status in ('blocked','failed'):
    blocked=True
    if state and any(x.get('before')!=x.get('after') for x in state):err(prefix+'BLOCKED_MUTATION_NOT_ATOMIC')
    if not t.get('failureReason'):err(prefix+'NO_FAILURE_REASON')
   if status=='applied':
    receipt=t.get('receiptId')
    if not receipt or receipt in mutations:err(prefix+'MISSING_OR_DUPLICATE_MUTATION_RECEIPT '+sid)
    else:mutations.add(receipt)
    # A real state delta must include object, field, before and after.
    actual=[x for x in state if x.get('objectId') and x.get('path') and 'before' in x and 'after' in x and x['before']!=x['after']]
    if not actual:err(prefix+'NO_ACTUAL_STATE_CHANGE '+sid)
    else:changes.extend(actual)
   elif status=='settled':
    receipt=t.get('receiptId')
    if not receipt or receipt in mutations:err(prefix+'MISSING_OR_DUPLICATE_SETTLEMENT_RECEIPT '+sid)
    else:mutations.add(receipt)
    if not t.get('settlementRef'):err(prefix+'NO_REAL_SETTLEMENT_REF '+sid)
    actual=[x for x in state if x.get('objectId') and x.get('path') and 'before' in x and 'after' in x and x['before']!=x['after']]
    changes.extend(actual)
   elif status=='observed' and any(x.get('before')!=x.get('after') for x in state):
    err(prefix+'READ_ONLY_PROJECTION_MUTATED_STATE '+sid)
   # News/archives are projections; never grant resources or mutate world.
   if domain=='newspaper' and (status!='observed' or any(x.get('before')!=x.get('after') for x in state)):err(prefix+'NEWS_MUST_BE_READ_ONLY')
   if fact:ids.add(fact)
  if stage_index!=len(STAGES)-1:err(prefix+'NO_CLOSURE')
  if len(covered)<4:err(prefix+'INSUFFICIENT_SYSTEM_COVERAGE')
  if not b.get('outcomeStateHash'):err(prefix+'MISSING_OUTCOME_HASH')
  if not changes and not blocked:err(prefix+'NO_SUBSTANTIVE_MUTATION')
  # A scalar reward by itself cannot count as a multi-system chain.
  objs={x.get('objectId') for x in changes}
  paths={x.get('path') for x in changes}
  if not blocked and (len(objs)<2 or len(paths)<2):err(prefix+'ONLY_ONE_OBJECT_OR_FIELD_CHANGED')
  if len(covered)<len(c['domains']):warnings.append(prefix+'NOT_ALL_PLANNED_DOMAINS_OBSERVED: '+','.join(sorted(set(c['domains'])-covered)))
  observed_outcomes.append(b.get('outcomeStateHash'))
  checks.append({'branchId':bid,'stagesObserved':stage_index+1,'domainsObserved':sorted(covered),'mutations':len(mutations),'changedObjects':len(objs),'changedPaths':len(paths),'blockedOrFailed':blocked})
 if len(observed_outcomes)!=2 or not all(observed_outcomes) or observed_outcomes[0]==observed_outcomes[1]:err('COUNTERFACTUAL_OUTCOMES_NOT_DISTINCT')
 if not bundle.get('actualEngineOracleReportRef'):warnings.append('NEED_REAL_ENGINE_ORACLE_REPORT')
 status='FAIL_STRUCTURE' if errors else ('SYNTHETIC_PASS_NOT_GAME' if mode=='SYNTHETIC_FIXTURE' else 'TRACE_STRUCTURE_PASS_ENGINE_VERIFICATION_STILL_REQUIRED')
 return {'chainId':cid,'status':status,'errors':errors,'warnings':warnings,'branchChecks':checks,'limitations':'Verifies evidence shape, links, branch metadata and declared deltas; cannot prove submitted evidence or actual game behavior. Real source, replay, tests and artifact hash required.'}
def fixture():
 def branch(x):
  facts=[]
  specs=[('trigger','forecast','observed'),('first_stage','migration','observed'),('second_stage','migration','applied'),('third_stage','logistics','applied'),('fourth_stage','industry','settled'),('closure','newspaper','observed')]
  for n,(s,d,k) in enumerate(specs):
   t={'stage':s,'domain':d,'status':k,'tick':n+1,'factId':f'{x}-F{n}','causes':[f'{x}-F{n-1}'] if n else [],'evidenceRef':f'SYNTHETIC-{x}-{n}','oracleId':'fixture','objectIds':[f'object{n}'],'stateChanges':[]}
   if k=='applied':
    t['receiptId']=f'{x}-R{n}';t['stateChanges']=[{'objectId':f'object{n}','path':f'field{n}','before':0,'after':n+(x=='B')}]
   if k=='settled':t['receiptId']=f'{x}-R{n}';t['settlementRef']=f'{x}-S{n}'
   facts.append(t)
  return {'branchId':x,'choiceId':x,'baselineStateHash':'same-base','seed':0,'steps':facts,'outcomeStateHash':x+'-end'}
 return {'schema':'terra.causal.trace.v1','source':'SYNTHETIC_FIXTURE','chainId':'L01','scenario':'SYNTHETIC_NO_REAL_SAVE','build':'FIXTURE','baselineStateHash':'same-base','seed':0,'branches':[branch('A'),branch('B')]}
def selftest():
 import copy
 good=fixture(); r=review(good);assert r['status']=='SYNTHETIC_PASS_NOT_GAME',r
 for title,change,code in [
 ('broken link',lambda x:x['branches'][0]['steps'][3].update(causes=['fake']), 'BROKEN_CAUSAL_LINK'),
 ('only number',lambda x:x['branches'][0]['steps'][3].update(stateChanges=[{'objectId':'object2','path':'field2','before':0,'after':5}]),'ONLY_ONE_OBJECT_OR_FIELD_CHANGED'),
 ('double receipt',lambda x:x['branches'][0]['steps'][3].update(receiptId='A-R2'),'MISSING_OR_DUPLICATE_MUTATION_RECEIPT'),
 ('news grant',lambda x:x['branches'][0]['steps'][5].update(status='applied',receiptId='A-N',stateChanges=[{'objectId':'fund','path':'cash','before':0,'after':1}]),'NEWS_MUST_BE_READ_ONLY'),
 ('same outcome',lambda x:x['branches'][1].update(outcomeStateHash='A-end'),'COUNTERFACTUAL_OUTCOMES_NOT_DISTINCT'),
 ('read only mutation',lambda x:x['branches'][0]['steps'][0].update(stateChanges=[{'before':0,'after':1}]),'READ_ONLY_PROJECTION_MUTATED_STATE'),
 ('different seed',lambda x:x['branches'][0].update(seed=2),'SEED_MISMATCH'),
 ('missing closure',lambda x:x['branches'][0]['steps'].pop(),'NO_CLOSURE')]:
  z=copy.deepcopy(good);change(z);r=review(z);assert r['status']=='FAIL_STRUCTURE' and any(code in i for i in r['errors']),(title,r)
 print('PASS 9 synthetic tests (1 valid, 8 invalid). Actual game NOT_RUN.')
if __name__=='__main__':
 ap=argparse.ArgumentParser();ap.add_argument('trace',nargs='?');ap.add_argument('--self-test',action='store_true');ap.add_argument('--fixture',action='store_true');a=ap.parse_args()
 if a.self_test:selftest()
 elif a.fixture:print(json.dumps(fixture(),ensure_ascii=False,indent=2))
 elif a.trace:
  r=review(json.loads(Path(a.trace).read_text()));print(json.dumps(r,ensure_ascii=False,indent=2));sys.exit(1 if r['errors'] else 0)
 else:ap.error('Pass trace JSON, --self-test or --fixture')
