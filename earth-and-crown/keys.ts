// Each static table has its own index. A local id can be reused on another map.
export function mapKey(map: number, id: string): string {
  if (!Number.isSafeInteger(map) || typeof id !== 'string' || !id.trim()) {
    throw new Error('需要整数 map 和非空 id')
  }
  return JSON.stringify(['definition', map, id])
}

// Mutable instances belong to a campaign, even when they use the same definition.
export function entityKey(campaignId: string, entityId: string): string {
  if (![campaignId, entityId].every(v => typeof v === 'string' && v.trim())) {
    throw new Error('需要非空 campaignId 和 entityId')
  }
  return JSON.stringify(['instance', campaignId, entityId])
}

export function staticLookup<T extends {id: string}>(tables: Record<number, readonly T[]>) {
  const index = new Map<string, Readonly<T>>()
  for (const [map, rows] of Object.entries(tables)) {
    for (const row of rows) {
      const key = mapKey(Number(map), row.id)
      if (index.has(key)) throw new Error('重复的静态键 ' + key)
      index.set(key, Object.freeze(row))
    }
  }
  return (map: number, id: string) => index.get(mapKey(map, id))
}
