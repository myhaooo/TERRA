import type {Motion} from './warehouse.mjs'
import raw from './content/v7/fields.json' with {type:'json'}
import {resourceAt, type createGrid} from './vendor/dot/map.mjs'
import type {Town} from './paint'
type Values=Record<string,number>
type Info={sector:string,railLinks:number,port:boolean,industry:number|null,buildings:Values|null,storage:Values|null,potential:Values|null}
type Fields={resource:{layers:Record<string,string[]>},info:Record<string,Info>,priority:string[]}
export const fields:Record<number,Fields>=raw as unknown as Record<number,Fields>
export const materials:Record<string,string>={food:'粮食',timber:'木材',iron:'铁矿',ore:'源石原矿'}
export const ramps:Record<string,string>={food:'#86700c',timber:'#195533',iron:'#8d3219',ore:'#522970'}
const goods={...materials,steel:'钢铁',med:'医疗物资',energy:'源石能源',supply:'军需',gear:'制式装备'}
const buildings={CIV:'民用工厂',MIL:'军械工厂',MILL:'冶炼厂',REFINE:'源石精炼间',YARD:'行城船坞',DEPOT:'转运仓',CLINIC:'社区诊所',LAB:'科研机构',FARM:'农垦',FOREST:'林场',IRON:'铁矿',ORIG:'源石矿',FILTER:'净化站',BLOCK:'住区'}
const print=(numbers:Values,names:Record<string,string>)=>Object.entries(numbers).filter(([k])=>names[k]).map(([k,n])=>names[k]+' '+n).join('　')
export function industry(map:number,grid:ReturnType<typeof createGrid>,t:Town,visible:boolean,stock?:{account:string,free:number,stock:number,reserved:number},inventory?:Values,move?:Motion,liveFacilities?:Values,livePotential?:Values){
  const info=fields[map].info[t.id]??{sector:'新建城镇',railLinks:0,port:false,industry:1,storage:inventory,buildings:liveFacilities,potential:resourceAt(fields[map].resource,grid,t.col,t.row)}
  const [col,row]=visible&&move?move.position:[t.col,t.row]
  const at=resourceAt(fields[map].resource,grid,col,row)
  const live=stock?.account===t.id?stock:undefined
  return [
    ['地块潜力 · 0–9',print((at??{}) as Values,materials)],
    ['矿藏','地质储量与可开采量尚未勘定'],
    ...(visible&&move?[['行城与旧址','随行 '+move.manifest.population+' 人 · 留守 '+move.old.population+' 人 · '+(move.link?'已接驳':'尚未接驳')]]:[]),
    ['交通',info.sector+' · 铁路 '+info.railLinks+' 段'+(info.port?' · 港口':'')],
    ...(!visible?[['产业与库存','未获情报']]:!info.storage?[['设施与仓储','此地点没有独立城市账本']]:[
      ['城市潜力 · '+(livePotential?'当前':'开局')+'生产基础',print(livePotential??info.potential!,materials)],
      ['工业指数 '+info.industry+' · 现有设施',print(move?.manifest.equipment??liveFacilities??info.buildings!,buildings)],
      ['仓储数量 · '+(inventory?'实存含预留':'开局库存'),print(inventory??info.storage,goods)],
      ...(live?[['军需分配','可用 '+live.free+' · 已预留 '+live.reserved]]:[])
    ])
  ]
}
