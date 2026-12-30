#!/usr/bin/env python3
"""Earth and Crown V7 / T083-T098 event acceptance kit.
Read-only with respect to source data; Python 3.10+, standard library.
No game engine dependency. No runtime PASS without observed runtime traces.
"""
from __future__ import annotations
import argparse, collections, hashlib, json, re, sys, zipfile
from pathlib import Path

VERSION = 1
GROUPS = [
    ("A", 1, 48, 83), ("C", 1, 12, 91),
    ("B", 1, 24, 93), ("D", 1, 12, 97),
]
CARD_IDS = {f"T{start+(i-lo)//6:03d}": [] for prefix,lo,hi,start in GROUPS for i in range(lo,hi+1,6)}
for prefix,lo,hi,start in GROUPS:
    for i in range(lo,hi+1): CARD_IDS[f"T{start+(i-lo)//6:03d}"].append(f"{prefix}{i:02d}")
TARGET = {e for ids in CARD_IDS.values() for e in ids}
class DataError(Exception): pass
def require(ok, message):
    if not ok: raise DataError(message)
def canonical(x): return json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)
def digest(x): return hashlib.sha256(canonical(x).encode()).hexdigest()
def strict_json(s):
    def pairs(items):
        d = {}
        for k,v in items:
            require(k not in d, f"duplicate JSON key: {k}")
            d[k] = v
        return d
    return json.loads(s, object_pairs_hook=pairs, parse_constant=lambda x: (_ for _ in ()).throw(DataError("non-finite JSON: "+x)))

class Source:
    def __init__(self, path):
        self.path = Path(path)
        self.zip = zipfile.ZipFile(self.path) if self.path.is_file() else None
        self.names = self.zip.namelist() if self.zip else [p.relative_to(self.path).as_posix() for p in self.path.rglob("*") if p.is_file()]
        self.hashes = {}
    def close(self):
        if self.zip: self.zip.close()
    def get(self, folder_prefix, relative):
        found = [n for n in self.names if any(x.startswith(folder_prefix) for x in n.split("/")[:-1]) and n.endswith("/"+relative)]
        # Support root itself being the numbered folder.
        if not found and not self.zip and self.path.name.startswith(folder_prefix) and relative in self.names: found = [relative]
        require(len(found)==1, f"expected one {folder_prefix}/{relative}, found {len(found)}")
        n = found[0]
        raw = self.zip.read(n) if self.zip else (self.path/n).read_bytes()
        self.hashes[f"{folder_prefix}/{relative}"] = hashlib.sha256(raw).hexdigest()
        return strict_json(raw.decode("utf-8-sig"))

def index(records,label):
    require(isinstance(records,list),label+" must be a list")
    out={}
    for record in records:
        require(isinstance(record,dict) and isinstance(record.get("id"),str),label+" has invalid id")
        k=record["id"];require(k not in out,f"{label}: duplicate id {k}");out[k]=record
    return out

def finite_end(trigger):
    if isinstance(trigger["window"],list): return trigger["window"][1] is not None
    return trigger.get("years",[None,None])[1] is not None or bool(trigger.get("month") or trigger.get("months"))

def load_data(src):
    data = {
        "events":src.get("08","events.json"),
        "vectors":src.get("09","choice_vectors.json"),
        "predicates":src.get("08","predicates.json"),
        "commands":src.get("09","event_commands.json"),
        "operations":src.get("09","operation_index.json"),
        "stats":src.get("09","stat_registry.json"),
        "nations":src.get("04","polities.json"),
        "places":{m:src.get("02",f"{m}/places.json") for m in [1029,1096]},
    }
    return data

