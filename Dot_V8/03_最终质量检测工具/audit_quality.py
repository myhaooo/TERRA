#!/usr/bin/env python3
"""Offline evidence auditor. Standard library; no game runtime, no writes to saves.
Results qualify supplied evidence, never certify an independently replayed game.
"""
from __future__ import annotations
import argparse, hashlib, json, math, pathlib, sys, zipfile
from collections import Counter, defaultdict
from decimal import Decimal
from typing import Any

SCHEMA="terra.quality-evidence.v1"
# Presentation whitelist intentionally narrow and fixed. No wildcard or arbitrary exclusions.
PRESENTATION_POINTERS=("/presentation/mapViewport","/presentation/selectedPanel",
                      "/presentation/selectedEntity","/presentation/zoom",
                      "/presentation/scrollOffset","/presentation/theme")
REQUIRED_GATES={
 "Q01":"same-seed continuous/reload state replay",
 "Q02":"ledger conservation + receipt idempotence",
 "Q03":"A24 debit/reward/transport debt settlement",
 "Q04":"delayed commitment actual effect, no duplicate outcome",
 "Q05":"low-resource/invalid authority/duplicate rollback",
 "Q06":"original and new event natural-play reachability",
 "Q07":"both maps and cross-era identity continuity",
 "Q08":"old-save compatibility and round-trip replay",
 "Q09":"single-faction authorization, other-faction AI",
 "Q10":"migration and transport actual route safety",
 "Q11":"100/300/500-turn long-run and economic balance",
 "Q12":"isolated month-end performance budget",
 "Q13":"actual iPad interaction (physical device)",
 "Q14":"source/progress/test/save delivery and restore",
 "Q15":"visual identity/era, asset rights, missing-image fallback",
 "Q16":"cross-system causal outcome and quarterly settlement",
}

def load(p):
    def pairs(items):
        d={}
        for k,v in items:
            if k in d: raise ValueError("Duplicate JSON key: "+k)
            d[k]=v
        return d
    return json.loads(pathlib.Path(p).read_text(encoding="utf-8"), object_pairs_hook=pairs,
                      parse_constant=lambda s: (_ for _ in ()).throw(ValueError("Nonfinite JSON: "+s)))
def canonical(x):
    return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":"),allow_nan=False)
def sha(p):
    h=hashlib.sha256()
    with open(p,"rb") as f:
        for b in iter(lambda:f.read(1024*1024),b""): h.update(b)
    return h.hexdigest()
def json_pointer(p,k):
    return p+"/"+str(k).replace("~","~0").replace("/","~1")
def diff(a,b,p="",limit=30):
    """Exact structural comparison: object key order ignored; array order/types preserved."""
    out=[]
    def walk(x,y,where):
        if len(out)>=limit:return
        if type(x) is not type(y): out.append({"path":where,"kind":"TYPE","left":type(x).__name__,"right":type(y).__name__});return
        if isinstance(x,dict):
            for k in sorted(x.keys()|y.keys()):
                if k not in x:out.append({"path":json_pointer(where,k),"kind":"MISSING_LEFT"});continue
                if k not in y:out.append({"path":json_pointer(where,k),"kind":"MISSING_RIGHT"});continue
                walk(x[k],y[k],json_pointer(where,k))
                if len(out)>=limit:return
        elif isinstance(x,list):
            if len(x)!=len(y):out.append({"path":where,"kind":"LENGTH","left":len(x),"right":len(y)})
            for i,(u,v) in enumerate(zip(x,y)):
                walk(u,v,json_pointer(where,i))
                if len(out)>=limit:return
        elif x!=y:
            out.append({"path":where,"kind":"VALUE","left":str(x)[:160],"right":str(y)[:160]})
    walk(a,b,p);return out[:limit]
def normalize(x,exclusions):
    y=json.loads(canonical(x))
    for p in exclusions:
        if p not in PRESENTATION_POINTERS:raise ValueError("Non-whitelisted exclusion: "+p)
        if isinstance(y,dict) and isinstance(y.get("presentation"),dict):
            y["presentation"].pop(p.split("/")[-1],None)
    return y
