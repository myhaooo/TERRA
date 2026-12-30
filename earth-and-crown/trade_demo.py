"""Export the approved-permits demonstration as a separate offline test campaign."""
from pathlib import Path
import tempfile,shutil,subprocess,json,sys
proof=Path('golden/T036')
config=json.loads((proof/'TR04.json').read_text())
journal=(proof/'diagnostic-journal.json').read_text()
with tempfile.TemporaryDirectory() as tmp:
    work=Path(tmp)
    for f in Path('.').iterdir():
        if f.is_file():shutil.copy(f,work/f)
    for folder in ['content','vendor']:shutil.copytree(folder,work/folder)
    (work/'node_modules').symlink_to(Path('node_modules').resolve())
    data=work/'content/v7/traffic.json'
    traffic=json.loads(data.read_text())
    traffic['1096']['changes'].append(config['closure'])
    traffic['1096']['permits'].extend(config['permits'])
    data.write_text(json.dumps(traffic))
    for name in ['saves.ts','stock-panel.ts']:
        path=work/name
        path.write_text(path.read_text().replace('earth-and-crown:v7:', 'earth-and-crown:tr04-demo:'))
    index=work/'index.html'
    index.write_text(index.read_text().replace('泰拉：帝国时代<small>TERRA · IMPERIAL ERA','泰拉：帝国时代<small>矿石贸易演示 · 独立授权副本'))
    entry=work/'main.ts'
    initial="install(Object.freeze({...openings[0],actor:source[1029].countries[0].id,seed:0}))"
    assert initial in entry.read_text()
    entry.write_text(entry.read_text().replace(initial,''))
    with open(entry,'a') as main:
        main.write("""
import {createOrders as restoreDemonstration} from './warehouse.mjs'
const demo = """+journal+"""
const demoScenario=Object.freeze({...openings[1],actor:'COL',seed:36})
install(demoScenario,true,restoreDemonstration(demoScenario,demo.gameId,demo))
show(cityAt(1096,'COL59')!,true)
document.getElementById('economy-open')!.click()
const demoMode=el('econ-mode') as HTMLSelectElement
demoMode.value='trade'
demoMode.dispatchEvent(new Event('change'))
const guide=document.createElement('p')
guide.style.cssText='background:#ebddbc;padding:9px;font-size:14px;line-height:1.55'
guide.textContent='授权演示 · 西雅图。51–54 回合封路。第 55 回合在勘址与建设升级民用工厂。全部到站后在贸易与托管签收。第 85 回合查看财政与债券。'
el('books').insertBefore(guide,el('book-top'))
""")
    for cmd in [['node_modules/.bin/vite','build'],['node','offline.mjs'],[sys.executable,'playtest.py','T036-demo']]:
        subprocess.run(cmd,cwd=work,check=True)
    shutil.copy(work/'dist/大地与冠冕.html','dist/矿石贸易演示.html')
