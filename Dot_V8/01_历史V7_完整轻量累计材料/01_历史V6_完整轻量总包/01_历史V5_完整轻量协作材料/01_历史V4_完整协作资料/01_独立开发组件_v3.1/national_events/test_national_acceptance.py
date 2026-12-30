"""Independent verifier and source-mutation tests; no gameplay engine."""
import unittest, copy, os, json
from pathlib import Path
import national_acceptance as n

M=json.loads(Path(__file__).with_name("manifest.json").read_text())
H="1"*64; OTHER="2"*64
def synthetic(case):
    e=copy.deepcopy(case["expected"])
    e.update(case_id=case["case_id"],status="observed",evidence="unit-test fixture")
    if case["kind"] in ("eligibility","priority") or "state_unchanged" in e or "state_equal" in e:
        e.update(before_hash=H,after_hash=H)
    if case["kind"] in ("retry","reload","choice"):
        e.update(receipt_id="synthetic_receipt",replay_receipt_id="synthetic_receipt")
    if case["kind"]=="reject":e["reason"]="simulated refusal"
    return e
class AcceptanceTests(unittest.TestCase):
    def setUp(self):
        self.cases=n.filtered(M,tier="full")
        self.by={c["case_id"]:c for c in self.cases}
    def test_scope(self):
        self.assertEqual(len(M["cards"]),19)
        self.assertEqual(M["counts"]["events"],76)
        self.assertEqual(M["counts"]["choices"],152)
        self.assertEqual(len(self.by),len(self.cases))
    def test_all_cases_synthetic_positive_contract(self):
        for c in self.cases:
            self.assertFalse(n.verify_case(c,synthetic(c)), c["case_id"])
    def test_card_filter(self):
        for card in M["cards"]:
            self.assertEqual(set(n.filtered(M,card["card"],"smoke")[i]["case_id"] for i in range(len(n.filtered(M,card["card"],"smoke")))),{c["case_id"] for c in card["cases"] if c["tier"]=="smoke"})
    def test_no_success_without_observation(self):
        c=self.cases[0];self.assertTrue(n.verify_case(c,{}))
    def test_invalid_eligibility(self):
        c=self.by["NURS01/inside"];r=synthetic(c);r["eligible"]=False
        self.assertTrue(n.verify_case(c,r))
    def test_eligibility_state_change(self):
        c=self.by["NURS01/inside"];r=synthetic(c);r["after_hash"]=OTHER;self.assertTrue(n.verify_case(c,r))
    def test_missing_check_false(self):
        self.assertIn("NURS01/all_false_0",self.by)
    def test_wrong_flag(self):
        c=self.by["NURS01/A/choose"];r=synthetic(c);r["flag"]="B";self.assertTrue(n.verify_case(c,r))
    def test_missing_delayed(self):
        c=self.by["NURS01/A/choose"];r=synthetic(c);r["scheduled"]=[];self.assertTrue(n.verify_case(c,r))
    def test_early_delayed(self):
        c=self.by["NURS01/A/delay"];r=synthetic(c);r["applied_before_due"]=1;self.assertTrue(n.verify_case(c,r))
    def test_retry_duplicate_charge(self):
        c=self.by["NURS01/A/retry"];r=synthetic(c);r["additional_applied"]=1;self.assertTrue(n.verify_case(c,r))
    def test_reject_partial_state(self):
        c=self.by["NURS01/A/reject"];r=synthetic(c);r["after_hash"]=OTHER;self.assertTrue(n.verify_case(c,r))
    def test_bad_focus_exclusive(self):
        c=self.by["T099/URS_F2/exclusive/URS_F3"];r=synthetic(c);r["eligible"]=True;self.assertTrue(n.verify_case(c,r))
    def test_repeated_focus_cost(self):
        c=self.by["T099/URS_F2/complete"];r=synthetic(c);r["charge_count"]=2;self.assertTrue(n.verify_case(c,r))
    def test_specialty_inactive(self):
        c=self.by["T099/ability/inactive"];r=synthetic(c);r["observed_bonus"]=2;self.assertTrue(n.verify_case(c,r))
    def test_tech_prerequisite(self):
        c=self.by["T099/URS_T1/missing_prereq"];r=synthetic(c);r["eligible"]=True;self.assertTrue(n.verify_case(c,r))
    def test_priority_boost(self):
        c=self.by["NURS02/priority_boosted"];r=synthetic(c);r["priority"]=25;self.assertTrue(n.verify_case(c,r))
    def test_wrong_opening_seat(self):
        c=self.by["T099/start/1096"];r=synthetic(c);r["seat"]="U1";self.assertTrue(n.verify_case(c,r))
    def test_missing_trace_not_pass(self):
        t={"trace_kind":"game_runtime","manifest_sha256":n.digest(M),"game_version":"fixture","adapter_version":"fixture","results":[]}
        self.assertEqual(n.check_trace(M,t,"T099","smoke")["status"],"INCOMPLETE_OR_FAILED")
    def test_synthetic_trace_rejected(self):
        with self.assertRaises(n.DataError):n.check_trace(M,{"trace_kind":"synthetic"},None,"smoke")
    def test_duplicate_trace_rejected(self):
        x=synthetic(self.cases[0]);t={"trace_kind":"game_runtime","manifest_sha256":n.digest(M),"game_version":"fixture","adapter_version":"fixture","results":[x,x]}
        with self.assertRaises(n.DataError):n.check_trace(M,t,None,"smoke")
    def test_missing_reason_stays_not_run(self):
        c=self.cases[0];self.assertTrue(n.verify_case(c,{"status":"not_run"}))
    def test_bool_not_int(self):
        c=self.by["NURS01/inside"];r=synthetic(c);r["eligible"]=1;self.assertTrue(n.verify_case(c,r))
    def test_warning_stale_projection(self):
        self.assertEqual(len(M["warnings"]),22)
        self.assertEqual({k for w in M["warnings"] for k in w["differences"]},{"cityCount"})
