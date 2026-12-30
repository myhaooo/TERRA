#!/usr/bin/env python3
"""Show the matching paths only; never changes the game."""
import sys
if len(sys.argv)!=2:raise SystemExit("python route_master.py T086")
n=int(sys.argv[1].upper().lstrip("T"))
if not 1<=n<=137:raise SystemExit("card must be T001–T137")
print("先读根目录最新入口，以及真实工程 PROGRESS.md 和原V7当前卡。旧进度仅历史参考。")
if n<=55:
 print("01_历史V4_完整协作资料/route_card.py")
elif n<=78:
 print(f"python 03_后82卡质量与降耗/route_remaining.py <原V7 ZIP或解压根目录> T{n:03}")
 print("03_后82卡质量与降耗/02_跨系统验收.txt（只选对应范围）")
elif n<=98:
 print(f"python 03_后82卡质量与降耗/route_remaining.py <原V7 ZIP或解压根目录> T{n:03}")
 print("03_后82卡质量与降耗/02_跨系统验收.txt（事件及历史相关）")
 if n==86:print("根目录最新入口：A24乙案工业奖励、运输欠单结清路径。先修原机制。")
elif n<=117:
 c=["URS","KAZ","VIC","LEI","YEN","HIG","KZD","SIR","LAT","IBR","RIM","SAR","MIN","SIE","BOL","COL","KJE","SAM","GAU"][n-99]
 print(f"本国 {c}。先原V7国别卡及旧数据。")
 print(f"python 03_后82卡质量与降耗/country/show_country.py {c}")
 print(f"python 04_报刊舆论与172新增事件/select_expansion.py {c}")
 print(f"02_人物与质量_T055历史补充/人物候选.tsv（仅筛 {c}）")
elif n<=123:
 print("03_后82卡质量与降耗/02_跨系统验收.txt（治理、AI、UI）")
 print("04_报刊舆论与172新增事件/press/报刊国内舆论设计.txt")
elif n<=126:
 print("03_后82卡质量与降耗/03_长周期平衡.txt")
else:
 print("01_历史V4_完整协作资料/01_独立开发组件_v3.1/card_route.py")
 print("03_后82卡质量与降耗/02_跨系统验收.txt")
 if n>=134:print("04_报刊舆论与172新增事件/press/报刊国内舆论设计.txt（真实接口就绪才接入）")
print("所有新增候选待真实接口核验。当前授权范围内逐卡完成。")