def compile_manifest(data, hashes=None):
    events=index(data["events"],"events"); vectors=index(data["vectors"],"vectors")
    nations=index(data["nations"],"nations")
    places={m:index(entries,f"places {m}") for m,entries in data["places"].items()}
    require(TARGET<=events.keys(),"Missing target events: "+", ".join(sorted(TARGET-events.keys())))
    require(len(CARD_IDS)==16 and len(TARGET)==96,"scope invariant failed")
    cards = []; totals = collections.Counter()
    for card, ids in CARD_IDS.items():
        card_cases=[]; card_events=[]
        for eid in ids:
            e=events[eid]; t=e["trigger"]; choices=e["choices"]; m=e["map"]
            require(m==(1029 if eid[0] in "AC" else 1096),f"{eid}: wrong base map")
            require(e["nation"] in nations,f"{eid}: unknown nation")
            require(all(x in places[m] for x in e["places"]),f"{eid}: unknown place")
            require(t["rule"] in data["predicates"],f"{eid}: unknown predicate {t['rule']}")
            require(t["once"] is True,f"{eid}: expected once-only event")
            require(t["phase"] in ("beforeOrders","afterOrders","interrupt"),f"{eid}: invalid phase")
            require(isinstance(t["window"],(list,str)),f"{eid}: invalid window")
            if isinstance(t["window"],list):
                require(len(t["window"])==2 and all(type(v) is int for v in t["window"]) and t["window"][0]<=t["window"][1],f"{eid}: invalid turn bounds")
            else:
                require(isinstance(t.get("years"),list) and len(t["years"])==2 and type(t["years"][0]) is int and (t["years"][1] is None or type(t["years"][1]) is int and t["years"][1]>=t["years"][0]),f"{eid}: missing/invalid years")
            require(len(choices)==2 and {x["id"] for x in choices}=={eid+".A",eid+".B"},f"{eid}: expected distinct A/B")
            require(sum(x["aiWeight"] for x in choices)==100,f"{eid}: weights do not sum to 100")
            require(all(x in events for x in e["followUps"]),f"{eid}: unknown follow-up")
            if t.get("historyOrDecision"):require(t["historyOrDecision"] in events,f"{eid}: unknown history")
            choices_out=[]
            def case(suffix,kind,tier,setup,expected):
                case_id=eid+"/"+suffix
                card_cases.append({"case_id":case_id,"event_id":eid,"kind":kind,"tier":tier,"setup":setup,"expected":expected})
                totals["cases"]+=1;totals["smoke" if tier=="smoke" else "full_only"]+=1
            # Symbolic probes for all dates; adapter must use actual engine calendar.
            # No finite 'after' for open-ended historical windows.
            for name,eligible,tier in [("before",False,"smoke"),("inside",True,"smoke"),("rule_false",False,"full"),("wrong_map",False,"full"),("wrong_phase",False,"full"),("already_chosen",False,"full")]:
                if name=="before" and isinstance(t["window"],list) and t["window"][0]==1:
                    setup={"probe":name,"note":"第1回合前若不可构造，报告未测；不得伪造回合0"}
                else: setup={"probe":name}
                case(name,"eligibility",tier,setup,{"eligible":eligible,"state_unchanged":True})
            if finite_end(t): case("after","eligibility","smoke",{"probe":"after"},{"eligible":False,"state_unchanged":True})
            for i,check in enumerate(t.get("all",[])):
                case(f"all_false_{i}","eligibility","full",{"probe":"one_constraint_false","constraint_index":i,"constraint":check},{"eligible":False,"state_unchanged":True})
            if t.get("historyOrDecision"):
                case("history_missing","eligibility","full",{"probe":"history_missing","history":t["historyOrDecision"],"mode":"inherited","note":"非独立开局；不允许自动补前件"},{"eligible":False,"state_unchanged":True})
                case("independent_baseline","eligibility","full",{"probe":"independent_baseline","history":t["historyOrDecision"],"mode":"independent","note":"仅在剧本前提明确且其他条件满足时应可触发"},{"eligible":True,"state_unchanged":True})
            for ch in choices:
                cid=ch["id"]; require(cid in vectors,f"{cid}: missing vector");v=vectors[cid]
                for key,actual,derived in [("map",m,v.get("map")),("nation",e["nation"],v.get("nation")),("trigger",t,v.get("trigger")),("places",e["places"],v.get("places")),("effects",ch["effects"],v.get("expected")),("followUps",ch["followUps"],v.get("observe"))]:
                    require(actual==derived,f"{cid}: vector differs in {key}")
                require(v.get("retry")=="sameReceipt" and v.get("fail")=="noPartialDebit",f"{cid}: vector retry/fail contract")
                require(all(x in events for x in ch["followUps"]),f"{cid}: invalid follow-up")
                flags=[f for f in ch["effects"] if f["op"]=="flag"]
                require(flags==[{"op":"flag","key":"choice."+eid,"value":cid[-1],"after":0}],f"{cid}: incorrect choice flag")
                now=[];delayed=[]
                for idx,f in enumerate(ch["effects"]):
                    delay=f.get("after");require(type(delay) is int and delay>=0 or delay=="arrival",f"{cid}/{idx}: invalid delay")
                    op=f.get("op");key=f.get("key");require(op in ("flag","delta","command"),f"{cid}/{idx}: unsupported operation")
                    if op=="command":
                        require(key in data["operations"] and key in data["commands"],f"{cid}: unregistered command {key}")
                        candidates=data["commands"][key]
                        require(any(x["id"]==cid and x["args"]==f["args"] for x in candidates),f"{cid}: command index mismatch {key}")
                        require(cid in data["operations"][key]["options"],f"{cid}: missing option in operation index {key}")
                    elif op=="delta":require(key in data["stats"],f"{cid}: unknown stat {key}")
                    rec={"effect_index":idx,**f}
                    (now if delay==0 else delayed).append(rec)
                    totals["effects"]+=1;totals["delayed_effects"]+=delay!=0;totals["arrival_effects"]+=delay=="arrival"
                suffix=cid[-1]
                case(suffix+"/choose","choice","smoke",{"choice_id":cid,"probe":"valid_fresh_snapshot"},{"accepted":True,"immediate":now,"scheduled":delayed,"observe":ch["followUps"],"flag":suffix})
                case(suffix+"/retry","retry","full",{"choice_id":cid,"probe":"same_idempotency_key_after_accept"},{"same_receipt":True,"state_unchanged":True,"additional_applied":0,"additional_scheduled":0})
                case(suffix+"/reject","reject","full",{"choice_id":cid,"probe":"invalid_revision_or_authorization","note":"用真实工程手段制造拒绝；已通过的另一个选项不用于此测试"},{"accepted":False,"state_unchanged":True,"additional_applied":0,"additional_scheduled":0})
                case(suffix+"/reload","reload","full",{"choice_id":cid,"probe":"save_then_reload_after_choice"},{"state_equal":True,"same_receipt":True,"additional_applied":0,"additional_scheduled":0})
                if delayed:
                    case(suffix+"/delay","delay","full",{"choice_id":cid,"probe":"advance_due_or_receipt","note":"在到期前或实际签收前不得执行；分别验证存读档后恰好一次"},{"scheduled":delayed,"applied_before_due":0,"applied_on_due":len(delayed),"applied_again":0})
                choices_out.append({"id":cid,"text":ch["text"],"aiWeight":ch["aiWeight"],"immediate":now,"scheduled":delayed,"observe":ch["followUps"]})
                totals["choices"]+=1
            if eid=="A01":
                for suffix,split in [("A",[8,2,2]),("B",[4,4,4])]:
                    case(suffix+"/conservation","conservation","full",{"choice_id":eid+"."+suffix,"probe":"E01; fresh fixture stock 21"},{"initial_stock":21,"reserved":12,"available":9,"allocations":split,"tracked_total_each_stage":12,"additional_debit_on_retry":0})
            if eid=="B09":
                case("crisis_clock","crisis","full",{"probe":"H03; all four prerequisites true, save/reload mid-crisis","note":"未提前解除的样本；提前解除在真实工程另验"},{"crisis_hours":36,"ticks":6,"tick_hours":6,"month_end_count":1})
            card_events.append({"id":eid,"map":m,"nation":e["nation"],"actor":e["actor"],"places":e["places"],"title":e["title"],"trigger":t,"expiry":e["expiry"],"afterText":e["afterText"],"choices":choices_out})
            totals["events"]+=1
        cards.append({"card":card,"event_ids":ids,"events":card_events,"cases":card_cases})
    require(totals["events"]==96 and totals["choices"]==192,"scope mismatch")
    return {"format":"earth-and-crown.event-acceptance","version":VERSION,"scope":"T083-T098","source_sha256":hashes or {}, "counts":dict(totals),"cards":cards,
            "status":"STATIC_PASS_ONLY; runtime_not_run"}