@unittest.skipUnless(os.environ.get("V7_SOURCE"),"set V7_SOURCE")
class SourceMutationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src=n.Source(os.environ["V7_SOURCE"])
        try:cls.data=n.load_data(src);cls.hashes=src.hashes
        finally:src.close()
    def test_reproducible(self):
        self.assertEqual(n.digest(n.compile_manifest(self.data,self.hashes)),n.digest(M))
    def mutation(self,patch):
        d=copy.deepcopy(self.data);patch(d)
        with self.assertRaises(n.DataError):n.compile_manifest(d)
    def test_card_wrong_id(self):
        self.mutation(lambda d:d["cards"].__setitem__("T099",d["cards"]["T099"].replace("NURS01","NXYZ01")))
    def test_missing_event(self):
        self.mutation(lambda d:d["events"].remove(next(x for x in d["events"] if x["id"]=="NURS01")))
    def test_country_slice_drift(self):
        self.mutation(lambda d:d["nation_slices"]["URS"]["nationalFocus"][0].update(pp=999))
    def test_wrong_vector(self):
        self.mutation(lambda d:next(x for x in d["vectors"] if x["id"]=="NURS01.A")["expected"][0].update(value=500))
    def test_event_slice_drift(self):
        self.mutation(lambda d:next(x for x in d["event_slices"]["URS"] if x["id"]=="NURS01").update(title="bad"))
    def test_missing_tech(self):
        self.mutation(lambda d:d["tech"].remove(next(x for x in d["tech"] if x["id"]=="T01")))
    def test_wrong_seat(self):
        self.mutation(lambda d:next(x for x in d["starts"] if x["id"]=="URS" and x["map"]==1096).update(seat="invalid"))
if __name__=="__main__":unittest.main(verbosity=2)
