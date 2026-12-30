import {loadScenario,cityAt,countryAt} from './scenario'
import {createOrders,type Orders} from './warehouse.mjs'

const prefix='earth-and-crown:v7:save:'
const directory=prefix+'index'
type Camera={id:string,placeId:string,cx:number,cy:number,zoom:number,cover?:string,edges?:boolean}
type Row={key:string,game:string,label:string}
type Payload=ReturnType<typeof snapshot>
export function snapshot(orders:Orders,camera:Camera) {
  const journal=JSON.parse(orders.checkpoint())
  const {map,seed,epoch,actor}=journal.scenario
  return {schemaVersion:2,contentVersion:'V7',campaignId:journal.gameId,map,seed,epoch,actor,
    revision:orders.view().revision,turn:journal.turn,...orders.timer(),cursors:{},camera,journal}
}
function required(x:object,fields:string[],path:string) {
  if(!x||typeof x!=='object'||Array.isArray(x))throw Error(path+' 无效')
  const missing=fields.filter(k=>!Object.hasOwn(x,k))
  const extra=Object.keys(x).filter(k=>!fields.includes(k))
  if(missing.length||extra.length)throw Error(path+' 无法映射字段 '+[...missing,...extra].join('、'))
}
export async function decode(raw:string) {
  let data
  try{data=JSON.parse(raw)}catch{throw Error('存档内容损坏')}
  const legacy=[1,2].includes(data?.version) && data.schemaVersion===undefined
  if(!legacy){
    required(data,'schemaVersion contentVersion campaignId map seed epoch actor revision turn hoursUsed parent cursors camera journal'.split(' '),'存档')
    if(![1,2].includes(data.schemaVersion)||data.contentVersion!=='V7'||!Number.isSafeInteger(data.hoursUsed)||data.hoursUsed<0)throw Error('存档或资料版本不兼容，原档已保留')
    required(data.cursors,[],'随机游标')
  }
  const j=legacy?data:data.journal
  required(j,['version','gameId','scenario','requests','turn','history',...(j?.version===2?['freight']:[]),...(j?.systems?['systems','weather']:[]),...(j?.inheritance?['inheritance']:[])],'军需记录')
  if(!legacy&&j.version!==data.schemaVersion)throw Error('存档版本不一致')
  required(j.scenario,['map','epoch','actor','seed','name'],'开局')
  const {map,actor,seed,epoch}=j.scenario
  if(typeof j.gameId!=='string'||!j.gameId||!Number.isSafeInteger(j.turn)||j.turn<1)throw Error('战役编号或回合损坏')
  const scenario=await loadScenario(map,epoch,actor,seed)
  const orders=createOrders(scenario,j.gameId,j)
  const seat=cityAt(map,countryAt(map,actor)!.seat)!
  const camera:Camera=legacy?{id:seat.id,placeId:seat.placeId,cx:seat.col,cy:seat.row,zoom:1}:data.camera
  const hasLayer=camera&&Object.hasOwn(camera,'cover')
  required(camera,['id','placeId','cx','cy','zoom',...(hasLayer?['cover','edges']:[])],'视角')
  if(hasLayer&&(!['realm','terrain','food','timber','iron','ore'].includes(camera.cover!)||typeof camera.edges!=='boolean'))throw Error('图层无效')
  const place=cityAt(map,camera.id)??orders.towns().find(t=>t.id===camera.id)
  if(!place||place.placeId!==camera.placeId)throw Error('无法映射地点 '+map+' / '+camera.id+' / '+camera.placeId)
  if(![camera.cx,camera.cy,camera.zoom].every(Number.isFinite)||camera.zoom<1||camera.zoom>32)throw Error('视角损坏')
  if(!legacy){
    const verified=snapshot(orders,camera)
    for(const k of ['campaignId','map','seed','epoch','actor','revision','turn','parent','hoursUsed'] as const)
      if(JSON.stringify(verified[k])!==JSON.stringify(data[k]))throw Error('卷首不符 '+k)
  }
  return {scenario,orders,camera,hasView:!legacy}
}
export function rows(store:Storage):Row[]{
  const list=JSON.parse(store.getItem(directory)??'[]')
  if(!Array.isArray(list)||!list.every(r=>typeof r?.key==='string'&&r.key.startsWith(prefix)&&typeof r.game==='string'&&typeof r.label==='string'))throw Error('存档目录损坏，请导入备份')
  return list
}
export async function append(store:Storage,data:Payload){
  const key=prefix+crypto.getRandomValues(new Uint32Array(4)).join('-')
  const raw=JSON.stringify(data)
  if(store.getItem(key)!==null)throw Error('存档编号冲突')
  store.setItem(key,raw)
  try{
    const back=store.getItem(key)
    if(back!==raw)throw Error('存档读回不一致')
    await decode(back)
    const label=countryAt(data.map,data.actor)!.name+' · '+data.map+' · 第 '+data.turn+' 回合 · '+new Date().toLocaleString('zh-CN')
    store.setItem(directory,JSON.stringify([{key,game:data.campaignId,label},...rows(store)]))
  }catch(e){store.removeItem(key);throw e}
}
export async function restore(store:Storage,key:string){
  const all=rows(store),i=all.findIndex(r=>r.key===key)
  if(i<0)throw Error('存档不存在')
  const notes:string[]=[]
  for(const r of all.slice(i)){
    if(r.game!==all[i].game)continue
    try{
      const restored=await decode(store.getItem(r.key)??'')
      if(JSON.parse(restored.orders.checkpoint()).gameId!==r.game)throw Error('战役不匹配')
      return {...restored,notes}
    }catch(e){notes.push((e as Error).message)}
  }
  throw Error(notes.join('、')+'。没有可读检查点，当前局未变。')
}