def filtered(manifest, card=None, tier="smoke"):
    cards = [c for c in manifest["cards"] if card is None or c["card"]==card]
    require(cards,"unknown card")
    return [x for c in cards for x in c["cases"] if tier=="full" or x["tier"]=="smoke"]

def compare(value,expected,label,errors):
    if canonical(value)!=canonical(expected):errors.append(f"{label}: expected {canonical(expected)}, got {canonical(value)}")
def hashes(a,b,name,errors):
    if not (isinstance(a,str) and isinstance(b,str) and re.fullmatch(r"[a-f0-9]{64}",a) and re.fullmatch(r"[a-f0-9]{64}",b)):
        errors.append(name+": require two SHA-256 state hashes")
    elif a!=b:errors.append(name+": state changed")
def compare_receipts(a,b,errors):
    if not isinstance(a,str) or not a or a!=b:errors.append("receipt missing or changed")

def verify_case(case, result):
    e=case["expected"]; kind=case["kind"]; errors=[]
    if not isinstance(result,dict):return ["result must be an object"]
    if result.get("status")=="not_run":return ["NOT_RUN: "+str(result.get("reason","no reason"))]
    if result.get("status")!="observed":return ["result.status must be observed or not_run"]
    if not isinstance(result.get("evidence"),str) or not result["evidence"].strip():errors.append("missing actual runtime evidence reference")
    if kind=="eligibility":
        compare(result.get("eligible"),e["eligible"],"eligible",errors);hashes(result.get("before_hash"),result.get("after_hash"),"read-only probe",errors)
    elif kind=="choice":
        for key in ["accepted","immediate","scheduled","flag"]:compare(result.get(key),e[key],key,errors)
        got=result.get("observe");compare(sorted(got) if isinstance(got,list) and all(isinstance(x,str) for x in got) else got,sorted(e["observe"]),"observe",errors)
        if not isinstance(result.get("receipt_id"),str) or not result["receipt_id"]:errors.append("missing receipt")
    elif kind in ("retry","reject","reload"):
        if kind=="reject":
            compare(result.get("accepted"),False,"accepted",errors)
            if not isinstance(result.get("reason"),str) or not result["reason"]:errors.append("missing rejection reason")
        else:compare_receipts(result.get("receipt_id"),result.get("replay_receipt_id"),errors)
        hashes(result.get("before_hash"),result.get("after_hash"),"state",errors)
        for key in ["additional_applied","additional_scheduled"]:compare(result.get(key),0,key,errors)
    elif kind=="delay":
        for key in ["scheduled","applied_before_due","applied_on_due","applied_again"]:compare(result.get(key),e[key],key,errors)
    elif kind=="conservation":
        for key in ["initial_stock","reserved","available","allocations","additional_debit_on_retry"]:compare(result.get(key),e[key],key,errors)
        a=result.get("tracked_totals")
        if not isinstance(a,list) or len(a)<3 or any(x!=12 for x in a):errors.append("tracked_totals: require >=3 measured stage totals, all 12")
    elif kind=="crisis":
        for key in ["crisis_hours","ticks","tick_hours","month_end_count"]:compare(result.get(key),e[key],key,errors)
    else:errors.append("unknown case kind")
    return errors

