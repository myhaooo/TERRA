#!/usr/bin/env python3
"""Extract only read-only fixture inputs into a temporary directory, run Node test."""
import argparse, pathlib, subprocess, tempfile, zipfile
parser=argparse.ArgumentParser()
parser.add_argument("source",help="Original Earth and Crown V7 ZIP or extracted data directory")
source=pathlib.Path(parser.parse_args().source)
files=["identities.json"]+[f"{map_id}/{suffix}" for map_id in (1029,1096) for suffix in ("grid.json","places.json","routes.json","resources.json")]
with tempfile.TemporaryDirectory(prefix="earth-crown-map-") as temp:
    out=pathlib.Path(temp)
    if source.is_file():
        with zipfile.ZipFile(source) as z:
            for f in files:
                matches=[n for n in z.namelist() if n.endswith("/"+f) and "/02_" in n]
                if len(matches)!=1: raise SystemExit(f"Can't identify {f}")
                dest=out/f; dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(z.read(matches[0]))
    else:
        for f in files:
            matches=[p for p in source.rglob(pathlib.Path(f).name) if p.as_posix().endswith("/"+f) and ("/02_" in p.as_posix() or source.name.startswith("02_"))]
            if len(matches)!=1: raise SystemExit(f"Can't identify {f}")
            dest=out/f;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(matches[0].read_bytes())
    raise SystemExit(subprocess.run(["node","--test",str(pathlib.Path(__file__).resolve().with_name("map_transport.test.mjs"))],env={**__import__("os").environ,"V7_MAP_FIXTURE":str(out)}).returncode)
