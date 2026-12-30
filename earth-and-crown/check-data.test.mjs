import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {audit, pack} from './check-data.mjs'
import {entityKey, mapKey, staticLookup} from './keys.ts'

test('same local id can be used on different maps and by independent campaigns', () => {
  const get = staticLookup({1029:[{id:'URS', seat:'U1'}],1096:[{id:'URS', seat:'URS01'}]})
  assert.equal(get(1029, 'URS').seat, 'U1')
  assert.equal(get(1096, 'URS').seat, 'URS01')
  assert.throws(() => { get(1029, 'URS').seat = 'URS01' }, TypeError)
  assert.throws(() => staticLookup({1029:[{id:'A'},{id:'A'}]}), /重复/)
  assert.notEqual(entityKey('1029','URS'), mapKey(1029,'URS'))
  assert.notEqual(entityKey('a','URS'), entityKey('b','URS'))
})

test('damaged copies report the first broken reference, then recover', t => {
  const root = mkdtempSync(join(tmpdir(),'earth-crown-check-'))
  t.after(() => rmSync(root, {recursive:true,force:true}))
  const maps = '02_地图与地理数据'
  const events = '08_国家事件与游戏文本/events.json'
  for (const name of [maps + '/scale.json', '04_国家与城市数据库/starts.json',
    '04_国家与城市数据库/polities.json', events, '08_国家事件与游戏文本/by_country',
    ...[1029,1096].flatMap(y => ['routes','grid','places'].map(k => maps + '/' + y + '/' + k + '.json'))]) {
    cpSync(join(pack,name), join(root,name), {recursive:true})
  }
  const check = () => audit(root, {referencesOnly:true})
  function damage(file, edit, field) {
    const path = join(root,file), original = readFileSync(path)
    const data = JSON.parse(original)
    edit(data)
    writeFileSync(path, JSON.stringify(data))
    const report = check()
    assert.equal(report.ok, false)
    assert.equal(report.firstInvalidReference.file, file)
    assert.equal(report.firstInvalidReference.field, field)
    writeFileSync(path, original)
    const restored = check()
    assert.equal(restored.ok, true, JSON.stringify(restored.firstInvalidReference))
  }
  damage(maps + '/1029/routes.json', x => x.roads[0].ends.pop(), '$.roads[0].ends')
  damage(events, x => x[0].places.pop(), '$[0].places')
  damage(events, x => { x[0].places[0] = 'URS01' }, '$[0].places[0]')
  const {counts,version} = check()
  assert.equal(version, 'V7')
  assert.deepEqual([counts[1029].cities,counts[1096].cities,counts.events], [360,509,172])
})
