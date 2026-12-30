#!/usr/bin/env python3
"""Verify a Codex delivery archive without extracting; old bundles without manifest remain incomplete."""
import argparse, hashlib, json, pathlib, stat, sys, zipfile

ROLES={"SOURCE","PROGRESS","TESTS","SAVES","ROLLBACK","RUN_GUIDE","TEST_EVIDENCE"}
def verify(path):
    problems=[];stats={}
    with zipfile.ZipFile(path) as z:
        infos=[x for x in z.infolist() if not x.is_dir()];names=[x.filename for x in infos]
        nameset=set(names)
        if len(names)!=len(nameset):problems.append("duplicate ZIP member names")
        for info in infos:
            n=info.filename
            if stat.S_ISLNK(info.external_attr >> 16):problems.append("symlink member not permitted: "+n)
            p=pathlib.PurePosixPath(n)
            if p.is_absolute() or ".." in p.parts or "\\" in n or (p.parts and ":" in p.parts[0]):problems.append("unsafe path: "+n)
        if sum(i.file_size for i in infos)>2*1024**3:problems.append("uncompressed size exceeds 2 GiB safety limit; inspect in authorized environment")
        if problems:return {"status":"BLOCKED","problems":problems}
        mname="delivery_manifest.json"
        if mname not in nameset:return {"status":"INCOMPLETE_MANIFEST","problems":["no top-level delivery_manifest.json; cannot verify expected source/test/rollback set"]}
        def strict_pairs(items):
            out={}
            for key,value in items:
                if key in out:raise ValueError("duplicate manifest key: "+key)
                out[key]=value
            return out
        manifest=json.loads(z.read(mname),object_pairs_hook=strict_pairs);rows=manifest.get("members",[]);roles=set();seen=set()
        if not manifest.get("build") or not manifest.get("taskCheckpoint"):problems.append("manifest lacks build/task checkpoint")
        for r in rows:
            n=r["path"];roles.add(r["role"])
            if n in seen or n==mname:problems.append("duplicated or self-referential manifest path "+n);continue
            seen.add(n)
            if n not in nameset:problems.append("missing listed file "+n);continue
            zi=z.getinfo(n)
            if r.get("bytes")!=zi.file_size:problems.append("size mismatch "+n)
            h=hashlib.sha256()
            with z.open(n) as f:
                for block in iter(lambda:f.read(1024*1024),b""):h.update(block)
            if h.hexdigest()!=r.get("sha256"):problems.append("SHA256 mismatch "+n)
        if nameset-{mname}!=seen:problems.append("archive includes unlisted files or missing entries")
        if ROLES-roles:problems.append("missing required roles: "+",".join(sorted(ROLES-roles)))
        if roles-ROLES-{"ASSET","DOCUMENT","DATA"}:problems.append("unknown member role")
        stats={"members":len(infos),"build":manifest.get("build"),"taskCheckpoint":manifest.get("taskCheckpoint"),"roles":sorted(roles)}
    return {"status":"BLOCKED" if problems else "ARCHIVE_INTEGRITY_PASS_RESTORE_NOT_RUN","problems":problems,"statistics":stats,"limitations":"Archive digest/role check only; actual clean restore, source test run and save import need real engine."}
if __name__=="__main__":
 p=argparse.ArgumentParser(description=__doc__);p.add_argument("zip");a=p.parse_args()
 try:r=verify(a.zip)
 except (OSError,zipfile.BadZipFile,KeyError,TypeError,ValueError) as e:r={"status":"BLOCKED","problems":[str(e)]}
 print(json.dumps(r,ensure_ascii=False,indent=2));sys.exit(0 if r["status"].startswith("ARCHIVE_INTEGRITY_PASS") else 2)
