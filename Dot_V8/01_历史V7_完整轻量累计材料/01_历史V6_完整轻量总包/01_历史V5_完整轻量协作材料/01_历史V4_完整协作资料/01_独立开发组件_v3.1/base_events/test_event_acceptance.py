"""Independent unit tests. Synthetic traces ONLY; never real gameplay evidence."""
import copy, json, os, sys, unittest
from pathlib import Path
from event_acceptance import (Source, DataError, compile_manifest, load_data, digest, filtered, verify_case, check_trace, strict_json)
HERE=Path(__file__).resolve().parent
MANIFEST=json.loads((HERE/"manifest.json").read_text(encoding="utf8"))
BY_ID={c["case_id"]:c for c in filtered(MANIFEST,tier="full")}
BEFORE="a"*64; AFTER="b"*64
def synthetic(case):
    """Fixture to exercise verifier, not proof of actual project execution."""
    x={"case_id":case["case_id"],"status":"observed","evidence":"SYNTHETIC UNIT TEST ONLY"}
    e=case["expected"];k=case["kind"]
    if k=="eligibility":x.update(eligible=e["eligible"],before_hash=BEFORE,after_hash=BEFORE)
    elif k=="choice":x.update({key:copy.deepcopy(e[key]) for key in ("accepted","immediate","scheduled","observe","flag")},receipt_id="synthetic")
    elif k in ("retry","reload"):x.update(receipt_id="synthetic",replay_receipt_id="synthetic",before_hash=BEFORE,after_hash=BEFORE,additional_applied=0,additional_scheduled=0)
    elif k=="reject":x.update(accepted=False,reason="STALE",before_hash=BEFORE,after_hash=BEFORE,additional_applied=0,additional_scheduled=0)
    elif k=="delay":x.update(copy.deepcopy(e))
    elif k=="conservation":x.update({key:copy.deepcopy(e[key]) for key in ("initial_stock","reserved","available","allocations","additional_debit_on_retry")},tracked_totals=[12,12,12])
    elif k=="crisis":x.update(copy.deepcopy(e))
    return x

class ScopeTests(unittest.TestCase):
    def test_cards(self):
        self.assertEqual(len(MANIFEST["cards"]),16)
        self.assertEqual([len(c["events"]) for c in MANIFEST["cards"]],[6]*16)
        self.assertEqual(len({e["id"] for c in MANIFEST["cards"] for e in c["events"]}),96)
        self.assertEqual(sum(len(e["choices"]) for c in MANIFEST["cards"] for e in c["events"]),192)
    def test_unique_cases(self):
        all=filtered(MANIFEST,tier="full")
        self.assertEqual(len(all),len({c["case_id"] for c in all}))
        self.assertEqual(len(all),1522)
    def test_all_contracts_exercised_synthetically(self):
        for c in BY_ID.values():
            self.assertEqual(verify_case(c,synthetic(c)),[],c["case_id"])
    def test_open_ended_no_fake_after(self):
        self.assertNotIn("B12/after",BY_ID)
        self.assertIn("B09/after",BY_ID)
    def test_B09_four_constraints(self):
        self.assertEqual(sum(id.startswith("B09/all_false_") for id in BY_ID),4)
    def test_A01_branches_different(self):
        self.assertEqual(BY_ID["A01/A/conservation"]["expected"]["allocations"],[8,2,2])
        self.assertEqual(BY_ID["A01/B/conservation"]["expected"]["allocations"],[4,4,4])

