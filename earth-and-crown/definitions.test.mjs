import assert from 'node:assert/strict'
import {test} from 'node:test'
import {build} from 'vite'
import {copyFile, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

// Bundle the actual adapter against each fixture without rewriting project data.
const file = 'content/v7/polities.json'
const original = await readFile(file, 'utf8')
async function fixture(t, raw) {
  const root = await mkdtemp(join(tmpdir(), 'earth-and-crown-'))
  t.after(() => rm(root, {recursive:true, force:true}))
  await copyFile('definitions.ts', join(root, 'definitions.ts'))
  if (raw !== undefined) {
    await mkdir(join(root, 'content/v7'), {recursive:true})
    await writeFile(join(root, file), raw)
  }
  const [{output}] = await build({
    root, configFile:false, logLevel:'silent',
    build:{write:false, lib:{entry:join(root,'definitions.ts'), formats:['es'], fileName:'definitions'}}
  })
  const url = 'data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64')
  return (await import(url)).loadDefinitions
}

test('V7 has 19 read-only polities, including shared eras', async t => {
  const load = await fixture(t, original)
  const byId = load('V7')
  assert.equal(Object.keys(byId).length, 19)
  assert.deepEqual(byId.URS.era, [1029,1096])
  assert.throws(() => { byId.URS.name = 'changed' }, TypeError)
  assert.throws(() => { delete byId.GAU }, TypeError)
  assert.throws(() => byId.VIC.era.pop(), TypeError)
  assert.throws(() => load('V6'), /polities\.json.*version/)
})

test('duplicate id reports its row', async t => {
  const rows = JSON.parse(original)
  rows[1].id = rows[0].id
  const load = await fixture(t, JSON.stringify(rows))
  assert.throws(() => load('V7'), /polities\.json.*\[1\]\.id.*重复/)
})

test('missing field reports its row and key', async t => {
  const rows = JSON.parse(original)
  delete rows[0].objective
  const load = await fixture(t, JSON.stringify(rows))
  assert.throws(() => load('V7'), /polities\.json.*\[0\]\.objective/)
})

test('absent file is diagnosed only on request', async t => {
  const load = await fixture(t)
  assert.throws(() => load('V7'), /polities\.json.*未找到/)
})
