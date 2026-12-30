"""Create once on the T023 build, then re-import both files without overwriting."""
from pathlib import Path
import json,sys
make='--create' in sys.argv
sys.argv=['playtest.py','golden']
from playtest import p,run,click,get,ok,turns,transfer,relocation,freight,layer,search,save,change_map

# Loading the full offline bundle can take longer than an individual UI action.
# Keep Playwright's shorter interaction timeout and all replay assertions intact.
p.set_default_navigation_timeout(20000)
folder=Path('golden/T023')
folder.mkdir(exist_ok=True,parents=True)
cases=[(1029,'LEI','林茨','terrain',5),(1096,'URS','圣骏堡','ore',3)]
def load_snapshot():
    return p.evaluate("""()=>{
      const key=JSON.parse(localStorage.getItem('earth-and-crown:v7:save:index'))[0].key
      return JSON.parse(localStorage.getItem(key))
    }""")
if make:
    for year,actor,site,cover,turn in cases:
        path=folder/f'{year}-{actor}.json'
        if path.exists():raise RuntimeError('黄金存档已存在')
        run('golden')
        if year==1096:change_map(year)
        click('#new-game');p.select_option('#actor',actor)
        click('#seed-details summary');p.fill('#scenario-seed',str(year))
        click('#begin');search(site);freight()
        if year==1029:
            relocation('L2');p.fill('#people','85');click('[data-action=Move]')
        else:
            click('#transfer summary');p.select_option('#mode','rail');transfer('URS01','URS05',3)
        turns(turn-1)
        click('#freight-close');layer(cover,False)
        p.mouse.move(760,355);p.mouse.down();p.mouse.move(820,385);p.mouse.up()
        save()
        data=load_snapshot()
        assert data['turn']==turn and data['seed']==year and data['actor']==actor
        with path.open('x',encoding='utf-8') as f:json.dump(data,f,ensure_ascii=False,indent=2)
run('golden')
for year,actor,site,cover,turn in cases*2:
    path=folder/f'{year}-{actor}.json'
    original=json.loads(path.read_text(encoding='utf-8'))
    click('#files');p.set_input_files('#import',path)
    p.wait_for_selector('#saves',state='hidden')
    assert get('#city')==site and '第 '+str(turn)+' 回合' in get('#turn-info')
    click('#layers')
    if not p.is_visible('#geography'):click('#layer-panel summary')
    assert ('95,582' if year==1029 else '273,881') in get('#geography'),(year,get('#geography'))
    assert p.input_value('#cover')==cover and not p.is_checked('#boundaries')
    click('#layer-panel form button')
    save()
    restored=load_snapshot()
    assert original['camera']==restored['camera'] and original['campaignId']==restored['campaignId']
    freight()
    if year==1029:
        relocation('L2')
        assert '4 / 46' in get('#move-plan')
        turns(1);assert '6 / 46' in get('#move-plan')
    else:
        assert '待卸车' in get('#dispatches')
        turns(1);click('[data-action=Receive]');assert '累计签收 3' in get('#freight-summary')
    click('#freight-close')
    assert json.loads(path.read_text(encoding='utf-8'))==original
ok('T023 golden x 4')
