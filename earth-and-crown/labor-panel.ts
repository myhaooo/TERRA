import type {Order,Orders,Row} from './warehouse.mjs'
const names:Record<string,string>={farm:'农业',extract:'采集',factory:'工厂',build:'建设',trade:'贸易',military:'军用',free:'空闲'}
const el=(id:string)=>document.getElementById(id)!
const sel=(id:string)=>el(id) as HTMLSelectElement
const input=(id:string)=>el(id) as HTMLInputElement
const submit=el('job-submit') as HTMLButtonElement
const kind=sel('job-kind'),from=sel('job-from'),to=sel('job-to')
const refusals:Record<string,string>={LOCKED:'已锁定，请下回合操作。',CORRUPT:'请填写正整数。',NO_ACTIVE:'超过现役人数。',TRAINING_LIMIT:'超过本月剩余登记名额。',NO_LABOR:'军用与空闲中没有足够的可调人员。'}
export function laborPanel(orders:Orders,changed:()=>void){
  for(const s of [from,to])s.replaceChildren(...Object.entries(names).map(([k,n])=>new Option(n,k)))
  from.value='free';to.value='farm';kind.value='Reassign'
  input('urgent').checked=false
  input('workers').value='1'
  let c:Row,order:Order|undefined
  function preview(){
    order=undefined
    submit.disabled=true
    el('job-result').textContent=''
    if(!c?.workforce)return
    const isMove=kind.value==='Reassign',emergency=input('urgent').checked
    el('job-fields').hidden=!isMove
    const body={city:c.id,count:input('workers').valueAsNumber,...isMove?{from:from.value,to:to.value,emergency}:{}}
    const q=orders.laborQuote(kind.value,body)
    const max=Math.max(0,Math.floor(c.available*(emergency?12:5)/100)-c.used)
    const prefix=isMove?'本回合还可改派 '+max+' 人。':kind.value==='Recruit'?'本月名额余 '+(c.quota-c.trained)+'，仅登记人力，未组建部队。':'复员后回到空闲岗位。'
    el('job-quote').textContent=prefix+(q.ok?(isMove?names[from.value]+' → '+q.workforce[from.value]+'，'+names[to.value]+' → '+q.workforce[to.value]+'，动荡 → '+q.unrest:'预计现役 '+q.active+'，可调空闲 '+(q.workforce.free-q.fromFree)):(refusals[q.reason]??'请检查转出岗位、在役占用和上限。'))
    if(q.ok){order=orders.operation(kind.value,body);submit.disabled=false}
  }
  for(const field of [kind,from,to,input('workers'),input('urgent')])field.oninput=preview
  submit.onclick=()=>{
    if(!order)return
    const result=orders.submit(order)
    if(result.accepted)changed()
    el('job-result').textContent=result.accepted?'回执 '+result.receipt.revision+' · '+result.receipt.status:'未变更，请重新核对。'
  }
  return (row:Row)=>{
    c=row
    el('jobs').hidden=!c.workforce
    if(!c.workforce)return
    el('job-current').textContent='劳动池 '+c.available+'　现役 '+c.active+'（军用 '+c.fromMilitary+'，空闲 '+c.fromFree+'）　伤病 '+c.wounded+'　动荡 '+c.unrest
    el('job-list').replaceChildren(...Object.entries(names).map(([k,name])=>{
      const item=document.createElement('span')
      item.textContent=name+' '+c.workforce[k]
      return item
    }))
    preview()
  }
}
