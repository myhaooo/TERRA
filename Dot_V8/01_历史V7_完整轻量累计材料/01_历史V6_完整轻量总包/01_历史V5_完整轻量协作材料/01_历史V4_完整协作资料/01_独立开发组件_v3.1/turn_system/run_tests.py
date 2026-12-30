"""Read only two V7 spec records; transient fixture, no package extraction."""
import json, pathlib, subprocess, sys, tempfile, zipfile

def main():
    if len(sys.argv)!=2:
        raise SystemExit("usage: python run_tests.py path/to/V7.zip")
    with zipfile.ZipFile(sys.argv[1]) as z:
        out={}
        for suffix in ("constants.json", "sample_transaction.json"):
            hits=[n for n in z.namelist() if n.endswith("/09_技术设计与接口规范/"+suffix)]
            if len(hits)!=1: raise ValueError("missing/duplicate V7 input: "+suffix)
            out[suffix]=json.loads(z.read(hits[0]).decode("utf-8-sig"))
    with tempfile.TemporaryDirectory(prefix="v7_turn_") as tmp:
        p=pathlib.Path(tmp)/"fixture.json";p.write_text(json.dumps(out),encoding="utf-8")
        subprocess.run(["node","--test",str(pathlib.Path(__file__).with_name("turn_system.test.mjs"))],env={**__import__("os").environ,"V7_TURN_FIXTURE":str(p)},check=True)
if __name__=="__main__":main()
