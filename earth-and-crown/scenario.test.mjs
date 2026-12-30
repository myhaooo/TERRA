import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createServer} from 'vite'

test('V7 scenario choices, epochs and immutable previews', async t => {
  const server=await createServer({server:{middlewareMode:true,hmr:false,watch:null},configFile:false})
  t.after(()=>server.close())
  const {loadScenario,openings}=await server.ssrLoadModule('/scenario.ts')
  const read=path=>JSON.parse(readFileSync(path,'utf8'))
  const data=read('atlas.json')
  const pack='../大地与冠冕_开发预备包/'
  const dates=read(pack+'09_技术设计与接口规范/constants.json')
  const starts=read(pack+'04_国家与城市数据库/starts.json')
  const polities=read(pack+'04_国家与城市数据库/polities.json')
  assert.deepEqual(openings.map(o=>o.epoch),[dates.warEpoch,dates.worldEpoch])
  for(const {map,epoch} of openings){
    const countries=data[map].countries
    assert.equal(countries.length,map===1029?4:18)
    const ids=countries.map(n=>n.id).sort()
    assert.deepEqual(ids,polities.filter(n=>n.era.includes(epoch[0])).map(n=>n.id).sort())
    const rows=starts.filter(n=>n.map===map)
    assert.deepEqual(ids, rows.map(n=>n.id).sort())
    for(const n of countries){
      const entry=rows.find(row=>row.id===n.id)
      for(const key of Object.keys(n))assert.equal(n[key],entry[key])
      const preview=await loadScenario(map,epoch,n.id,42)
      assert.equal(preview.actor,n.id)
      assert.equal(preview.seed,42)
      assert.ok(Object.isFrozen(preview)&&Object.isFrozen(preview.epoch))
    }
  }
  await assert.rejects(loadScenario(1096,dates.worldEpoch,'GAU',42),/年代/)
  await assert.rejects(loadScenario(1029,dates.worldEpoch,'GAU',42),/日期/)
  await assert.rejects(loadScenario(9999,dates.warEpoch,'GAU',42),/地图/)
  await assert.rejects(loadScenario(1096,dates.worldEpoch,'URS',-1),/种子/)
})
