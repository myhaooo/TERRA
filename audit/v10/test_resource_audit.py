import unittest
from resource_audit import audit_scenario, build_report

class ResourceAuditTests(unittest.TestCase):
    def setUp(self):
        self.grid = dict(width=3,height=2,codes=['GAU','URS'],key={'.':['plain',1],'~':['water',None]},rows=['..~','...'],claims=['AAB','ABB'])
        self.resources=dict(scale=[0,9],layers={k:['987','654'] for k in ('food','timber','iron','ore')})
        self.places=[dict(id='G1',placeId='GAU01',name='城',row=0,col=0,region='GAU',rights={'legal':'GAU','admin':'GAU','occupier':None},isCity=True,mobile=True,potential=dict(food=4,timber=9,iron=9,ore=9)),
                     dict(id='U1',placeId='URS01',name='矿',row=1,col=2,region='URS',rights={'legal':'URS','admin':'URS','occupier':None},isCity=False,mobile=False)]
    def audit(self):
        return audit_scenario(1029,self.grid,self.resources,self.places)
    def test_mobile_not_deposit(self):
        a=self.audit()
        self.assertEqual(a['sites'][0]['rasterAtStart']['ore'],9)
        self.assertEqual(a['sites'][0]['landAnchorStatus'],'MOBILE_CURRENT_STOP_ONLY')
        self.assertEqual(a['sites'][0]['potentialDifferences'],{'food':{'raster':9,'place':4}})
        self.assertEqual(a['sites'][1]['landAnchorStatus'],'FIXED_SITE_CANDIDATE')
    def test_exclude_water(self):
        a=self.audit()['countryStats']
        self.assertEqual(a['URS']['eligibleLandTiles'],2)
        self.assertEqual(a['GAU']['eligibleLandTiles'],3)
        self.assertEqual(a['URS']['layers']['food']['max'],5)
    def test_era_guard(self):
        self.grid['codes'][0]='COL'
        self.places[0]['region']='COL'
        with self.assertRaises(ValueError):
            self.audit()
    def test_duplicate(self):
        self.places.append(self.places[0].copy())
        with self.assertRaises(ValueError):
            self.audit()
    def test_bad_coord(self):
        self.places[0]['row']=99
        with self.assertRaises(ValueError):
            self.audit()
    def test_bad_layer(self):
        self.resources['layers']['ore'][0]='98'
        with self.assertRaises(ValueError):
            self.audit()
    def test_ownership_mismatch(self):
        self.places[0]['region']='URS'
        with self.assertRaises(ValueError):
            self.audit()
    def test_does_not_materialize(self):
        self.assertFalse(self.audit()['sites'][0]['activate'])
        self.assertEqual(self.audit()['status'],'DESIGN_ONLY_UNBOUND')

if __name__=='__main__': unittest.main()
