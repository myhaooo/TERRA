import unittest
from fractions import Fraction
from migration_reference import quote,feasibility,SIZES
class Tests(unittest.TestCase):
 def test_old_linz(self):
  q=quote(46,"MEDIUM")
  self.assertEqual((q["prep"],q["travel"],q["dock"],q["total"],q["movementEnergy"]),(2,23,2,27,12))
 def test_size_monotonic(self):
  for d in range(1,201):
   qs=[quote(d,x) for x in SIZES]
   self.assertEqual([q['total'] for q in qs],sorted(q['total'] for q in qs))
   self.assertEqual([q['movementEnergy'] for q in qs],sorted(q['movementEnergy'] for q in qs))
 def test_small_short(self):self.assertEqual(quote(12,"SMALL")["total"],6)
 def test_large_fraction_rounds(self):self.assertEqual(quote(5,"LARGE")["travel"],4)
 def test_mega(self):self.assertEqual(quote(46,"MEGA")["total"],54)
 def test_exit_differs(self):
  q=quote(46,"MEDIUM",6)
  self.assertEqual((q['safeExit'],q['total']),(5,27))
 def test_safe_now(self):self.assertEqual(quote(46,"MEDIUM",0)["safeExit"],0)
 def test_terrain(self):self.assertGreater(quote(46,"MEDIUM",terrain_speed=Fraction(1,2))["total"],27)
 def test_health(self):self.assertGreater(quote(46,"MEDIUM",condition_speed=Fraction(3,4))["total"],27)
 def test_queue(self):self.assertEqual(quote(46,"MEDIUM",6,wait_turns=3)["safeExit"],8)
 def test_penalty(self):self.assertEqual(quote(46,"MEDIUM",energy_penalty=Fraction(3,2))["movementEnergy"],16)
 def test_illegal_invalid(self):
  for d,sz in [(0,"SMALL"),(-1,"LARGE"),(3,"FIXED"),(3,"PLATFORM"),(2.1,"MEDIUM")]:
   with self.assertRaises(ValueError):quote(d,sz)
 def test_bad_factors(self):
  for kw in [{"terrain_speed":0},{"condition_speed":2},{"energy_penalty":0},{"wait_turns":-1},{"exit_distance":47}]:
   with self.assertRaises(ValueError):quote(46,"MEDIUM",**kw)
 def test_scarcity(self):
  q=quote(46,"MEDIUM",6)
  r=feasibility(q,route_legal=True,station_legal=True,station_capacity=1,energy_available=15,life_support_reserve=4,remaining_warn_turns=4)
  self.assertEqual(r,{"dispatchable":False,"risk":"LATE_EXIT","blockers":["ENERGY_INSUFFICIENT"]})
 def test_permission(self):
  q=quote(46,"MEDIUM",6)
  r=feasibility(q,route_legal=False,station_legal=False,station_capacity=0,energy_available=16,life_support_reserve=4,remaining_warn_turns=5)
  self.assertEqual(r['blockers'],['ROUTE_BLOCKED','STATION_UNAUTHORIZED','NO_BERTH'])
 def test_exact_energy(self):
  q=quote(46,"MEDIUM",6)
  self.assertTrue(feasibility(q,route_legal=True,station_legal=True,station_capacity=1,energy_available=16,life_support_reserve=4,remaining_warn_turns=5)['dispatchable'])
if __name__=='__main__':unittest.main(verbosity=2)