def check_trace(manifest,trace,card,tier):
    require(isinstance(trace,dict) and trace.get("trace_kind")=="game_runtime","Only real game_runtime traces accepted; synthetic self-tests are not runtime passes.")
    require(trace.get("manifest_sha256")==digest(manifest),"trace does not match manifest")
    for key in ("game_version","adapter_version"):
        require(isinstance(trace.get(key),str) and trace[key].strip(),"missing "+key)
    expected={c["case_id"]:c for c in filtered(manifest,card,tier)}
    results=trace.get("results");require(isinstance(results,list),"results must be list")
    seen={};unexpected=[]
    for r in results:
        require(isinstance(r,dict) and isinstance(r.get("case_id"),str),"invalid trace row")
        k=r["case_id"];require(k not in seen,"duplicate trace row "+k)
        seen[k]=r
        if k not in expected:unexpected.append(k)
    report={"selected":len(expected),"pass":0,"fail":0,"not_run":0,"unexpected":unexpected,"issues":[]}
    for k,c in expected.items():
        if k not in seen:report["not_run"]+=1;report["issues"].append({"case_id":k,"errors":["NOT_RUN: missing trace"]});continue
        errors=verify_case(c,seen[k])
        if errors:
            category="not_run" if seen[k].get("status")=="not_run" else "fail";report[category]+=1
            report["issues"].append({"case_id":k,"errors":errors})
        else:report["pass"]+=1
    report["status"]="PASS_REPORTED_RUNTIME_TRACE" if not report["fail"] and not report["not_run"] and not unexpected else "INCOMPLETE_OR_FAILED"
    return report

