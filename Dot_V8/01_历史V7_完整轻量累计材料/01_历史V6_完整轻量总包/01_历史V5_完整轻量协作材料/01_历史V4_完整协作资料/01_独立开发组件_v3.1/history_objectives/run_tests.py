"""Load only relevant V7 authority files into a temporary test fixture."""
import json, os, pathlib, subprocess, sys, tempfile, zipfile
if len(sys.argv)!=2:
    raise SystemExit("usage: python run_tests.py path/to/V7.zip")
paths={"timeline":"01_世界观与原著考据/timeline.json","eras":"02_地图与地理数据/eras.json","layers":"02_地图与地理数据/layers.json","identities":"02_地图与地理数据/identities.json","grid":"02_地图与地理数据/1096/grid.json","objectives":"09_技术设计与接口规范/objectives.json","events":"08_国家事件与游戏文本/events.json"}
data={}
with zipfile.ZipFile(sys.argv[1]) as z:
    for name,path in paths.items():
        matches=[n for n in z.namelist() if n.endswith("/"+path)]
        if len(matches)!=1: raise ValueError("missing or duplicate V7 input "+path)
        obj=json.loads(z.read(matches[0]).decode("utf-8-sig"))
        if name=="events": obj=[x for x in obj if x["id"] in ("B09","D11")]
        elif name=="grid": obj=obj["rows"]
        data[name]=obj
with tempfile.TemporaryDirectory(prefix="v7_history_") as tmp:
    p=pathlib.Path(tmp)/"fixture.json"; p.write_text(json.dumps(data),encoding="utf-8")
    subprocess.run(["node","--test",str(pathlib.Path(__file__).with_name("history_objectives.test.mjs"))],env={**os.environ,"V7_HISTORY_FIXTURE":str(p)},check=True)
