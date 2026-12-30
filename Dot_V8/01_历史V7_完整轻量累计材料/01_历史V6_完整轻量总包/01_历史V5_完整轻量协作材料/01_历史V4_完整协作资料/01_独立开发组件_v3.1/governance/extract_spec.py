import sys,json,zipfile
if len(sys.argv)!=3: raise SystemExit("usage: python extract_spec.py V7.zip fixture.json")
files={"tech":"06_军事与科研数据库/tech.json","starts":"04_国家与城市数据库/starts.json","items":"05_经济工业与建筑数据库/items.json",**{x:"07_政治外交与国策数据库/"+x+".json" for x in ("policies","focus","diplomacy","relations")}}
with zipfile.ZipFile(sys.argv[1]) as z:
 data={k:json.loads(z.read(next(n for n in z.namelist() if n.endswith("/"+path)))) for k,path in files.items()}
with open(sys.argv[2],"w",encoding="utf-8") as f:json.dump(data,f,ensure_ascii=False)