def integer(v):
    # bool is int subclass; forbid it.
    return type(v) is int
def safe_path(root,relative):
    p=pathlib.PurePosixPath(relative)
    if p.is_absolute() or ".." in p.parts or "\\" in relative or not p.parts:raise ValueError("Unsafe relative path")
    target=(root/pathlib.Path(*p.parts)).resolve()
    if not target.is_relative_to(root.resolve()):raise ValueError("Outside evidence root")
    return target
def verify_evidence(e,root):
    if not isinstance(e,dict) or not e.get("path") or not e.get("sha256"):return False,"missing file path/hash"
    try:
        p=safe_path(root,e["path"]);return (p.is_file() and len(e["sha256"])==64 and sha(p)==e["sha256"],"digest check")
    except (ValueError,OSError,TypeError):return False,"invalid/unreadable path"

class Auditor:
 def __init__(self,packet,evidence_root):
    self.p=packet;self.root=pathlib.Path(evidence_root).resolve();self.findings=[];self.sections={}
 def add(self,risk,level,msg,**evidence):self.findings.append({"risk":risk,"severity":level,"message":msg,**({"detail":evidence} if evidence else {})})
 def require(self,condition,risk,msg,**evidence):
    if not condition:self.add(risk,"BLOCK",msg,**evidence)
    return condition
 def warn(self,condition,risk,msg,**evidence):
    if not condition:self.add(risk,"WARN",msg,**evidence)
 def check_replay(self):
    cases=self.p.get("replayCases",[]);seen=set();stats=Counter();actual_scenarios=set()
    for c in cases:
        cid=c["id"];self.require(cid not in seen,"REPLAY-DUP","duplicate replay ID",case=cid);seen.add(cid)
        if c.get("status")=="NOT_RUN":stats["NOT_RUN"]+=1;continue
        mode=c.get("mode")
        if not self.require(mode in ("ACTUAL_ENGINE","SYNTHETIC_FIXTURE"),"REPLAY-MODE","unknown replay provenance",case=cid):continue
        provenance=c.get("provenance") or {}
        if mode=="ACTUAL_ENGINE":
            self.require(all(provenance.get(k) not in (None,"") for k in ("build","scenario","country","seed","commandStreamSha256","startSaveSha256","finishRound","rngStateId")),"REPLAY-PROVENANCE","missing actual execution identity",case=cid)
            self.require(provenance.get("build")==self.p.get("build"),"REPLAY-BUILD","wrong build",case=cid)
            self.require(c.get("leftRun")=="CONTINUOUS" and c.get("rightRun")=="SAVE_RELOAD","REPLAY-PAIR","required continuous versus save/reload pair missing",case=cid)
            for k in ("leftEvidence","rightEvidence"):
                ok,_=verify_evidence(c.get(k),self.root);self.require(ok,"REPLAY-EVIDENCE","missing or mismatched replay evidence",case=cid,side=k)
        try:
            x=normalize(c["left"],c.get("presentationExclusions",[]));y=normalize(c["right"],c.get("presentationExclusions",[]))
            delta=diff(x,y)
            self.require(not delta,"REPLAY-DIFF","normalized snapshots differ",case=cid,differences=delta)
            # Full-state declaration & non-empty world payload needed for real comparison.
            self.require(bool(x) and bool(y),"REPLAY-EMPTY","empty snapshot",case=cid)
            if mode=="ACTUAL_ENGINE":
                self.require(c.get("scope")=="FULL_WORLD" and c.get("fieldCoverageDeclaration") and c.get("coverageReviewEvidence"),"REPLAY-SCOPE","full state coverage not declared/reviewed",case=cid)
                ok,_=verify_evidence(c.get("coverageReviewEvidence"),self.root);self.require(ok,"REPLAY-SCOPE-EVID","coverage review digest missing",case=cid)
            stats[mode+("_DIFF" if delta else "_MATCH")]+=1
            if mode=="ACTUAL_ENGINE" and not delta:actual_scenarios.add(str(provenance.get("scenario")))
        except (ValueError,KeyError,TypeError) as ex:self.add("REPLAY-INPUT","BLOCK",str(ex),case=cid)
    if self.p.get("provenance")=="ACTUAL_ENGINE" and not {"1029","1096"}<=actual_scenarios: self.add("REPLAY-NOT-RUN","BLOCK","Actual continuous/reload snapshot matches required for both scenarios",observed=sorted(actual_scenarios))
    self.sections["replay"]=dict(stats)
 def check_ledger(self):
    suites=self.p.get("ledgerCases",[]);stats=Counter();seen=set()
    for c in suites:
        cid=c["id"];self.require(cid not in seen,"LEDGER-DUP-CASE","duplicate ledger case ID",case=cid);seen.add(cid)
        if c.get("status")=="NOT_RUN":stats["NOT_RUN"]+=1;continue
        mode=c.get("mode")
        if not self.require(mode in ("ACTUAL_ENGINE","SYNTHETIC_FIXTURE"),"LEDGER-MODE","unknown ledger provenance",case=cid):continue
        if mode=="ACTUAL_ENGINE":
            self.require(c.get("scope")=="FULL_LEDGER","LEDGER-SCOPE","actual ledger must cover all declared accounts and resource movements",case=cid)
            self.require(c.get("build")==self.p.get("build"),"LEDGER-BUILD","wrong ledger build",case=cid)
            ok,_=verify_evidence(c.get("evidence"),self.root);self.require(ok,"LEDGER-EVIDENCE","missing export evidence hash",case=cid)
        before=len(self.findings)
        try:self.ledger_case(c)
        except (KeyError,TypeError,ValueError) as ex:self.add("LEDGER-INPUT","BLOCK",str(ex),case=cid)
        stats[mode+("_ISSUES" if len(self.findings)>before else "_CHECKED")]+=1
    if self.p.get("provenance")=="ACTUAL_ENGINE" and not stats["ACTUAL_ENGINE_CHECKED"]:self.add("LEDGER-NOT-RUN","BLOCK","No complete actual ledger trace checked")
    self.sections["ledger"]=dict(stats)
 def ledger_case(self,c):
    cid=c["id"];opening=c["opening"];closing=c["closing"];actual=defaultdict(int)
    def flatten(o):
        if not isinstance(o,dict):raise ValueError("balances must be objects")
        result={}
        for account,resources in o.items():
            for resource,value in resources.items():
                if not integer(value):raise ValueError("balances must be integer minor units")
                result[(account,resource)]=value
        return result
    a=flatten(opening);b=flatten(closing)
    self.require(a.keys()==b.keys(),"LEDGER-STATE-KEYS","opening/closing accounts and resource universe differ; include explicit zeros",case=cid)
    txs={};idem={};settlements=defaultdict(int);orders={};attemptids=set();first_attempt={}
    for o in c.get("orders",[]):
        oid=o["orderId"];self.require(oid not in orders,"ORDER-ID-DUP","duplicate obligation ID",case=cid,order=oid)
        if not integer(o["openingOutstanding"]) or not integer(o["closingOutstanding"]) or min(o["openingOutstanding"],o["closingOutstanding"])<0:raise ValueError("negative/noninteger obligation amount")
        orders[oid]=o
    for r in c["receipts"]:
        tx=r["txId"];key=r["idempotencyKey"];finger=r["requestFingerprint"];status=r["status"]
        self.require(tx not in txs,"TX-DUP","duplicate receipt transaction ID (retries belong in attempts)",case=cid,tx=tx)
        self.require(key not in idem,"TX-IDEMPOTENCE","multiple authoritative receipts for one idempotency key",case=cid,key=key)
        txs[tx]=r;idem[key]=r
        self.require(status in ("COMMITTED","REJECTED"),"TX-STATUS","receipt status invalid",case=cid,tx=tx)
        entries=r.get("entries",[]);bounds=r.get("boundary",[]);alloc=r.get("settlements",[]);net=defaultdict(int);movement=defaultdict(int);bound=defaultdict(int)
        if status=="REJECTED":
            self.require(not entries and not bounds and not alloc,"TX-ROLLBACK","rejected command changed resource/debt state",case=cid,tx=tx)
        for e in entries:
            delta=e["delta"]
            if not integer(delta):raise ValueError("delta must be integer minor units")
            k=(e["account"],e["resource"]);self.require(k in a and k in b,"LEDGER-ACCOUNT","movement references undeclared account/resource",case=cid,tx=tx,account=k[0],resource=k[1])
            net[e["resource"]]+=delta;movement[k]+=delta;actual[k]+=delta
        for z in bounds:
            delta=z["delta"]
            if not integer(delta):raise ValueError("boundary delta must be integer minor units")
            self.require(z.get("kind") in ("PRODUCTION","CONSUMPTION","AUTHORITATIVE_MINT","AUTHORITATIVE_BURN","EXTERNAL_IMPORT","EXTERNAL_EXPORT","APPROVED_ADMIN_ADJUSTMENT") and bool(z.get("factId")),"LEDGER-BOUNDARY","unexplained resource source/sink",case=cid,tx=tx)
            if (z["kind"] in ("PRODUCTION","AUTHORITATIVE_MINT","EXTERNAL_IMPORT") and delta<0) or (z["kind"] in ("CONSUMPTION","AUTHORITATIVE_BURN","EXTERNAL_EXPORT") and delta>0):self.add("LEDGER-BOUNDARY-SIGN","BLOCK","source/sink sign inconsistent",case=cid,tx=tx)
            bound[z["resource"]]+=delta
        for resource in net.keys()|bound.keys():
            self.require(net[resource]==bound[resource],"LEDGER-CONSERVATION","unexplained creation/loss of resource",case=cid,tx=tx,resource=resource,net=net[resource],boundary=bound[resource])
        assigned_out=defaultdict(int);assigned_in=defaultdict(int)
        for z in alloc:
            oid=z["orderId"];amt=z["amount"];kind=z["kind"]
            if oid not in orders: self.add("ORDER-UNKNOWN","BLOCK","settlement references undeclared order",case=cid,tx=tx,order=oid);continue
            if not integer(amt) or amt<=0:raise ValueError("settlement amount must positive integer")
            o=orders[oid];self.require(z.get("factId") and kind in ("PAYMENT","APPROVED_WAIVER","NEW_OBLIGATION"),"ORDER-FACT","unexplained obligation change",case=cid,order=oid,tx=tx)
            if kind=="PAYMENT":
                payer=(o["payer"],o["resource"]);payee=(o["payee"],o["resource"]);assigned_out[payer]+=amt;assigned_in[payee]+=amt
                settlements[oid]+=amt
            elif kind=="APPROVED_WAIVER":
                self.require(z.get("approvalId"),"ORDER-WAIVER","waived debt lacks explicit approval",case=cid,order=oid);settlements[oid]+=amt
            elif kind=="NEW_OBLIGATION":settlements[oid]-=amt
        for k,amt in assigned_out.items():self.require(movement[k]<=-amt,"ORDER-PAYER","settlement exceeds actual payer debit",case=cid,tx=tx,account=k[0])
        for k,amt in assigned_in.items():self.require(movement[k]>=amt,"ORDER-PAYEE","settlement exceeds actual receiving credit",case=cid,tx=tx,account=k[0])
    for t in c["attempts"]:
        aid=t["attemptId"];key=t["idempotencyKey"];tx=t["receiptTxId"]
        self.require(aid not in attemptids,"ATTEMPT-DUP","duplicate attempt ID",case=cid,attempt=aid);attemptids.add(aid)
        r=idem.get(key)
        if not r:
            self.add("TX-NO-RECEIPT","BLOCK","attempt has no authoritative receipt",case=cid,attempt=aid);continue
        self.require(r["txId"]==tx and r["requestFingerprint"]==t["requestFingerprint"],"TX-RETRY-DIVERGENCE","retry produced different receipt or fingerprint",case=cid,attempt=aid)
        if key in first_attempt:self.require(t["status"]=="REPLAYED","TX-RETRY-STATUS","repeat must return original receipt as replay, not re-apply",case=cid,attempt=aid)
        else:
            first_attempt[key]=aid
            self.require(t["status"]==r["status"],"TX-FIRST-ATTEMPT","first attempt status differs from receipt",case=cid,attempt=aid)
    self.require(set(first_attempt)==set(idem),"TX-TRACE-INCOMPLETE","receipt/first-attempt mapping incomplete",case=cid)
    for k in a.keys()|b.keys()|actual.keys():
        self.require(a.get(k,0)+actual[k]==b.get(k,0),"LEDGER-CLOSING","closing state not equal opening plus committed ledger movements",case=cid,account=k[0],resource=k[1],expected=a.get(k,0)+actual[k],actual=b.get(k,0))
    for oid,o in orders.items():
        expected=o["openingOutstanding"]-settlements[oid]
        self.require(expected==o["closingOutstanding"] and expected>=0,"ORDER-CLOSING","obligation erased, over-settled or unexpected debt",case=cid,order=oid,expected=expected,actual=o["closingOutstanding"])
        if o.get("status")=="SETTLED":self.require(o["closingOutstanding"]==0,"ORDER-FALSE-CLOSE","settled flag with unpaid balance",case=cid,order=oid)
        if o.get("status")=="CANCELLED_TRANSPORT":self.warn(o["closingOutstanding"]>0,"ORDER-CANCELLED-TRANSPORT","transport cancelled; check cancellation/debt closure factual reason",case=cid,order=oid)
 def check_outcomes(self):
    """Compare requested material outcome assertions to before/after actual-export states."""
    stats=Counter();seen=set();receipts={}
    for ledger in self.p.get("ledgerCases",[]):
        for tx in ledger.get("receipts",[]):
            receipts[(ledger.get("id"),tx.get("txId"))]=tx
    def readptr(obj,path):
        if not isinstance(path,str) or not path.startswith("/") or path=="/":raise ValueError("absolute nonempty JSON pointer required")
        for k in path[1:].split("/"):
            k=k.replace("~1","/").replace("~0","~")
            if isinstance(obj,list):
                if not k.isdigit():raise ValueError("array pointer not numeric")
                obj=obj[int(k)]
            else:obj=obj[k]
        return obj
    for c in self.p.get("outcomeCases",[]):
        cid=c["id"];self.require(cid not in seen,"OUTCOME-DUP","duplicate outcome case ID",case=cid);seen.add(cid)
        if c.get("status")=="NOT_RUN":stats["NOT_RUN"]+=1;continue
        mode=c.get("mode");self.require(mode in ("ACTUAL_ENGINE","SYNTHETIC_FIXTURE"),"OUTCOME-MODE","unknown outcome provenance",case=cid)
        if mode=="ACTUAL_ENGINE":
            ok,_=verify_evidence(c.get("evidence"),self.root);self.require(ok and c.get("build")==self.p.get("build") and bool(c.get("eventId")) and c.get("choice") in ("A","B","NO_TRIGGER"),"OUTCOME-EVIDENCE","actual choice/run identity or export digest missing",case=cid)
        before=len(self.findings);assertions=c.get("assertions",[])
        self.require(bool(assertions),"OUTCOME-EMPTY","no material state assertions",case=cid)
        t0=c["openingRound"];t1=c["closingRound"]
        self.require(integer(t0) and integer(t1) and t1>=t0,"OUTCOME-ROUND","invalid game-clock interval",case=cid)
        committed=[]
        for fid in c.get("effectReceipts",[]):
            tx=receipts.get((fid.get("ledgerCaseId"),fid.get("txId")))
            ok=tx is not None and tx.get("status")=="COMMITTED"
            self.require(ok,"OUTCOME-RECEIPT","no committed effect receipt",case=cid,receipt=fid)
            if ok:
                eid=fid.get("effectId");committed.append(eid)
                if mode=="ACTUAL_ENGINE":
                    self.require(eid and eid in tx.get("effectIds",[]),"OUTCOME-EFFECT-ID","actual receipt does not record declared effect ID",case=cid,effectId=eid)
                    rt=tx.get("round")
                    self.require(integer(rt) and t0<=rt<=t1 and (c.get("dueRound") is None or rt>=c["dueRound"]),"OUTCOME-RECEIPT-TIME","actual effect receipt game-clock inconsistent with due/observation interval",case=cid,round=rt)
        self.require(len(committed)==len(set(committed)) and None not in committed,"OUTCOME-DELAY-DEDUP","duplicate/missing delayed effect settlement ID",case=cid)
        if c.get("dueRound") is not None:
            due=c["dueRound"];self.require(integer(due),"OUTCOME-DUE","invalid due round",case=cid)
            outcome=c.get("effectStatus")
            if t1<due:self.require(not committed and outcome=="PENDING","OUTCOME-EARLY","delayed effect materialized before due",case=cid)
            elif outcome=="FULFILLED":self.require(bool(committed),"OUTCOME-NO-SETTLEMENT","fulfilled outcome without receipt",case=cid)
            elif outcome in ("BLOCKED","FAILED","EXTENDED"):self.require(not committed and bool(c.get("failureFactId")),"OUTCOME-NO-FAIL-FACT","unfulfilled due event lacks failure/extension fact or created effect",case=cid)
            else:self.add("OUTCOME-DUE-STATUS","BLOCK","due event not accounted for",case=cid)
        for a in assertions:
            op=a["op"];ptr=a["path"]
            try:
                x=readptr(c["before"],ptr);y=readptr(c["after"],ptr)
                if op=="equals":ok=type(y) is type(a["value"]) and y==a["value"]
                elif op=="same":ok=type(x) is type(y) and canonical(x)==canonical(y)
                elif op=="changed":ok=canonical(x)!=canonical(y)
                elif op=="delta":ok=integer(x) and integer(y) and integer(a["value"]) and y-x==a["value"]
                elif op=="increased":ok=integer(x) and integer(y) and y>x
                elif op=="decreased":ok=integer(x) and integer(y) and y<x
                else:raise ValueError("unknown outcome assertion "+str(op))
                self.require(ok,"OUTCOME-ASSERTION","material game state did not satisfy expectation",case=cid,path=ptr,op=op,before=x,after=y,expected=a.get("value"))
            except (KeyError,IndexError,TypeError,ValueError) as ex:self.add("OUTCOME-INPUT","BLOCK",str(ex),case=cid,path=ptr)
        stats[mode+("_ISSUES" if len(self.findings)>before else "_CHECKED")]+=1
    if self.p.get("provenance")=="ACTUAL_ENGINE" and not stats["ACTUAL_ENGINE_CHECKED"]:self.add("OUTCOME-NOT-RUN","BLOCK","No material outcome checks on actual exported state")
    self.sections["outcomes"]=dict(stats)
 def check_gates(self):
    seen=set();out={}
    for t in self.p.get("testReports",[]):
        gate=t["gateId"];self.require(gate in REQUIRED_GATES,"TEST-UNKNOWN","unknown release gate",gate=gate)
        self.require(gate not in seen,"TEST-DUP","duplicate release gate report",gate=gate);seen.add(gate)
        st=t.get("status")
        if st=="PASS":
            if t.get("mode")!="ACTUAL_ENGINE":out[gate]="SYNTHETIC_ONLY";continue
            self.require(t.get("build")==self.p.get("build") and bool(t.get("command")),"TEST-PROVENANCE","test build/command not specified",gate=gate)
            counts=[t.get(k) for k in ("total","passed","failed","skipped","notRun")]
            valid_counts=all(integer(n) and n>=0 for n in counts) and counts[0]>0 and counts[0]==sum(counts[1:]) and counts[1]==counts[0]
            if not self.require(valid_counts,"TEST-COUNT","PASS requires positive completed case count, no failures/skips/not-run",gate=gate):out[gate]="INVALID_COUNTS";continue
            and_files=[verify_evidence(e,self.root)[0] for e in t.get("evidence",[])]
            if not and_files or not all(and_files):
                out[gate]="EVIDENCE_MISSING";self.add("TEST-EVIDENCE","BLOCK","pass report has missing/mismatched evidence file",gate=gate);continue
            if gate=="Q13" and not(t.get("physicalDevice") is True and "ipad" in str(t.get("device","")).lower() and t.get("osVersion")):
                out[gate]="NOT_ACTUAL_IPAD";self.add("TEST-IPAD","BLOCK","desktop emulation or unspecified device cannot count as real iPad",gate=gate);continue
            out[gate]="REPORTED_ACTUAL_PASS_DIGEST_VERIFIED"
        elif st in ("FAIL","NOT_RUN","BLOCKED","PARTIAL"):out[gate]=st
        else:out[gate]="INVALID";self.add("TEST-STATUS","BLOCK","invalid status",gate=gate)
    for gate,name in REQUIRED_GATES.items():
        out.setdefault(gate,"NOT_RUN")
        if out[gate]!="REPORTED_ACTUAL_PASS_DIGEST_VERIFIED":self.add("GATE-"+gate,"BLOCK" if self.p.get("provenance")=="ACTUAL_ENGINE" else "WARN",name,status=out[gate])
    self.sections["releaseGates"]=out
 def check_performance(self):
    rows=self.p.get("performance",[]);stats=[]
    valid_actual=set()
    for r in rows:
        nums=r.get("monthEndMs",[]);mode=r.get("mode");label=r.get("scenario")
        if not nums or not all(type(x) in (int,float) and math.isfinite(x) and x>=0 for x in nums):self.add("PERF-INPUT","BLOCK","invalid month-end timings",scenario=label);continue
        s=sorted(nums);med=s[len(s)//2] if len(s)%2 else (s[len(s)//2-1]+s[len(s)//2])/2
        p95=s[max(0,math.ceil(.95*len(s))-1)]
        stats.append({"scenario":label,"mode":mode,"isolation":r.get("isolation"),"n":len(s),"p50":med,"p95":p95,"max":max(s)})
        if mode=="ACTUAL_ENGINE" and r.get("isolation")=="ISOLATED":
            ok,_=verify_evidence(r.get("evidence"),self.root)
            self.require(ok and r.get("device") and r.get("build")==self.p.get("build") and r.get("seed") is not None and r.get("elapsedGameTurns",0)>=90,"PERF-PROVENANCE","isolated performance evidence/run identity missing",scenario=label)
            self.require(len(s)>=10,"PERF-SAMPLES","insufficient month-end timing samples (<10)",scenario=label)
            self.require(max(s)<=100,"PERF-100MS","isolated month-end exceeds 100ms target",scenario=label,max=max(s))
            if ok:valid_actual.add(str(label))
        elif mode=="ACTUAL_ENGINE" and r.get("isolation")=="CONCURRENT":
            self.warn(max(s)<=100,"PERF-CONTENTION","concurrent max >100ms; record separately, investigate variability",scenario=label,max=max(s))
    if self.p.get("provenance")=="ACTUAL_ENGINE" and not {"1029","1096"}<=valid_actual:self.add("PERF-NOT-RUN","BLOCK","Verified isolated actual performance trace required for both scenarios",observed=sorted(valid_actual))
    self.sections["performance"]=stats
 def check_progress(self):
    p=self.p.get("progress",{});completed=p.get("declaredCompletedTaskIds",[]);cards=p.get("cardReports",[])
    expected={f"T{i:03}" for i in range(1,138)}
    if self.p.get("provenance")=="ACTUAL_ENGINE":
        self.require(p.get("totalOriginalTasks")==137 and bool(p.get("currentCheckpoint")),"PROGRESS-SCOPE","original 137-card scope/current checkpoint missing")
    self.require(len(set(completed))==len(completed) and set(completed)<=expected,"PROGRESS-CARDS","duplicate or non-original task ID in completed list")
    seen=set();verified=set()
    for c in cards:
        cid=c["cardId"];self.require(cid in expected and cid not in seen,"PROGRESS-DUP","unknown/duplicate original task report",card=cid);seen.add(cid)
        if c.get("status")=="PASS" and c.get("mode")=="ACTUAL_ENGINE" and c.get("acceptedBuild"):
            ok,_=verify_evidence(c.get("evidence"),self.root)
            if ok:verified.add(cid)
            else:self.add("PROGRESS-EVIDENCE","BLOCK","card pass evidence missing/wrong digest",card=cid)
    lacking=sorted(set(completed)-verified)
    if self.p.get("provenance")=="ACTUAL_ENGINE":
        self.require(not lacking,"PROGRESS-PASS-EVIDENCE","declared completed cards with no verified acceptance report",cards=lacking)
        self.require(p.get("currentBuild")==self.p.get("build"),"PROGRESS-BUILD","progress snapshot not aligned to current build")
    self.sections["progress"]={"declaredCompleted":len(completed),"declaredOriginalTotal":p.get("totalOriginalTasks",137),"digestVerifiedReportedCardPasses":len(verified&set(completed)),"missingReportedEvidence":lacking,"checkpoint":p.get("currentCheckpoint"),"note":"Digest verification of reports is not independent verification of completed cards. Candidate extensions never counted."}
 def run(self):
    self.require(self.p.get("schema")==SCHEMA,"SCHEMA","unsupported evidence schema")
    self.require(self.p.get("provenance") in ("ACTUAL_ENGINE","SYNTHETIC_FIXTURE"),"PROVENANCE","unknown packet provenance")
    self.require(bool(self.p.get("build")),"BUILD","build ID required")
    for f in (self.check_replay,self.check_ledger,self.check_outcomes,self.check_gates,self.check_performance,self.check_progress):
        try:f()
        except (KeyError,TypeError,ValueError,AttributeError) as ex:self.add("INPUT","BLOCK",f.__name__+": "+str(ex))
    n=Counter(f["severity"] for f in self.findings)
    status="BLOCKED" if n["BLOCK"] else ("SYNTHETIC_FIXTURE_ONLY_REAL_GAME_NOT_RUN" if self.p.get("provenance")=="SYNTHETIC_FIXTURE" else "EXPORTED_EVIDENCE_GATES_PASS_NOT_INDEPENDENT_PLAYTEST")
    return {"build":self.p.get("build"),"status":status,"counts":dict(n),"sections":self.sections,"findings":self.findings,
            "limitations":"Only checks supplied export consistency, evidence hashes and reported coverage; cannot authenticate gameplay provenance or prove export complete. Actual source and real iPad not run by Dot."}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("packet");p.add_argument("--evidence-root",default=".");p.add_argument("--out")
    args=p.parse_args()
    try:r=Auditor(load(args.packet),pathlib.Path(args.evidence_root)).run()
    except (OSError,ValueError,TypeError) as e:r={"status":"BLOCKED","findings":[{"severity":"BLOCK","risk":"INPUT","message":str(e)}]}
    msg=json.dumps(r,ensure_ascii=False,indent=2)
    if args.out:pathlib.Path(args.out).write_text(msg+"\n",encoding="utf-8")
    print(msg)
    return 2 if r["status"]=="BLOCKED" else 0
if __name__=="__main__":sys.exit(main())
