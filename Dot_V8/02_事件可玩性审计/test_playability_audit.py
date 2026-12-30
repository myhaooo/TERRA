import copy,json,pathlib,unittest
import playability_audit as m
ROOT=pathlib.Path(__file__).parent
R={r['id']:r for r in m.load(m.AUDIT)}
def h(x):return (str(x)*64)[:64]
def sample(e='NURS07',mode='fixture'):
    r=R[e];t=r['trigger'];turn=t['window'][0]+1
    p={'scenario':r['scenario'],'nation':r['nation'],'phase':t['phase'],'year':r['scenario'],'month':1,'turn':turn,'modernStartTurn':turn,'actorExists':True,'onceChosen':False,'authorized':True,'ruleTrue':True,'engineEligible':True,
       'observedFields':{c['field']:c['value'] for c in (t.get('all') or [])+([t['check']] if t.get('check') else [])},
       'placeIds':[x['id'] for x in r['placeRefs']],'predicateReads':[{'sourcePath':'synthetic.domain','value':True,'evidenceRefs':['SYNTHETIC']}],'prehist':{},'evidenceRefs':['SYNTHETIC'],'stateHash':h('a')}
    d={'eventId':e,'mode':mode,'fixtureSetupDescription':'Synthetic abstract state for checker only. Not an engine export.',
       'fixtureSetupEvidenceRefs':['SYNTHETIC'],'engineBuild':'SYNTHETIC_NOT_GAME','singlePlayerFaction':r['nation'],'seed':42,'evidenceRefs':['SYNTHETIC'],'checkpoint':p,'branches':[],'negativeProbes':{},'constraintNegatives':{}}
    for k in ('wrong_map','wrong_phase','already_chosen','rule_false','before_window','after_window'):
        q=copy.deepcopy(p)
        if k=='wrong_map':q['scenario']=1029 if r['scenario']==1096 else 1096
        elif k=='wrong_phase':q['phase']='beforeOrders' if p['phase']=='afterOrders' else 'afterOrders'
        elif k=='already_chosen':q['onceChosen']=True
        elif k=='rule_false':q['ruleTrue']=False
        elif k=='before_window':q['turn']=q['modernStartTurn']=t['window'][0]-1
        elif k=='after_window':q['turn']=q['modernStartTurn']=t['window'][1]+1
        q.update(engineEligible=False,afterProbeHash=q['stateHash'],noMutationEvidenceRefs=['SYNTHETIC'])
        d['negativeProbes'][k]=q
    for c in (t.get('all') or [])+([t['check']] if t.get('check') else []):
        d['constraintNegatives'][c['field']]={'actualValue':c['value']-1,'engineEligible':False,'evidenceRefs':['SYNTHETIC']}
    for j,c in enumerate(r['choices']):
        receipt='SYNTHETIC'+str(j);b={'choiceId':c['id'],'samePreStateHash':p['stateHash'],'seed':42,'selectionReceipt':receipt,'evidenceRefs':['SYNTHETIC'],'effects':[],
        'actualEndStateHash':h(str(j+3)),'retry':{'selectionReceipt':receipt,'extraEffects':0,'evidenceRefs':['SYNTHETIC']},
        'failureProbe':{'beforeHash':h('1'),'afterHash':h('1'),'rejected':True,'mutationCount':0,'evidenceRefs':['SYNTHETIC']},
        'delayedReplay':{'uninterruptedHash':h('2'),'reloadedHash':h('2'),'duplicateSettlementCount':0,'evidenceRefs':['SYNTHETIC']}}
        for i,x in enumerate(c['expectedEffects']):
            v={'index':i,'op':x['op'],'key':x['key'],'status':'applied','appliedTurn':turn+x['after'],'sourcePath':'actual.example.'+x['key'],'receiptId':receipt+'-'+str(i),'evidenceRefs':['SYNTHETIC']}
            if x['op']=='delta':v.update(before=20,after=20+x['value'])
            elif x['op']=='flag':v.update(after=x['value'])
            elif x['op']=='command':v.update(args=x['args'],actualStateChanges=[{'sourcePath':'example.domain.'+x['key'],'before':0,'after':1}])
            b['effects'].append(v)
        d['branches'].append(b)
    if mode=='normal':
        d['start']={'kind':'new_game_ui','scenario':r['scenario'],'playerFaction':r['nation'],'stateHash':h('b'),'evidenceRefs':['SYNTHETIC']}
        d['steps']=[{'kind':'advance','beforeHash':h('b'),'afterHash':p['stateHash'],'turn':p['turn'],'evidenceRefs':['SYNTHETIC']}]
    return d
