#!/usr/bin/env python3
import argparse, collections, csv, json, hashlib, re
from pathlib import Path
p=argparse.ArgumentParser(description="只读官方客户端国服镜像的标题字段；不拷贝剧情文本")
p.add_argument("lore_dir",type=Path)
p.add_argument("--out",type=Path,default=Path(__file__).parent)
a=p.parse_args()
story=json.loads((a.lore_dir/"story_review_table.json").read_text(encoding="utf-8"))
rogue=json.loads((a.lore_dir/"roguelike_topic_table.json").read_text(encoding="utf-8"))
out=[]
for i,line in enumerate((Path(__file__).parent/"selected_anchors.psv").read_text(encoding="utf-8").splitlines(),1):
    group,code,country,theme=line.split("|")
    if group.startswith("rogue_"):
        section=rogue["topics"][group]["name"]
        st=rogue["details"][group]["stages"][code]
        assert st["id"] == code
        title=st["name"].strip()
        mode="集成战略实装关卡" 
        meta_key=f"details.{group}.stages.{code}.name"
        internal=code
        table="roguelike_topic_table.json"
        limits="原名来自集成战略关卡表；只借题意，不把可能性/模拟故事当真实历史"
    else:
        sg=story[group]
        section=sg["name"]
        matches=[st for st in sg["infoUnlockDatas"] if st.get("storyCode")==code and st.get("storyName")]
        assert matches, (group,code)
        titles=set(x["storyName"].strip() for x in matches)
        assert len(titles)==1,(group,code,titles)
        title=titles.pop()
        internal=matches[0]["storyId"]
        tags={m.get("avgTag") for m in matches}
        mode="剧情回忆关卡题名"
        if re.fullmatch(r"[A-Z]+-ST-?\d+",code) or (tags=={"幕间"}):
            mode="剧情回忆幕间/纯剧情题名"
        table="story_review_table.json"
        meta_key=f"{group}.infoUnlockDatas[storyCode={code}].storyName"
        limits="名称与剧情章/活动经元数据核对；新事件仅借标题或主题，不复述原作剧情；触发年代必须独立校验"
    out.append(dict(anchorId=f"LST{i:03}",title=title,kind=mode,sourceSection=section,sourceCode=code,sourceGroup=group,sourceRecord=internal,sourceTable=table,sourceKey=meta_key,countryCandidate=country,originalDesignTheme=theme,historicalRestriction=limits,designStatus="title_verified_design_proposal_not_implemented"))
assert len(out)==120 and len({x["title"] for x in out})==120
assert len({(x["sourceGroup"],x["sourceCode"]) for x in out})==120
a.out.mkdir(exist_ok=True,parents=True)
(a.out/"stage_title_anchors.json").write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
with (a.out/"stage_title_anchors.tsv").open("w",encoding="utf-8",newline="") as f:
    writer=csv.DictWriter(f,fieldnames=out[0].keys(),delimiter="\t");writer.writeheader();writer.writerows(out)
stats={"selected":len(out),"kindCount":dict(collections.Counter(x["kind"] for x in out)),"modeCount":dict(collections.Counter(x["sourceGroup"] for x in out if x["sourceGroup"].startswith("rogue_"))),"sourceStoryGroups":len({x["sourceGroup"] for x in out if not x["sourceGroup"].startswith("rogue_")}),"inputStoryGroups":len(story),"inputStorySceneRows":sum(len(g["infoUnlockDatas"]) for g in story.values()),"inputRogueStages":{k:len(v["stages"]) for k,v in rogue["details"].items()},"sha256":{k: hashlib.sha256((a.lore_dir/k).read_bytes()).hexdigest() for k in ("story_review_table.json","roguelike_topic_table.json")},"version":(a.lore_dir/"data_version.txt").read_text().strip()}
(a.out/"validation.json").write_text(json.dumps(stats,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps(stats,ensure_ascii=False,indent=2))
