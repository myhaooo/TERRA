import copy, hashlib, json, pathlib, tempfile, unittest, zipfile
from audit_quality import Auditor, REQUIRED_GATES, canonical, diff, normalize, verify_evidence, load
from audit_delivery_zip import verify, ROLES

def fixture():
    # Invented accounts/IDs only; not the real A24 or project engine.
    return {"schema":"terra.quality-evidence.v1","provenance":"SYNTHETIC_FIXTURE","build":"DEMO-NOT-GAME",
     "replayCases":[{"id":"DEMO-REPLAY","mode":"SYNTHETIC_FIXTURE","status":"PASS","presentationExclusions":["/presentation/zoom"],"left":{"world":{"round":9,"city":{"population":120,"stock":6},"rng":[3,8],"queue":["a","b"]},"presentation":{"zoom":2,"selectedPanel":"city"}},"right":{"presentation":{"zoom":4,"selectedPanel":"city"},"world":{"round":9,"city":{"population":120,"stock":6},"rng":[3,8],"queue":["a","b"]}}}],
     "ledgerCases":[{"id":"DEMO-LEDGER","mode":"SYNTHETIC_FIXTURE","status":"PASS","opening":{"DEMO_PAYER":{"credits":100,"goods":2},"DEMO_CARRIER":{"credits":0,"goods":0}},"closing":{"DEMO_PAYER":{"credits":90,"goods":5},"DEMO_CARRIER":{"credits":10,"goods":0}},
       "receipts":[
          {"txId":"tx-1","idempotencyKey":"order-1-pay","requestFingerprint":"fp-1","status":"COMMITTED",
           "entries":[{"account":"DEMO_PAYER","resource":"credits","delta":-10},{"account":"DEMO_CARRIER","resource":"credits","delta":10}],
           "boundary":[],"settlements":[{"orderId":"debt-1","amount":10,"kind":"PAYMENT","factId":"fake-demo-delivery"}]},
          {"txId":"tx-2","idempotencyKey":"production-1","requestFingerprint":"fp-2","status":"COMMITTED",
           "entries":[{"account":"DEMO_PAYER","resource":"goods","delta":3}],"boundary":[{"resource":"goods","delta":3,"kind":"PRODUCTION","factId":"fake-demo-lot"}],"settlements":[]},
          {"txId":"tx-3","idempotencyKey":"invalid-request","requestFingerprint":"fp-3","status":"REJECTED","entries":[],"boundary":[],"settlements":[]}],
       "attempts":[{"attemptId":"a1","idempotencyKey":"order-1-pay","receiptTxId":"tx-1","requestFingerprint":"fp-1","status":"COMMITTED"},
          {"attemptId":"a2","idempotencyKey":"order-1-pay","receiptTxId":"tx-1","requestFingerprint":"fp-1","status":"REPLAYED"},
          {"attemptId":"a3","idempotencyKey":"production-1","receiptTxId":"tx-2","requestFingerprint":"fp-2","status":"COMMITTED"},
          {"attemptId":"a4","idempotencyKey":"invalid-request","receiptTxId":"tx-3","requestFingerprint":"fp-3","status":"REJECTED"}],
       "orders":[{"orderId":"debt-1","payer":"DEMO_PAYER","payee":"DEMO_CARRIER","resource":"credits","openingOutstanding":10,"closingOutstanding":0,"status":"SETTLED"}]}],
     "outcomeCases":[{"id":"DEMO-DELAY","mode":"SYNTHETIC_FIXTURE","openingRound":4,"closingRound":9,"dueRound":9,"effectStatus":"FULFILLED","eventId":"FAKE_DEMO_ID","choice":"A",
       "before":{"world":{"factory":{"stock":2},"transport":{"debt":10}}},"after":{"world":{"factory":{"stock":5},"transport":{"debt":0}}},
       "effectReceipts":[{"ledgerCaseId":"DEMO-LEDGER","txId":"tx-2","effectId":"demo-lot"}],
       "assertions":[{"path":"/world/factory/stock","op":"delta","value":3},{"path":"/world/transport/debt","op":"decreased"}]}],
     "testReports":[{"gateId":g,"status":"NOT_RUN","mode":"SYNTHETIC_FIXTURE"} for g in REQUIRED_GATES],
     "performance":[{"scenario":"DEMO","mode":"SYNTHETIC_FIXTURE","isolation":"ISOLATED","monthEndMs":[4,8,12]}],
     "progress":{"totalOriginalTasks":137,"declaredCompletedTaskIds":[],"cardReports":[]}}

def issues(data):
    r=Auditor(data,pathlib.Path(".")).run()
    return r,{x["risk"] for x in r["findings"] if x["severity"]=="BLOCK"}

