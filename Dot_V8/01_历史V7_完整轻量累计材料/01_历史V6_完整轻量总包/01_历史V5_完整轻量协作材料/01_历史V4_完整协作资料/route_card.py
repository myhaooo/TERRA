import argparse,json,pathlib
p=argparse.ArgumentParser();p.add_argument("card");a=p.parse_args();n=int(a.card.upper().removeprefix("T"));assert 1<=n<=137
r=pathlib.Path(__file__).resolve().parent
row=next(i for i in json.loads((r/"01_独立开发组件_v3.1/card_index.json").read_text()) if i["card"]==f"T{n:03}")
print(row["title"],"——读取当前工程 PROGRESS.md 和对应 V7 卡")
if 37<=n<=44:
 print("P0验收:",next((r/"04_T037_T044科研政治外交验收").glob(f"T{n:03}_*.md")).relative_to(r))
 print("可复用独立参考: 01_独立开发组件_v3.1/governance/README.md")
elif 24<=n<=36:
 print(f"按卡提取: cd 03_T024_T036经济验收 && python -B select_cases.py T{n:03} --priority P0")
elif row["module"]:print("可复用模块: 01_独立开发组件_v3.1/"+row["module"]+"/README.md")
else:print("按原V7和实际工程开展；无特定独立模块")
if n in range(20,24):print("行城增强待办（不重开已过卡）: 06_原著与迁城/规模模型与审核/README.md")
print("仅查当前卡所需资料。不要加载全包，用户最新授权和实际进度优先。")
