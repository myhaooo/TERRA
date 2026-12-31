import {existsSync, readFileSync} from 'node:fs'
import {resolve, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {isDeepStrictEqual} from 'node:util'
import {mapKey} from './keys.ts'

const project = fileURLToPath(new URL('.', import.meta.url))
export const pack = resolve(project, '../大地与冠冕_开发预备包')
const maps = '02_地图与地理数据'
const countries = '04_国家与城市数据库'
const events = '08_国家事件与游戏文本'
const spec = '09_技术设计与接口规范'

function invalid(file, field, reason) {
  const error = new Error(reason)
  error.location = {file, field}
  throw error
}
function json(root, file) {
  try { return JSON.parse(readFileSync(join(root, file), 'utf8')) }
  catch (error) { invalid(file, '$', error.message) }
}
function reference(index, map, id, file, field) {
  if (typeof id !== 'string' || !id.trim() || !index.has(mapKey(map, id))) {
    invalid(file, field, '找不到 ' + map + ' 年的地点 ' + String(id))
  }
}
function unique(index, map, id, file, field) {
  if (typeof id !== 'string' || !id.trim()) invalid(file, field, '缺少 id')
  const key = mapKey(map, id)
  if (index.has(key)) invalid(file, field, '重复键 ' + key)
  index.add(key)
}

// Report precise locations before the package's broader assertion-based audits.
function checkReferences(root, counts) {
  const places = new Set(), roads = new Set(), starts = new Set()
  const opening = json(root, countries + '/starts.json')
  const scale = json(root, maps + '/scale.json')
  const atlas = json(project, 'atlas.json')
  for (const year of [1029, 1096]) {
    const dir = maps + '/' + year
    const sites = json(root, dir + '/places.json')
    const routes = json(root, dir + '/routes.json')
    const grid = json(root, dir + '/grid.json')
    const totals = counts[year] = {
      places: sites.length, cities: sites.filter(p => p.isCity).length,
      passable: grid.rows.reduce((n, row) => n + row.replace(/[#~?]/g, '').length, 0),
      roads: routes.roads.length, rail: routes.roads.filter(r => r.rail).length,
      sea: routes.sea.length, starts: 0, events: 0
    }
    sites.forEach((p, i) => unique(places, year, p.id, dir + '/places.json', '$[' + i + '].id'))
    const file = dir + '/routes.json'
    for (const [i, road] of routes.roads.entries()) {
      const path = '$.roads[' + i + ']'
      unique(roads, year, road.id, file, path + '.id')
      if (!Array.isArray(road.ends) || road.ends.length !== 2) {
        invalid(file, path + '.ends', road.id + ' 需要两个端点')
      }
      road.ends.forEach((id, j) => reference(places, year, id, file, path + '.ends[' + j + ']'))
    }
    for (const k of ['places','cities','passable','roads','rail','sea']) {
      if (totals[k] !== scale[year][k]) invalid(maps + '/scale.json', '$.' + year + '.' + k, '计数不符')
    }
    const preview = atlas[year]
    if (preview?.cities.filter(t => t.isCity).length !== totals.cities ||
        preview.roads.length !== totals.roads || !isDeepStrictEqual(grid, preview.grid)) {
      invalid('atlas.json', '$.' + year, '原型地图与 V7 基数或格网不符')
    }
  }
  for (const [i, n] of opening.entries()) {
    const file = countries + '/starts.json', path = '$[' + i + ']'
    if (!Object.hasOwn(counts, n.map)) invalid(file, path + '.map', '未知开局')
    unique(starts, n.map, n.id, file, path + '.id')
    reference(places, n.map, n.seat, file, path + '.seat')
    counts[n.map].starts++
  }
  const file = events + '/events.json'
  const records = json(root, file)
  const exportsByNation = new Map()
  for (const [i, event] of records.entries()) {
    const path = '$[' + i + ']'
    const {map, nation, id} = event
    if (!Number.isSafeInteger(map) || !Object.hasOwn(counts, map)) invalid(file, path + '.map', '未知开局')
    if (!starts.has(mapKey(map, nation))) invalid(file, path + '.nation', '找不到本期开局国家')
    if (!Array.isArray(event.places) || !event.places.length) invalid(file, path + '.places', id + ' 缺少地点')
    event.places.forEach((p, j) => reference(places, map, p, file, path + '.places[' + j + ']'))
    // Cross-check only. A deletion can leave a valid non-empty subset of sites.
    if (!exportsByNation.has(nation)) {
      exportsByNation.set(nation, json(root, events + '/by_country/' + nation + '.json'))
    }
    const view = exportsByNation.get(nation).find(e => e.id === id)
    if (!isDeepStrictEqual(view?.places, event.places)) {
      invalid(file, path + '.places', id + ' 与国别视图的地点不一致')
    }
    counts[map].events++
  }
  counts.events = records.length
  counts.polities = json(root, countries + '/polities.json').length
  const fieldTasksFile = events + '/field_tasks.json'
  if (existsSync(join(root, fieldTasksFile))) {
    const tasks = json(root, fieldTasksFile)
    if (!Array.isArray(tasks) || tasks.length !== 18) {
      invalid(fieldTasksFile, '$', 'field_tasks.json 须包含 18 类地方事务')
    }
    const seenTasks = new Set()
    for (const [i, t] of tasks.entries()) {
      const p = '$[' + i + ']'
      if (typeof t?.id !== 'string' || !t.id.trim() || seenTasks.has(t.id)) {
        invalid(fieldTasksFile, p + '.id', '重复或无效的地方事务 id')
      }
      seenTasks.add(t.id)
      if (!Number.isSafeInteger(t.cooldown) || t.cooldown < 1) {
        invalid(fieldTasksFile, p + '.cooldown', '冷却回合无效')
      }
    }
    counts.fieldTasks = tasks.length
  }
  const politicsDir = '07_政治外交与国策数据库'
  const aiFile = politicsDir + '/ai.json'
  if (existsSync(join(root, aiFile))) {
    const aiRows = json(root, aiFile)
    if (!Array.isArray(aiRows) || aiRows.length !== 19) {
      invalid(aiFile, '$', 'ai.json 须包含 19 个国家配置')
    }
    const focusFile = politicsDir + '/focus.json'
    const focusRows = existsSync(join(root, focusFile)) ? json(root, focusFile) : []
    const focusByNation = new Map()
    for (const f of focusRows) {
      if (!focusByNation.has(f.nation)) focusByNation.set(f.nation, new Set())
      focusByNation.get(f.nation).add(f.id)
    }
    const techFile = '06_军事与科研数据库/tech.json'
    const techRows = existsSync(join(root, techFile)) ? json(root, techFile) : []
    const techByNation = new Map()
    for (const t of techRows) {
      if (!techByNation.has(t.nation)) techByNation.set(t.nation, new Set())
      techByNation.get(t.nation).add(t.id)
    }
    const polityIds = new Set(json(root, countries + '/polities.json').map(p => p.id))
    const seenNations = new Set()
    for (const [i, row] of aiRows.entries()) {
      const p = '$[' + i + ']'
      const nation = row?.nation
      if (typeof nation !== 'string' || !nation.trim() || seenNations.has(nation) || !polityIds.has(nation)) {
        invalid(aiFile, p + '.nation', '无效或重复的国家 ' + String(nation))
      }
      seenNations.add(nation)
      const w = row.weights
      if (!w || typeof w !== 'object' || !['military', 'economy', 'diplomacy'].every(k => Number.isSafeInteger(w[k]) && w[k] >= 0) ||
          w.military + w.economy + w.diplomacy !== 100) {
        invalid(aiFile, p + '.weights', nation + ' 权重之和须为 100')
      }
      if (typeof row.riskCeiling !== 'number' || !Number.isFinite(row.riskCeiling) || row.riskCeiling < 0 || row.riskCeiling > 1) {
        invalid(aiFile, p + '.riskCeiling', nation + ' riskCeiling 须在 [0, 1]')
      }
      if (typeof row.supplyReserve !== 'number' || !Number.isFinite(row.supplyReserve) || row.supplyReserve <= 0) {
        invalid(aiFile, p + '.supplyReserve', nation + ' supplyReserve 须大于 0')
      }
      if (typeof row.preferredBranch !== 'string' || (focusRows.length && !focusByNation.get(nation)?.has(row.preferredBranch))) {
        invalid(aiFile, p + '.preferredBranch', nation + ' preferredBranch 无效: ' + String(row.preferredBranch))
      }
      if (!Array.isArray(row.technology) || !row.technology.length ||
          row.technology.some(t => typeof t !== 'string' || !t.startsWith(nation + '_T') || (techRows.length && !techByNation.get(nation)?.has(t)))) {
        invalid(aiFile, p + '.technology', nation + ' technology 无效')
      }
    }
    counts.ai = aiRows.length
  }
}

function runChecks(root, report) {
  for (const script of ['validate.py', 'check_schema.py']) {
    const file = spec + '/' + script
    const result = spawnSync(process.env.PYTHON || 'python', ['-B', join(root, file)], {
      cwd: root, encoding:'utf8', env: {...process.env, PYTHONUTF8: '1'}
    })
    if (result.status !== 0) invalid(file, '$', result.error?.message || result.stderr.trim() || '检查失败')
    report.checks[script] = script === 'validate.py' ? 'OK' : result.stdout.trim()
  }
}

export function audit(root = pack, {referencesOnly = false} = {}) {
  const report = {version:'V7', ok:false, counts:{}, firstInvalidReference:null, checks:{}}
  try {
    checkReferences(root, report.counts)
    report.checks.references = 'OK'
    if (!referencesOnly) runChecks(root, report)
    report.ok = true
  } catch (error) {
    report.firstInvalidReference = {...(error.location ?? {file:root, field:'$'}), reason:error.message}
  }
  return report
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = audit()
  console.log(JSON.stringify(report, null, 2))
  if (!report.ok) process.exitCode = 1
}