class Tests(unittest.TestCase):
    def v(self,d):return m.verify(R[d['eventId']],d)
    def test_fixture_never_natural(self):
        q=self.v(sample());self.assertEqual(q['status'],'FIXTURE_TRACE_CONSISTENT_REVIEW');self.assertFalse(q['actualGamePass']);self.assertFalse(q['normalStartPass'])
    def test_normal_claim_never_real_pass(self):
        q=self.v(sample(mode='normal'));self.assertEqual(q['status'],'NORMAL_TRACE_CONSISTENT_REVIEW');self.assertFalse(q['actualGamePass'])
    def test_wrong_guard(self):
        d=sample();d['checkpoint']['observedFields']['totalCIV']=0
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_pending_not_settled(self):
        d=sample();d['branches'][0]['effects'][-1]['status']='pending'
        self.assertEqual(self.v(d)['status'],'TRACE_INCOMPLETE')
    def test_missing_scope_reads(self):
        d=sample();d['checkpoint']['predicateReads']=[]
        self.assertEqual(self.v(d)['status'],'TRACE_INCOMPLETE')
    def test_missing_actual_effect(self):
        d=sample();d['branches'][0]['effects'].pop()
        self.assertEqual(self.v(d)['status'],'TRACE_INCOMPLETE')
    def test_wrong_delta(self):
        d=sample();d['branches'][0]['effects'][0]['after']+=1
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_duplicate(self):
        d=sample();d['branches'][0]['retry']['extraEffects']=1
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_phase_negative(self):
        d=sample();d['negativeProbes']['wrong_phase']['phase']=d['checkpoint']['phase']
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_bad_time_negative(self):
        d=sample();d['negativeProbes']['before_window']['modernStartTurn']=99
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_failure_mutation(self):
        d=sample();d['branches'][0]['failureProbe']['afterHash']=h('6')
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_early_delayed_effect(self):
        d=sample();d['branches'][0]['effects'][-1]['appliedTurn']-=1
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_duplicate_settlement(self):
        d=sample();d['branches'][0]['delayedReplay']['duplicateSettlementCount']=1
        self.assertEqual(self.v(d)['status'],'TRACE_INCOMPLETE')
    def test_injected_path(self):
        d=sample(mode='normal');d['steps'][0]['kind']='directSetState'
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_discontinuous_path(self):
        d=sample(mode='normal');d['steps'][0]['beforeHash']=h('3')
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_cross_faction(self):
        d=sample(mode='normal');d['singlePlayerFaction']='VIC'
        self.assertEqual(self.v(d)['status'],'TRACE_INCOMPLETE')
    def test_historical_normal_never(self):
        d=sample(mode='normal');d['eventId']='B01'
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
    def test_historical_archive_only(self):
        d={'eventId':'B01','mode':'historical','engineEligibleAtNormal1096Start':False,'historyReadOnly':True,'evidenceRefs':['SYNTHETIC']}
        self.assertEqual(self.v(d)['status'],'HISTORICAL_TRACE_CONSISTENT_REVIEW')
        d['engineEligibleAtNormal1096Start']=True
        self.assertEqual(self.v(d)['status'],'TRACE_INCOMPLETE')
    def test_command_domain_change_required(self):
        d=sample('A31');self.assertEqual(self.v(d)['status'],'FIXTURE_TRACE_CONSISTENT_REVIEW')
        d['branches'][0]['effects'][1]['actualStateChanges']=[]
        self.assertEqual(self.v(d)['status'],'TRACE_INCOMPLETE')
    def test_command_wrong_args(self):
        d=sample('A31');d['branches'][0]['effects'][1]['args']=['anything']
        self.assertEqual(self.v(d)['status'],'TRACE_CONTRADICTION')
if __name__=='__main__':unittest.main(verbosity=2)
