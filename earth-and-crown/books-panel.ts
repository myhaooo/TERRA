import {economyPanel} from './economy-panel.mjs'
import {laborPanel} from './labor-panel'
import {cityAt,type Scenario} from './scenario'
import type {Orders} from './warehouse.mjs'
const el=(id:string)=>document.getElementById(id)!
const button=(id:string)=>el(id) as HTMLButtonElement
const select=(id:string)=>el(id) as HTMLSelectElement
const fmt=(n:number)=>n.toLocaleString('zh-CN')
const sheet=el('books') as HTMLDialogElement
const city=select('book-city')
export function booksPanel(scenario:Scenario,orders:Orders,changed:()=>void){
  const label=(id:string)=>cityAt(scenario.map,id)?.name??orders.towns().find(t=>t.id===id)?.name??(id==='@cargo'?'在途':id.startsWith('@issue/')?'领取单位':'旧址 '+id.slice(5))
  let key='supply'
  const economy=economyPanel(orders,label,()=>{changed();render()})
  const labor=laborPanel(orders,()=>{changed();render()})
  function render(){
    for(const town of orders.towns())if(!Array.from(city.options).some(o=>o.value===town.id))city.add(new Option(town.name,town.id))
    const a=orders.accounts(),row=a.rows[city.value],unit=a.resources[key]
    el('book-top').textContent='第 '+a.turn+' 回合　国库 '+(a.treasury/100).toFixed(2)+'　稳定 '+a.stability+
      '　辖内居民 '+fmt(a.population)+(a.restricted?'　未含 '+a.restricted+' 座受限城市':'')
    el('book-town').textContent=row.population===undefined?'独立仓站':'本城居民 '+fmt(row.population)+'　增长余数 '+row.remainder+' / 10¹⁰'
    el('book-items').replaceChildren(...Object.entries(a.resources).map(([k,name])=>{
      const b=document.createElement('button')
      b.textContent=name+' '+row.storage[k]
      b.setAttribute('aria-pressed',String(k===key))
      b.onclick=()=>{key=k;render()}
      return b
    }))
    el('book-total').textContent=unit+' · 辖内在库 '+a.stocks[key]+'　运输中 '+a.inTransit[key]+'　已发放 '+a.issued[key]
    el('book-trace').textContent='本仓开局 '+row.initial[key]+' → 现存 '+row.storage[key]+'　预留 '+row.held[key]+'　可用 '+(row.storage[key]-row.held[key])
    for(const item of orders.trace(row.id,key)){
      const line=document.createElement('div')
      line.textContent=item.type+' '+item.quantity+(item.other?' · '+label(item.other):'')
      el('book-trace').append(line)
    }
    labor(row)
    economy(a,row)
    button('books-next').disabled=!!orders.view().pending||orders.view().crisis
  }
  button('books-open').onclick=()=>{
    if((el('stock-panel') as HTMLDialogElement).open)(el('book-stock') as HTMLDetailsElement).open=true
    const rows=orders.accounts().rows
    const id=city.value||orders.view().account
    city.replaceChildren(...Object.keys(rows).map(k=>new Option(label(k)+' · '+k,k)))
    city.value=Object.hasOwn(rows,id)?id:orders.view().account
    render()
    sheet.showModal()
  }
  city.replaceChildren()
  city.onchange=render
  button('books-next').onclick=()=>{button('advance').click();render()}
}
