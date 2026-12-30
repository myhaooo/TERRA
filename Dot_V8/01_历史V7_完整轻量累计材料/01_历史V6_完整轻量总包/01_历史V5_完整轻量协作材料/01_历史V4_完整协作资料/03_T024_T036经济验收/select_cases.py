#!/usr/bin/env python3
"""Select only the requested acceptance cases; no game imports or writes."""
import argparse, json, re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument("cards",nargs="*",help="T026 or 26 etc. Empty means all.")
p.add_argument("--priority",choices=["P0","P1","P2"])
p.add_argument("--json",action="store_true")
a=p.parse_args()
cards={int(x.upper().removeprefix("T")) for x in a.cards}
if not cards.issubset(set(range(24,37))):p.error("Only T024–T036 are included")
cases=[]
pattern=re.compile(r"^\| (\d\d-\d\d) (P[012]) \| (.*?) \| (.*?) \|$")
for line in Path(__file__).with_name("01_经济联动验收矩阵.md").read_text(encoding="utf-8").splitlines():
    m=pattern.match(line)
    if not m:continue
    cid,priority,action,expected=m.groups();card=int(cid.split('-')[0])
    if (not cards or card in cards) and (not a.priority or priority==a.priority):
        cases.append(dict(id=cid,card=f"T{card:03}",priority=priority,action=action,expected=expected,status="NOT_RUN"))
if a.json: print(json.dumps(cases,ensure_ascii=False,indent=2))
else:
    for c in cases:print(f"{c['id']} {c['priority']}｜{c['action']}\n预期：{c['expected']}")
    print(f"{len(cases)} cases; prepared only, not run.")
