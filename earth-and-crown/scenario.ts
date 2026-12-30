import {createPlaceIndex} from './vendor/dot/map.mjs'
import organizations from './content/v7/organizations.json' with {type:'json'}
import atlas from './atlas.json' with { type:'json' }
import {staticLookup} from './keys'
import type {Town} from './paint'

// V7 constants.warEpoch / worldEpoch. Map IDs identify data tables, never dates.
export const openings = Object.freeze([
  Object.freeze({map:1029, name:'四国战争', epoch:Object.freeze([1029,8,1] as const)}),
  Object.freeze({map:1096, name:'泰拉大陆', epoch:Object.freeze([1096,11,1] as const)})
] as const)
type Opening = typeof openings[number]
export type Scenario = Readonly<Opening & { actor:string, seed:number }>

export const cityAt = staticLookup<Town>({1029:atlas[1029].cities,1096:atlas[1096].cities})
export const countryAt = staticLookup({1029:atlas[1029].countries,1096:atlas[1096].countries})

export function authority(map:number,id:string|null){
  if(!id)return '无'
  return countryAt(map,id)?.name??(organizations as Record<string,string>)[id]??'地方机构'
}
export const locations={
  1029:createPlaceIndex(atlas[1029].cities,1029),
  1096:createPlaceIndex(atlas[1096].cities,1096)
}
export function formatEpoch([y,m,d]:readonly number[]) {
  return y+' 年 '+m+' 月 '+d+' 日'
}

// The atlas already contains the per-map projection of starts.json.
// Schedule the read-only checks between frames, with no writes to the live view.
export async function loadScenario(map:number, epoch:readonly number[], actor:string, seed:number):Promise<Scenario> {
  const date = [...epoch]
  await new Promise<void>(resolve => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), {timeout:150})
    else setTimeout(resolve, 0)
  })
  const opening = openings.find(o => o.map === map)
  if (!opening) throw Error('未找到该地图')
  if (date.length !== 3 || opening.epoch.some((v,i) => date[i] !== v)) throw Error('开局日期与剧本不符')
  if (!Number.isSafeInteger(seed) || seed < 0) throw Error('无效的开局种子')
  const nation = actor && countryAt(map,actor)
  if (!nation) throw Error('该年代无法选择此国家，请重新选择')
  if (!cityAt(map,nation.seat)) throw Error('未找到该国驻地')
  return Object.freeze({...opening, actor, seed})
}
