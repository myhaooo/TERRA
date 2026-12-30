"""T036 real browser saves. Creation is explicit and refuses to overwrite archived files."""
from pathlib import Path
import sys,json,time,statistics
create='--create' in sys.argv
sys.argv=['playtest.py','economic-golden']
from playtest import p,run,click,get,change_map,save,economic,close_books,plan,errors,browser,server
folder=Path('golden/T036')
folder.mkdir(parents=True,exist_ok=True)
def read_save():
    return p.evaluate("""()=>{
        const key=JSON.parse(localStorage.getItem('earth-and-crown:v7:save:index'))[0].key
        return JSON.parse(localStorage.getItem(key))
    }""")
def launch(year,actor,city,seed):
    run('economic-golden')
    if year==1096:change_map(year)
    click('#new-game');p.select_option('#actor',actor)
    if not p.is_visible('#scenario-seed'):click('#seed-details summary')
    p.fill('#scenario-seed',str(seed))
    click('#begin')
    if actor=='GAU':
        economic('build',city);plan(['REC01','REC04']);p.select_option('#building','DEPOT')
        click('#construct');assert '施工' in get('#econ-note')
    else:
        economic('trade',city);click('#import-TR08');click('#ShipImportI1')
        assert '在途' in get('#econ-body')
    for _ in range(5):click('#books-next')
    close_books();save()
def restore(path):
    run('economic-golden')
    click('#files');p.set_input_files('#import',path);p.wait_for_selector('#saves',state='hidden')
def check(actor,city):
    assert '第 6 回合' in get('#turn-info')
    p.tap('#economy-open')
    p.select_option('#book-city',city)
    p.select_option('#econ-mode','budget')
    p.tap('#books-next')
    assert '第 7 回合' in get('#book-top') and '实控' in get('#econ-body')
    result=[get('#book-top'),get('#econ-body')]
    assert p.eval_on_selector('#books','d=>d.scrollWidth<=d.clientWidth+1')
    p.select_option('#econ-mode','build' if actor=='GAU' else 'trade')
    if actor=='GAU':
        assert '工时 8 / 12' in get('#econ-body'),get('#econ-body')
        for _ in range(6):click('#books-next')
        assert '已完工' in get('#econ-body')
    else:
        for _ in range(2):click('#books-next')
        click('#ReceiveImportI1')
        assert '已签收' in get('#econ-body')
    return result+[get('#book-top'),get('#econ-body')]
for year,actor,city,seed in [(1029,'GAU','G4',1029),(1096,'YEN','YEN63',1096)]:
    path=folder/f'{year}-{actor}.json'
    if create:
        if path.exists():raise ValueError(str(path)+' exists')
        launch(year,actor,city,seed)
        data=read_save()
        assert [data[k] for k in ['turn','map','actor','seed']]==[6,year,actor,seed]
        with path.open('x',encoding='utf-8') as f:json.dump(data,f,ensure_ascii=False,indent=2)
    original=path.read_bytes()
    p.set_viewport_size({'width':1024,'height':768})
    restore(path);expected=check(actor,city)
    p.set_viewport_size({'width':390,'height':844})
    restore(path);assert expected==check(actor,city)
    assert path.read_bytes()==original and not errors,errors
    print(year,actor,'touch 1024x768 and 390x844',expected[0],expected[2],flush=True)
    p.set_viewport_size({'width':1280,'height':800})
browser.close();server.shutdown()
