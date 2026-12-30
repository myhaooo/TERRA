#!/usr/bin/env python3
"""Read source ZIP or extracted tree; never modify source."""
import hashlib,json,re,sys,zipfile
from pathlib import Path
source=Path(sys.argv[1]); out=Path(sys.argv[2])
paths={"events":("08","events.json"),"vectors":("09","choice_vectors.json"),"predicates":("08","predicates.json"),"commands":("09","event_commands.json"),"operations":("09","operation_index.json"),"stats":("09","stat_registry.json")}
z=zipfile.ZipFile(source) if source.is_file() else None
names=z.namelist() if z else [p.relative_to(source).as_posix() for p in source.rglob("*") if p.is_file()]
def read(prefix,rel):
    matches=[n for n in names if n.endswith("/"+rel) and any(p.startswith(prefix) for p in n.split("/")[:-1])]
    if len(matches)!=1: raise ValueError((prefix,rel,matches))
    return z.read(matches[0]) if z else (source/matches[0]).read_bytes()
data={}; hashes={}
for name,(prefix,rel) in paths.items():
    raw=read(prefix,rel); hashes[rel]=hashlib.sha256(raw).hexdigest();data[name]=json.loads(raw)
cards={}
for i in range(54,79):
    card=f"T{i:03d}"; raw=read("10",f"tasks/{card}.md")
    line=next(l for l in raw.decode().splitlines() if "仅查" in l)
    keys=re.findall(r"[A-Za-z][A-Za-z0-9]+",line.split("仅查")[1].split("。")[0])
    cards[card]=keys
assert sorted(k for ks in cards.values() for k in ks)==sorted(data["commands"])
data["cards"]=cards
out.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf8")
print(json.dumps({"source_sha256":hashes,"events":len(data["events"]),"choices":len(data["vectors"]),"commands":len(data["commands"]),"cards":cards},ensure_ascii=False,indent=2))