def write_json(path,data):
    p=Path(path);p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+"\n",encoding="utf8")
def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest="command",required=True)
    v=sub.add_parser("compile",help="validate V7 and generate all 16 cards");v.add_argument("source");v.add_argument("--out",default="manifest.json")
    l=sub.add_parser("list",help="list test cases for a card");l.add_argument("manifest");l.add_argument("--card",choices=CARD_IDS);l.add_argument("--tier",choices=["smoke","full"],default="smoke");l.add_argument("--out")
    q=sub.add_parser("check-trace");q.add_argument("manifest");q.add_argument("trace");q.add_argument("--card",choices=CARD_IDS);q.add_argument("--tier",choices=["smoke","full"],default="smoke");q.add_argument("--out")
    a=p.parse_args()
    try:
        if a.command=="compile":
            src=Source(a.source)
            try:data=load_data(src);m=compile_manifest(data,src.hashes)
            finally:src.close()
            write_json(a.out,m)
            print(json.dumps({"status":m["status"],"counts":m["counts"],"manifest_sha256":digest(m)},ensure_ascii=False,indent=2));return 0
        m=strict_json(Path(a.manifest).read_text(encoding="utf8"))
        if a.command=="list":
            cases=filtered(m,a.card,a.tier);data={"card":a.card,"tier":a.tier,"manifest_sha256":digest(m),"count":len(cases),"cases":cases}
            if a.out:write_json(a.out,data)
            else:print(json.dumps(data,ensure_ascii=False,indent=2))
            return 0
        report=check_trace(m,strict_json(Path(a.trace).read_text(encoding="utf8")),a.card,a.tier)
        if a.out:write_json(a.out,report)
        print(json.dumps({k:v for k,v in report.items() if k!="issues"},ensure_ascii=False,indent=2))
        for error in report["issues"][:8]:print(error,file=sys.stderr)
        return 0 if report["status"]=="PASS_REPORTED_RUNTIME_TRACE" else 1
    except (DataError,KeyError,TypeError,ValueError,OSError,zipfile.BadZipFile) as exc:
        print("ERROR:",exc,file=sys.stderr);return 2
if __name__=="__main__":sys.exit(main())