class NegativeTests(unittest.TestCase):
    def wrong(self,id,change):
        c=BY_ID[id];r=synthetic(c);r.update(change);self.assertTrue(verify_case(c,r),id)
    def test_bad_eligibility(self):self.wrong("A01/inside",{"eligible":False})
    def test_numeric_boolean_not_equal(self):self.wrong("A01/inside",{"eligible":1})
    def test_eligibility_mutated_state(self):self.wrong("A01/inside",{"after_hash":AFTER})
    def test_wrong_map_allowed(self):self.wrong("A01/wrong_map",{"eligible":True})
    def test_wrong_choice_effect(self):self.wrong("A01/A/choose",{"immediate":BY_ID["A01/B/choose"]["expected"]["immediate"]})
    def test_missing_followup(self):self.wrong("A01/A/choose",{"observe":[]})
    def test_no_evidence(self):self.wrong("A01/A/choose",{"evidence":""})
    def test_duplicate_debit(self):self.wrong("A01/A/retry",{"after_hash":AFTER,"additional_applied":1})
    def test_replay_new_receipt(self):self.wrong("A01/A/retry",{"replay_receipt_id":"new"})
    def test_reject_partial_state(self):self.wrong("A01/A/reject",{"after_hash":AFTER})
    def test_reject_missing_reason(self):self.wrong("A01/A/reject",{"reason":None})
    def test_reload_lost_state(self):self.wrong("A01/A/reload",{"after_hash":AFTER})
    def test_delay_not_due(self):self.wrong("A04/B/delay",{"applied_before_due":1})
    def test_arrival_duplicate(self):self.wrong("A17/A/delay",{"applied_again":1})
    def test_missing_after_reload(self):self.wrong("A17/A/delay",{"applied_on_due":0})
    def test_conservation_lost_cargo(self):self.wrong("A01/A/conservation",{"tracked_totals":[12,11,12]})
    def test_wrong_crisis_clock(self):self.wrong("B09/crisis_clock",{"ticks":5})
    def test_double_month_end(self):self.wrong("B09/crisis_clock",{"month_end_count":2})
    def test_bad_json(self):
        with self.assertRaises(DataError):strict_json('{"id":"A01","id":"A02"}')
    def test_synthetic_trace_refused(self):
        # Public runner does not recognize a synthetic trace as gameplay.
        with self.assertRaises(DataError):check_trace(MANIFEST,{"trace_kind":"synthetic"}, "T083","smoke")
    def test_missing_trace_not_pass(self):
        t={"trace_kind":"game_runtime","manifest_sha256":digest(MANIFEST),"game_version":"test","adapter_version":"test","results":[]}
        r=check_trace(MANIFEST,t,"T083","smoke");self.assertEqual(r["pass"],0);self.assertGreater(r["not_run"],0);self.assertNotEqual(r["status"],"PASS_REPORTED_RUNTIME_TRACE")
    def test_duplicate_trace_rows(self):
        row=synthetic(BY_ID["A01/inside"])
        t={"trace_kind":"game_runtime","manifest_sha256":digest(MANIFEST),"game_version":"test","adapter_version":"test","results":[row,row]}
        with self.assertRaises(DataError):check_trace(MANIFEST,t,"T083","smoke")
    def test_stale_manifest(self):
        with self.assertRaises(DataError):check_trace(MANIFEST,{"trace_kind":"game_runtime","manifest_sha256":"wrong"},"T083","smoke")
    def test_missing_game_version(self):
        with self.assertRaises(DataError):check_trace(MANIFEST,{"trace_kind":"game_runtime","manifest_sha256":digest(MANIFEST),"adapter_version":"test"},"T083","smoke")

@unittest.skipUnless(os.getenv("V7_SOURCE"),"Set V7_SOURCE to verify source and corruption tests")
class SourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src=Source(os.environ["V7_SOURCE"])
        try:cls.data=load_data(src);cls.hashes=src.hashes
        finally:src.close()
    def test_source_reproducible(self):
        m=compile_manifest(self.data,self.hashes)
        self.assertEqual(digest(m),digest(MANIFEST))
    def check_bad(self,edit):
        d=copy.deepcopy(self.data);edit(d)
        with self.assertRaises(DataError):compile_manifest(d)
    def test_missing_event(self):self.check_bad(lambda d: d["events"].pop(next(i for i,e in enumerate(d["events"]) if e["id"]=="A01")))
    def test_duplicate_event(self):self.check_bad(lambda d:d["events"].append(d["events"][0]))
    def test_wrong_effect_vector(self):
        self.check_bad(lambda d:next(x for x in d["vectors"] if x["id"]=="A01.A")["expected"][0]["args"].__setitem__(1,7))
    def test_missing_command_index(self):self.check_bad(lambda d:d["commands"].pop("dispatch"))
    def test_wrong_choice_flag(self):
        def modify(d):
            ch=next(e for e in d["events"] if e["id"]=="A01")["choices"][0]
            ch["effects"][-1]["value"]="B"
            next(v for v in d["vectors"] if v["id"]==ch["id"])["expected"][-1]["value"]="B"
        self.check_bad(modify)
    def test_unknown_location(self):
        self.check_bad(lambda d:next(e for e in d["events"] if e["id"]=="A01")["places"].append("NOT_A_REAL_PLACE"))
    def test_duplicate_choice(self):
        self.check_bad(lambda d:next(e for e in d["events"] if e["id"]=="A01")["choices"].__setitem__(1,next(e for e in d["events"] if e["id"]=="A01")["choices"][0]))
if __name__=="__main__":unittest.main(verbosity=2)