class Tests(unittest.TestCase):
    def test_positive(self):
        r,b=issues(fixture());self.assertFalse(b);self.assertEqual(r["status"],"SYNTHETIC_FIXTURE_ONLY_REAL_GAME_NOT_RUN")
    def test_replay_mutation(self):
        d=fixture();d["replayCases"][0]["right"]["world"]["city"]["population"]=119
        self.assertIn("REPLAY-DIFF",issues(d)[1])
    def test_rng_order(self):
        d=fixture();d["replayCases"][0]["right"]["world"]["rng"].reverse()
        self.assertIn("REPLAY-DIFF",issues(d)[1])
    def test_pending_queue_order(self):
        d=fixture();d["replayCases"][0]["right"]["world"]["queue"].reverse()
        self.assertIn("REPLAY-DIFF",issues(d)[1])
    def test_type(self):self.assertEqual(diff(True,1)[0]["kind"],"TYPE")
    def test_illegal_exclusion(self):
        d=fixture();d["replayCases"][0]["presentationExclusions"].append("/world")
        self.assertIn("REPLAY-INPUT",issues(d)[1])
    def test_missing_receipt(self):
        d=fixture();d["ledgerCases"][0]["attempts"][0]["receiptTxId"]="other"
        self.assertIn("TX-RETRY-DIVERGENCE",issues(d)[1])
    def test_duplicate_key(self):
        d=fixture();x=copy.deepcopy(d["ledgerCases"][0]["receipts"][0]);x["txId"]="tx-4";d["ledgerCases"][0]["receipts"].append(x)
        self.assertIn("TX-IDEMPOTENCE",issues(d)[1])
    def test_duplicate_retry(self):
        d=fixture();d["ledgerCases"][0]["attempts"][1]["status"]="COMMITTED"
        self.assertIn("TX-RETRY-STATUS",issues(d)[1])
    def test_finger_conflict(self):
        d=fixture();d["ledgerCases"][0]["attempts"][1]["requestFingerprint"]="other"
        self.assertIn("TX-RETRY-DIVERGENCE",issues(d)[1])
    def test_balance_mismatch(self):
        d=fixture();d["ledgerCases"][0]["closing"]["DEMO_PAYER"]["goods"]=6
        self.assertIn("LEDGER-CLOSING",issues(d)[1])
    def test_resource_creation(self):
        d=fixture();d["ledgerCases"][0]["receipts"][1]["boundary"]=[]
        self.assertIn("LEDGER-CONSERVATION",issues(d)[1])
    def test_source_fact(self):
        d=fixture();d["ledgerCases"][0]["receipts"][1]["boundary"][0].pop("factId")
        self.assertIn("LEDGER-BOUNDARY",issues(d)[1])
    def test_rejected_side_effect(self):
        d=fixture();d["ledgerCases"][0]["receipts"][2]["entries"]=[{"account":"DEMO_PAYER","resource":"goods","delta":1}]
        self.assertIn("TX-ROLLBACK",issues(d)[1])
    def test_lost_debt(self):
        d=fixture();d["ledgerCases"][0]["receipts"][0]["settlements"]=[]
        self.assertIn("ORDER-CLOSING",issues(d)[1])
    def test_phantom_settlement(self):
        d=fixture();d["ledgerCases"][0]["receipts"][0]["entries"]=[]
        self.assertIn("ORDER-PAYER",issues(d)[1])
    def test_lost_declared_balance(self):
        d=fixture();del d["ledgerCases"][0]["closing"]["DEMO_CARRIER"]["goods"]
        self.assertIn("LEDGER-STATE-KEYS",issues(d)[1])
    def test_missing_attempt(self):
        d=fixture();d["ledgerCases"][0]["attempts"].pop()
        self.assertIn("TX-TRACE-INCOMPLETE",issues(d)[1])
    def test_outcome_assertion(self):
        d=fixture();d["outcomeCases"][0]["after"]["world"]["factory"]["stock"]=4
        self.assertIn("OUTCOME-ASSERTION",issues(d)[1])
    def test_early_due(self):
        d=fixture();d["outcomeCases"][0]["dueRound"]=10
        self.assertIn("OUTCOME-EARLY",issues(d)[1])
    def test_double_effect(self):
        d=fixture();d["outcomeCases"][0]["effectReceipts"]*=2
        self.assertIn("OUTCOME-DELAY-DEDUP",issues(d)[1])
    def test_fulfilled_without_receipt(self):
        d=fixture();d["outcomeCases"][0]["effectReceipts"]=[]
        self.assertIn("OUTCOME-NO-SETTLEMENT",issues(d)[1])
    def test_blocked_no_fact(self):
        d=fixture();d["outcomeCases"][0]["effectReceipts"]=[];d["outcomeCases"][0]["effectStatus"]="FAILED"
        self.assertIn("OUTCOME-NO-FAIL-FACT",issues(d)[1])
    def test_actual_not_run(self):
        d=fixture();d["provenance"]="ACTUAL_ENGINE"
        r,b=issues(d);self.assertIn("GATE-Q13",b);self.assertIn("REPLAY-NOT-RUN",b);self.assertEqual(r["status"],"BLOCKED")
    def test_pass_without_evidence(self):
        d=fixture();d["testReports"][0]={"gateId":"Q01","status":"PASS","mode":"ACTUAL_ENGINE","build":d["build"],"command":"demo","total":1,"passed":1,"failed":0,"skipped":0,"notRun":0}
        self.assertIn("TEST-EVIDENCE",issues(d)[1])
    def test_pass_with_skipped(self):
        d=fixture();d["testReports"][0]={"gateId":"Q01","status":"PASS","mode":"ACTUAL_ENGINE","build":d["build"],"command":"demo","total":2,"passed":1,"failed":0,"skipped":1,"notRun":0}
        self.assertIn("TEST-COUNT",issues(d)[1])
    def test_actual_counts_not_candidate(self):
        d=fixture();d["progress"]["declaredCompletedTaskIds"]=["T138"]
        self.assertIn("PROGRESS-CARDS",issues(d)[1])
    def test_evidence_hash(self):
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/"a.txt";p.write_text("demo")
            h=hashlib.sha256(p.read_bytes()).hexdigest()
            self.assertTrue(verify_evidence({"path":"a.txt","sha256":h},p.parent)[0])
            self.assertFalse(verify_evidence({"path":"../a.txt","sha256":h},p.parent)[0])
            self.assertFalse(verify_evidence({"path":"a.txt","sha256":"0"*64},p.parent)[0])
    def test_ipad_not_emulator(self):
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/"demo.txt";p.write_text("demo")
            d=fixture();idx=list(REQUIRED_GATES).index("Q13")
            d["testReports"][idx]={"gateId":"Q13","status":"PASS","mode":"ACTUAL_ENGINE","build":d["build"],"command":"demo","total":1,"passed":1,"failed":0,"skipped":0,"notRun":0,"physicalDevice":False,"device":"iPad emulator","osVersion":"demo","evidence":[{"path":"demo.txt","sha256":hashlib.sha256(p.read_bytes()).hexdigest()}]}
            r=Auditor(d,p.parent).run();self.assertIn("TEST-IPAD",{x["risk"] for x in r["findings"]})
    def test_actual_performance_max(self):
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/"demo.txt";p.write_text("not actual game")
            d=fixture();d["performance"]=[{"scenario":"1029","mode":"ACTUAL_ENGINE","build":d["build"],"seed":1,"device":"demo","elapsedGameTurns":180,"isolation":"ISOLATED","monthEndMs":[3]*9+[101],"evidence":{"path":"demo.txt","sha256":hashlib.sha256(p.read_bytes()).hexdigest()}}]
            r=Auditor(d,p.parent).run();self.assertIn("PERF-100MS",{x["risk"] for x in r["findings"]})
    def test_actual_outcome_receipt_time(self):
        d=fixture();d["outcomeCases"][0]["mode"]="ACTUAL_ENGINE";r,b=issues(d);self.assertIn("OUTCOME-RECEIPT-TIME",b);self.assertIn("OUTCOME-EFFECT-ID",b)
    def test_duplicate_json_key(self):
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/"invalid.json";p.write_text('{"x":1,"x":2}')
            with self.assertRaises(ValueError):load(p)
    def test_archive_symlink(self):
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/"demo.zip"
            with zipfile.ZipFile(p,"w") as z:
                zi=zipfile.ZipInfo("symlink");zi.create_system=3;zi.external_attr=(0o120777<<16);z.writestr(zi,"target")
            self.assertEqual(verify(p)["status"],"BLOCKED")
    def test_archive_manifest(self):
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/"demo.zip";rows=[]
            with zipfile.ZipFile(p,"w") as z:
                for i,role in enumerate(sorted(ROLES)):
                    name=f"{i}.txt";data=role.encode();z.writestr(name,data);rows.append({"path":name,"role":role,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()})
                z.writestr("delivery_manifest.json",json.dumps({"build":"DEMO","taskCheckpoint":"T087","members":rows}))
            self.assertEqual(verify(p)["status"],"ARCHIVE_INTEGRITY_PASS_RESTORE_NOT_RUN")
            q=pathlib.Path(td)/"bad.zip"
            with zipfile.ZipFile(q,"w") as z:z.writestr("../evil.txt","demo")
            self.assertEqual(verify(q)["status"],"BLOCKED")
    def test_archive_incomplete(self):
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/"demo.zip"
            with zipfile.ZipFile(p,"w") as z:z.writestr("old.txt","demo")
            self.assertEqual(verify(p)["status"],"INCOMPLETE_MANIFEST")
    def test_archive_wrong_digest(self):
        with tempfile.TemporaryDirectory() as td:
            p=pathlib.Path(td)/"demo.zip"
            with zipfile.ZipFile(p,"w") as z:
                z.writestr("x.txt","demo");z.writestr("delivery_manifest.json",json.dumps({"build":"DEMO","taskCheckpoint":"T087","members":[{"path":"x.txt","role":"SOURCE","bytes":4,"sha256":"0"*64}]}))
            self.assertEqual(verify(p)["status"],"BLOCKED")
if __name__=="__main__":unittest.main(verbosity=2)
