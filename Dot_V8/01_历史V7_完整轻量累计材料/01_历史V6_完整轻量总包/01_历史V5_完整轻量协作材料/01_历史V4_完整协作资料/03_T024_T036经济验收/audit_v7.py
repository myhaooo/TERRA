#!/usr/bin/env python3
"""Read-only V7 data audit, not runtime acceptance. Python standard library."""
import argparse, collections, hashlib, json, zipfile
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path

def audit(source):
    report = {"source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
              "status": "source_data_only", "maps": [], "opening_checks": [],
              "special_rights": [], "nonresident_place_counts": [], "numeric_oracles": {}}
    with zipfile.ZipFile(source) as z:
        def get(name, scope):
            matches = [x for x in z.namelist() if x.endswith("/"+name) and scope in x]
            if len(matches)!=1: raise ValueError((name,scope,matches))
            return json.loads(z.read(matches[0]))
        starts=get("starts.json","/04_")
        forces=get("starting_forces.json","/06_")
        recipes=get("recipes.json","/05_")
        buildings=get("buildings.json","/05_")
        keys=("farm","extract","factory","build","trade","military","free")
        for year, expected_n in ((1029,360),(1096,509)):
            cities=get(f"cities_{year}.json","/04_")
            places=get("places.json",f"/{year}/")
            cs={c["id"]:c for c in cities}; ps={p["id"]:p for p in places}
            assert len(cs)==len(cities)==expected_n
            assert len(ps)==len(places)
            assert all(c["isCity"] is True and c["id"] in ps for c in cities)
            for c in cities:
                assert c["available"] == c["population"]*42//100, (year,c["id"],"labor")
                assert set(c["workforce"]) == set(keys), (year,c["id"],"keys")
                assert sum(c["workforce"].values()) == c["available"], (year,c["id"],"slots")
                assert all(isinstance(v,int) and v>=0 for k in ("workforce","storage","buildings") for v in c[k].values())
                r=c["rights"]
                if r["legal"]!=c["region"] or r["admin"]!=c["region"] or r["occupier"] is not None:
                    report["special_rights"].append({k:c[k] for k in ("id","name","region","rights","population","available","storage")}|{"map":year})
            report["maps"].append({"map":year,"cities":len(cities),"places":len(places),"workforce_formula_match":len(cities)})
            for s in [x for x in starts if x["map"]==year]:
                group=[c for c in cities if c["region"]==s["id"]]
                for target, field in (("workforce","workforce"),("stocks","storage"),("buildings","buildings")):
                    total=collections.Counter()
                    for c in group: total.update(c[field])
                    assert dict(total)==s[target], (year,s["id"],target)
                assert (len(group),sum(c["population"] for c in group),sum(c["available"] for c in group))==(s["cityCount"],s["population"],s["workers"])
                assert sum(D(str(c["incomeBase"])) for c in group)==D(str(s["taxBase"]))
                report["opening_checks"].append({"map":year,"id":s["id"],"name":s["name"],"cities":s["cityCount"],"population":s["population"],"workers":s["workers"],"tax_base":s["taxBase"],"match":True})
            # Only counts of fictional records with a non-residential site; no combat or equipment modeling.
            for f in [x for x in forces if x["map"]==year]:
                absent=[g for g in f["groups"] if g["at"] not in cs]
                assert all(g["at"] in ps and not ps[g["at"]]["isCity"] and "population" not in ps[g["at"]] for g in absent)
                if absent: report["nonresident_place_counts"].append({"map":year,"nation":f["nation"],"count":len(absent)})
        assert len(report["opening_checks"])==22
        assert len(report["special_rights"])==5 and sum(x["population"] for x in report["special_rights"])==824000
        assert sum(r["count"] for r in report["nonresident_place_counts"])==5
        assert len(recipes)==9
        chosen={r["id"]:r for r in recipes if r["id"] in ("REC03","REC04","REC05","REC06","REC09")}
        selected={r["id"]:r for r in buildings if r["id"] in ("CIV","DEPOT","CLINIC","FARM","IRON","FILTER","BLOCK","TOWN","ROAD","RAIL","STATION")}
        report["civilian_reference_recipes"]=chosen
        report["reference_buildings"]=selected
        assert chosen["REC03"]["input"]=={"iron":3,"energy":1} and chosen["REC03"]["output"]=={"steel":2}
        assert chosen["REC04"]["input"]=={"ore":2} and chosen["REC04"]["output"]=={"energy":6}
        # Numerical oracles derived independently from written V7 economic formula.
        q=lambda x: x.quantize(D("0.01"), rounding=ROUND_HALF_UP)
        target=D(7)*D(22)/D(14); price=q(D(7)*D(".7")+target*D(".3"))
        value=q(price*3); haul=q(D(".15")*5*6); tariff=q(value*D(".06")); escrow=value+haul+tariff
        assert (target,price,haul,tariff,escrow)==(D(11),D("8.20"),D("4.50"),D("1.48"),D("30.58"))
        report["numeric_oracles"]["E02"]={k:str(v) for k,v in dict(target=target,price=price,value=value,haul=haul,tariff=tariff,escrow=escrow).items()}
        report["numeric_oracles"]["growth_baseline"]={"population":10000,"stability":50,"market":3,"food_shortage":0,"infection":0,"exact_month_1":"7.5","integer_month_1":7,"residual_month_1":"0.5"}
        report["numeric_oracles"]["depot_level_1"]={"capacity_weight":180}
    return report

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("zip",type=Path);p.add_argument("--output",type=Path);a=p.parse_args()
    r=audit(a.zip)
    if a.output:
        a.output.write_text(json.dumps(r,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("SOURCE DATA ONLY")
    print("Cities and workforce:",sum(m["cities"] for m in r["maps"]),"all match")
    print("Openings:",len(r["opening_checks"]),"all match")
    print("Special rights:",len(r["special_rights"]),"population",sum(x["population"] for x in r["special_rights"]))
    print("Nonresident fictional groups:",sum(x["count"] for x in r["nonresident_place_counts"]))
    print("E02:",r["numeric_oracles"]["E02"])
    print("No game runtime tested.")
