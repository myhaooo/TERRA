import {booksPanel} from './books-panel'
import {freightPanel} from './freight-panel'
import {createOrders,type Order,type Orders} from './warehouse.mjs'
import {cityAt,loadScenario,type Scenario} from './scenario'

const el=(id:string)=>document.getElementById(id)!
const button=(id:string)=>el(id) as HTMLButtonElement
const dialog=el('stock-panel') as HTMLDialogElement
const input=el('amount') as HTMLInputElement
const legacyKey='earth-and-crown:v7:latest-supply-exercise'
const key='earth-and-crown:v7:supply-log'
const refusal:Record<string,string>={
  NO_RIGHT:'无权调配该仓库。',STALE:'状态已变化，请重新预览。',CORRUPT:'请输入正整数。',
  LOCKED:'预留已锁定。',UNSUPPORTED:'该操作尚未开放。',PREREQUISITE:'没有可操作的预留。'
}
export function lastJournal(){
  try{return localStorage.getItem(key)??localStorage.getItem(legacyKey)}catch{return null}
}
export async function recoverOrders(raw:string){
  const journal=JSON.parse(raw)
  const {map,actor,epoch,seed}=journal.scenario
  const scenario=await loadScenario(map,epoch,actor,seed)
  return {scenario,orders:createOrders(scenario,journal.gameId,journal)}
}

export function stockPanel(scenario:Scenario,restored?:Orders){
  const orders=restored??createOrders(scenario,Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'))
  const name=(id:string)=>cityAt(scenario.map,id)!.name
  const warehouse=name(orders.view().account)
  let quoted:Order|undefined
  let recorded=!!restored
  el('stock-title').textContent=warehouse+' · 军需仓'
  input.value='12'
  el('stock-result').textContent=restored?'已核对战史并恢复军需预留。':''
  el('recovery-note').textContent='仅保留本浏览器最近一次军需演练记录。'
  function save(){
    try{
      localStorage.setItem(key,orders.checkpoint())
      recorded=true
      el('recovery-note').textContent='已在本浏览器记录本次演练。刷新后可从「新建开局」恢复。'
    }catch{
      el('recovery-note').textContent='浏览器未能保存记录，关闭后可能丢失本次演练。'
    }
  }
  function preview(){
    const r=orders.request('Reserve',input.valueAsNumber)
    const q=orders.quote(r)
    quoted=q.accepted?r:undefined
    button('reserve').disabled=!q.accepted
    if(!q.accepted){
      el('estimate').textContent=q.reason==='NO_STOCK'?'军需不足，最多可预留 '+orders.view().free+' 份。':refusal[q.reason]??'无法预留。'
      return
    }
    const p=q.proposal
    const plan=p.reservations.length>1?p.reservations.map(x=>name(x.target)+' '+x.quantity).join('、')+'。':''
    el('estimate').textContent=plan+'提交后可用 '+p.freeAfter+' 份，在库总量不变。锁定前可撤回。'
  }
  function refresh(){
    const s=orders.view()
    el('stock-open').textContent=s.pending?'军需 · 待锁定 '+s.pending:'军需 · 可用 '+s.free
    for(const [id,n] of [['physical',s.stock],['held',s.reserved],['free',s.free]] as const)el(id).textContent=String(n)
    const editable=!s.pending&&!s.locked
    el('order-entry').hidden=el('reserve').hidden=!editable
    el('release').hidden=el('seal').hidden=!s.pending
    quoted=undefined
    if(editable)preview()
    else el('estimate').textContent=s.locked?'本回合已锁定。请到运输调度装车。':
      '本回合待锁定 '+s.pending+' 份。撤回将归还可用量，锁定后不可撤回，可在运输调度装车。'
    el('receipts').hidden=!s.history.length
    el('order-log').replaceChildren(...s.history.reverse().map(r=>{
      const item=document.createElement('li')
      const note=r.status==='reserved'?'预留 '+r.proposal!.quantity+' 份':r.status==='locked'?'锁定预留':r.status==='withdrawn'?'撤回预留':r.status
      item.textContent='第 '+r.turn+' 回合　'+note+'　·　回执 '+r.revision
      return item
    }))
  }
  function apply(r:Order){
    const result=orders.submit(r)
    if(!result.accepted){el('stock-result').textContent=refusal[result.reason]??'预留失败，库存未变。';return}
    save()
    refresh()
    document.dispatchEvent(new Event('economy-updated'))
    const s=orders.view()
    el('stock-result').textContent='回执 '+result.receipt.revision+' · '+(result.replayed?'已处理过，未重复记账。':r.kind==='Withdraw'?'已撤回，可用 '+s.free+' 份。':r.kind==='Lock'?'锁定成功，尚未发运。':'已预留 '+s.pending+' 份，可用 '+s.free+' 份。')
  }
  input.oninput=()=>{el('stock-result').textContent='';preview()}
  button('reserve').onclick=()=>{if(quoted)apply(quoted)}
  button('release').onclick=()=>apply(orders.request('Withdraw'))
  button('seal').onclick=()=>apply(orders.request('Lock'))
  button('stock-open').onclick=()=>dialog.showModal()
  booksPanel(scenario,orders,()=>{save();refresh();document.dispatchEvent(new Event('economy-updated'))})
  freightPanel(scenario,orders,()=>{save();refresh();document.dispatchEvent(new Event('economy-updated'))})
  refresh()
  return {
    orders,turn:orders.view().turn,
    ready(){
      if(!orders.view().pending)return true
      el('stock-result').textContent='请先锁定或撤回预留，再进入下一回合。'
      dialog.showModal()
      return false
    },
    complete(turn:number){
      orders.advance(turn)
      if(recorded)save()
      el('stock-result').textContent=''
      refresh()
    }
  }
}

