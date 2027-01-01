import {departments} from './departments.mjs'
import {actionPanels} from './action-panels.mjs'
import {researchPanel} from './research-panel.mjs'
import inputs from './content/v7/production.json' with {type:'json'}
const money=n=>(n/100).toFixed(2)
const el=id=>document.getElementById(id)
const section=el('economics'),mode=el('econ-mode'),body=el('econ-body'),note=el('econ-note')
export function economyPanel(orders,label,changed){
  const choices={}
  let a,c,building='CIV',plot,edge
  const node=(tag,text,id)=>{
    const item=document.createElement(tag)
    if(id)item.id=id
    item.textContent=text
    body.append(item)
    return item
  }
  const line=text=>node('p',text)
  const select=(id,choices)=>{
    const box=node('select','',id)
    for(const [key,text,blocked] of choices){
      const o=new Option(text,key)
      o.disabled=!!blocked
      box.add(o)
    }
    return box
  }
  const number=(id,value)=>{
    const input=node('input','',id)
    input.type='number';input.min='1';input.step='1';input.value=String(value)
    return input
  }
  const action=(id,text,fn,disabled=false)=>{
    const button=node('button',text,id)
    button.disabled=disabled||orders.view().locked
    button.onclick=fn
    return button
  }
  const send=(kind,data)=>{
    const out=orders.submit(orders.operation(kind,data))
    if(out.accepted)changed()
    note.textContent=out.accepted?'回执 '+out.receipt.revision+' · '+out.receipt.status:
      ({NO_RIGHT:'无调度权',LOCKED:'本回合已锁定',NO_STOCK:'库存不足',CORRUPT:'请核对输入',STALE:'状态已变化，请重新选择',UNSUPPORTED:'此命令不可用'}[out.reason]??out.reason)
  }
  const research=researchPanel({body,label,send,render,locked:()=>orders.view().locked})
  const panels=actionPanels({body,tabs:el('domain-tabs'),mode,citySelect:el('book-city'),orders,label,send,render,choices})
  function render(){
    panels.clear()
    body.replaceChildren()
    note.textContent=''
    if(!section.open||!c?.workforce)return
    const city=c.id
    const status=orders.view()
    if(status.crisis)mode.value='events'
    body.dataset.mode=mode.value
    panels.show(city,a,status)
    const view=(query={})=>orders.economy(city,mode.value,query)
    if(['research','national'].includes(mode.value))research(orders.economy(city,'research'),a.treasury,mode.value==='national')
    if(departments[mode.value]) {
      const ui={crisis:()=>orders.economy(city,'crisis'),choices,node,line,select,number,action,send,label,city,money,render,view,body}
      departments[mode.value](ui)
    }
    if(mode.value==='market'){
      const rows=view()
      line('本期报价有效至第 '+rows[0].until+' 回合 · 实时供需按可用库存计算')
      for(const {key,priceCents,current,last} of rows){
        line(a.resources[key]+'　'+money(priceCents)+'　可售 '+current.supply+'　需求 '+current.demand+'　保有 '+current.reserve)
        if(last)node('small','上期 '+money(last.previousCents)+' · 目标 '+money(last.targetCents)+' · 结算供需 '+last.supply+'/'+last.demand+' · 签收/预约 '+last.flow+'/'+last.reserved)
      }
    }
    if(mode.value==='budget'){
      const b=view()
      const report=m=>'税收 '+money(m.revenue)+'　维护 '+money(m.maintenance)+'　公共 '+money(m.services)+'　军饷 '+money(m.payroll)
      line('静态试算 · 开局条件')
      for(const m of b.samples)line(m.name+' · '+report(m)+' · 净 '+money(m.net))
      line('实际月报 · 信用 '+b.credit+'　待偿本金 '+money(b.debt.reduce((n,x)=>n+x.principal,0)))
      if(!b.months.length)line('首次月结后可查实收与支出。')
      for(const m of b.months.slice().reverse()){
        line(m.monthKey+' · '+report(m)+'　还债 '+money(m.debt.paid)+'　欠款 '+money(m.arrears))
        line('余额 '+money(m.opening)+' → '+money(m.closing)+'　净 '+money(m.net))
        if(m.city)line(label(city)+' · '+report(m.city)+'　地方留存 '+money(m.city.localCash)+'　实控 '+m.city.control/100+' 天')
        if(m.city){
          const row=m.city
          node('small','自然增量 '+row.growth+' · 缺粮 '+row.foodShortageBP/100+'% · 精炼 '+row.energy/1e6+' · 施工前民用工时 '+row.ip/1e6)
          for(const d of row.delivered)node('small',d.id+' 已签收 '+a.resources[d.good]+' × '+d.quantity)
          if(row.stop.length)node('small','减产原因 · '+row.stop.join('、'))
        }
        for(const e of m.entries)line(e.reason+' '+money(e.amount))
      }
      for(const e of b.entries)line('本月 '+e.reason+' '+money(e.amount))
      line('连续六个月净流出可借，月息 1.5%，分六期偿还。当前上限 '+money(b.ceiling))
      const loan=number('principal',1)
      loan.step='0.01';loan.min='0.01'
      action('borrow','发行债券',()=>send('Bond',{amount:Math.round(loan.valueAsNumber*100)}),!b.ceiling)
    }
    if(mode.value==='trade'){
      const {quotes,trades}=view()
      if(!quotes.length)line('本剧本当前阵营没有进口邀约。')
      for(const q of quotes){
        if(q.reason){line(q.offer+' · '+q.reason);continue}
        line(q.offer+' · '+label(q.source)+' → '+label(city)+' · '+a.resources[q.good]+' × '+q.quantity+' · '+q.distance+' 格')
        line('货款 '+money(q.valueCents)+'　运费 '+money(q.haulCents)+'　关税 '+money(q.tariffCents)+' · 第 '+q.until+' 回合后失效')
        action('import-'+q.offer,'托管 '+money(q.escrowCents),()=>send('Import',{city,offer:q.offer,amount:q.escrowCents,until:q.until}))
      }
      for(const t of trades.slice().reverse()){
        line(t.id+' · '+a.resources[t.good]+' → '+label(t.city)+' · '+t.status+(t.blocked?' · 禁运':''))
        for(const m of t.loads)node('small',m.id+' · '+m.at+' / '+m.length+' 格 '+m.wait)
        if(t.payout)line('卖方 '+money(t.payout.seller)+'　关税 '+money(t.payout.tariff??0)+'　路权分账 '+Object.entries(t.payout.fees??{}).map(([k,v])=>k+' '+money(v)).join(' / '))
        if(t.closed)continue
        const act=(k,text)=>action(k+t.id,text,()=>send(k,{id:t.id}))
        if(t.status==='已托管'){act('ShipImport','发运');act('CancelImport','取消并退款')}
        else{
          if(t.loads.every(m=>m.at===m.length))act('ReceiveImport',t.status==='在途'?'签收入库':'确认退回')
          if(t.status==='在途')act('ReturnImport','退运')
        }
      }
    }
    if(mode.value==='build'){
      const {types,plan,list,plots,edges,network}=view({type:building,target:{plot,edge}})
      const name=k=>inputs.buildings.find(b=>b.id===k).name
      const menu=select('building',types.map(k=>[k,name(k)+' · '+(c.buildings[k]??0)+' 级']))
      menu.value=building
      menu.onchange=()=>{building=menu.value;plot=edge=undefined;render()}
      if(plots.length){
        const pick=select('plot',plots.map(p=>[p.key,p.key+' · 潜力 '+p.value+' '+p.reason]))
        pick.value=plan.plot??plots[0].key
        pick.onchange=()=>{plot=pick.value;render()}
      }
      if(edges.length){
        line('路网版本 '+network.version+' · 按每 10 格分段计费')
        const pick=select('road-work',edges.map(r=>[r.id,(r.fresh?'新建 · ':'')+label(r.target)+' · '+r.length+' 格 · 运力 '+r.capacity+' '+r.reason]))
        pick.value=plan.road?.id??''
        pick.onchange=()=>{edge=pick.value;render()}
        const saved=network.edges[pick.value]
        if(saved)action('road-control',saved.closed?'恢复通行':'封路检修',()=>send('RoadControl',{city,edge:saved.id,closed:!saved.closed}))
      }
      const target={plot:plan.plot,edge:plan.road?.id??null}
      let townName,townSite
      if(plan.town){
        line('建成时从母城迁入 6,000 人，预留 1 粮开仓，需一处供水配额。')
        townName=node('input','','town-name')
        townName.value=plan.town.name;townName.maxLength=24
        townSite=select('town-site',plan.town.sites.map(key=>[key,'沿路地块 '+key]))
      }
      const cost=plan.cost
      line('升至 '+(plan.level+1)+' 级 · 至少 '+plan.turns+' 回合 · 月末分配工时')
      line('资金 '+money(cost.cash)+' · 钢 '+cost.steel+' · 木 '+cost.timber+' · 锁工 '+cost.labor+' · 工时 '+cost.ip)
      line(plan.reasons.join('、')||'本地仓库备料，施工后取消回收已用钢木的 30%。')
      action('construct','预留并开工',()=>{
        if(townName){target.name=townName.value;target.site=townSite.value}
        send('Build',{city,type:building,target})
      },!!plan.reasons.length)
      for(const p of list){
        line(p.id+' · '+name(p.type)+' · '+p.status+' '+(p.wait??'')+' · 工时 '+p.spent/1e6+' / '+p.cost.ip)
        if(p.usedCredit)line('其中工业额度抵扣 '+p.usedCredit/1e6)
        if(p.ended)continue
        const pause=p.status==='施工'
        action('pause-'+p.id,pause?'暂停':'复工',()=>send(pause?'PauseBuild':'ResumeBuild',{id:p.id}))
        action('cancel-'+p.id,'取消工程',()=>send('CancelBuild',{id:p.id}))
      }
    }
    if(mode.value==='produce'){
      line('每月先精炼、冶炼，再分配加工工时。每层每月最多一批。')
      const names={...a.resources,ip:'工时',repair:'维修',rp:'科研',cash:'资金'}
      const amounts=(data,unit=1)=>Object.entries(data).map(([k,v])=>names[k]+v/unit).join(' ')
      const boxes=inputs.recipes.map(r=>{
        const row=node('label','')
        const input=document.createElement('input')
        input.type='checkbox';input.value=r.id;input.id=r.id;input.checked=!!c.plan?.includes(r.id)
        row.append(input,r.name+' × '+(c.buildings[r.facility]??0)+' · '+r.workers+' 人')
        const info=document.createElement('small')
        info.textContent=amounts(r.input)+' → '+amounts(r.output)
        row.append(info)
        return input
      })
      action('plan','确认月排产',()=>send('Produce',{city,lines:boxes.filter(i=>i.checked).map(i=>i.value)}))
      if(c.factory){
        line('累计科研工作量 '+c.researchWork/1e6+'　维修量 '+c.repairWork/1e6)
        line('上月剩余工时 · 民用 '+c.factory.civil/1e6+'　军用 '+c.factory.military/1e6)
        for(const r of c.factory.lines)line(inputs.recipes.find(x=>x.id===r.id).name+' · '+r.reason+' · '+r.rate/1e6+' 批 '+amounts(r.input,1e6)+' → '+amounts(r.output,1e6))
      }
    }
    if(mode.value==='gather'){
      line('感染压力 '+c.infectionStress+'　连续缺粮 '+c.hungry+' 月')
      if(c.harvest){
        const h=c.harvest
        line('上月产出 '+Object.entries(h.out).map(([k,n])=>a.resources[k]+n).join(' · '))
        line('口粮 '+h.used+' / '+h.need+'　诊疗 '+h.treated+' 人　净化 '+h.mitigation+'　待入库 '+Object.values(c.queue).reduce((n,x)=>n+x,0))
      }
      line('木材、铁矿、源石分配比例（%）')
      const shares=c.allocation.map((v,i)=>number('share-'+i,v))
      const clinic=select('clinic',[[0,'停诊'],[1,'启用诊所 · 每 500 人耗 1 医疗物资和 1 能源']])
      clinic.value=c.clinic?'1':'0'
      action('gather-save','确认排班',()=>send('Gather',{city,allocation:shares.map(i=>i.valueAsNumber),clinic:clinic.value==='1'}))
    }
    if(mode.value==='people'){
      const {options}=view()
      line('住房 '+c.population+' / '+c.housing+'　月内已迁出 '+c.departed+' / '+Math.floor(c.monthPopulation/100))
      if(c.lastGrowth)line('上月自然增量 '+c.lastGrowth.delta+'　上期缺粮 '+c.shortage/100+'%')
      const dest=select('migrant-target',options.map(t=>[t.id,label(t.id)+' · '+(t.reason||t.rounds+' 回合 · 住房余 '+t.space+' · 工资 '+t.wage+' · 污染 '+t.pollution),t.reason]))
      const count=number('migrant-count',100)
      action('depart','迁出并预留住房',()=>send('Migrate',{city,target:dest.value,count:count.valueAsNumber}),!options.some(t=>!t.reason))
      for(const m of a.migrations.slice().reverse()){
        line(m.id+' · '+label(m.redirectFrom??m.city)+' → '+label(m.target)+' · '+m.count+' 人 · '+(m.receipt?'第 '+m.receipt+' 回合已安置':m.wait||'剩 '+m.left+' 回合'))
        if(!m.receipt&&!m.left)action('settle-'+m.id,'确认安置',()=>send('Settle',{batch:m.id}))
      }
    }
  }
  mode.onchange=render
  section.ontoggle=render
  section.open=false
  mode.value='people'
  return (accounts,row)=>{
    if(c?.id!==row.id){
      plot=edge=undefined
      choices.group=choices.role=choices.officer=undefined
    }
    a=accounts;c=row
    section.hidden=!c.workforce
    render()
  }
}
