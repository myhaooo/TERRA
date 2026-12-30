/// <reference types="vite/client" />
const fields = ['id', 'name', 'factions', 'system', 'objective', 'origin', 'source'] as const
type Polity = Readonly<Record<typeof fields[number], string> & { era: readonly number[] }>
type Definitions = Readonly<Record<string, Polity | undefined>>

function fail(field: string, reason: string): never {
  throw new Error('polities.json · ' + field + ' · ' + reason)
}

function validate(row: unknown, i: number): asserts row is Polity {
  const path = '[' + i + ']'
  if (!row || typeof row !== 'object' || Array.isArray(row)) fail(path, '应为政权记录')
  const data = row as Record<string, unknown>
  for (const key of fields) {
    const value = data[key]
    if (typeof value !== 'string') fail(path + '.' + key, '缺少字段或类型不是文本')
    if ((key === 'id' || key === 'name') && !value.trim()) fail(path + '.' + key, '不能为空')
  }
  if (!Array.isArray(data.era) || !data.era.length || !data.era.every(Number.isInteger)) {
    fail(path + '.era', '需要非空的整数年份列表')
  }
  for (const key of Object.keys(data)) {
    if (key !== 'era' && !fields.some(field => field === key)) fail(path + '.' + key, '未知字段')
  }
}

export function loadDefinitions(version: string): Definitions {
  if (version !== 'V7') fail('version', '不支持的资料版本 ' + version)
  // Optional raw input keeps absent or malformed files out of the atlas startup path.
  const files = import.meta.glob<string>('./content/v7/polities.json', {
    query: '?raw', import: 'default', eager: true
  })
  const raw = files['./content/v7/polities.json']
  if (raw === undefined) fail('$', '未找到国家表')
  let rows: unknown
  try { rows = JSON.parse(raw) } catch { fail('$', 'JSON 格式错误') }
  if (!Array.isArray(rows)) fail('$', '需要政权列表')
  const index: Record<string, Polity> = Object.create(null)
  for (const [i, row] of rows.entries()) {
    validate(row, i)
    if (Object.hasOwn(index, row.id)) fail('[' + i + '].id', '重复 ID ' + row.id)
    Object.freeze(row.era)
    index[row.id] = Object.freeze(row)
  }
  if (rows.length !== 19) fail('length', 'V7 需要 19 个政权，实际 ' + rows.length + ' 个')
  return Object.freeze(index)
}
