import {options,candidates} from './relocation.mjs'
import {maritime} from './sea.mjs'
import network from './content/v7/network.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {cityAt,type Scenario} from './scenario'
import {canInspect,type Orders,type Order} from './warehouse.mjs'

const el=(id:string)=>document.getElementById(id)!
const button=(id:string)=>el(id) as HTMLButtonElement
const select=(id:string)=>el(id) as HTMLSelectElement
const reasons:Record<string,string>={
  NO_SEA:'收发站之间没有直航',SEA_LOCKED:'航路未获许可，请查看下方航路条件',PORT_CLOSED:'港口已关闭',
  NO_RAIL:'本路线没有可用轨道，请改用公路',CAPACITY:'替代路线运力不足',
  NO_STOCK:'可用库存不足',NO_PATH:'没有可用路线',NO_RIGHT:'缺少调拨或过境许可',
  CORRUPT:'请检查数量与收发站',STALE:'状态已变化，请重新确认',LOCKED:'本回合已锁定',
  PREREQUISITE:'尚未满足条件或已经办理'
}
const labels:Record<string,string>={reserved:'已预留',cancelled:'已撤销',waiting:'待接驳',moving:'在途',paused:'已暂停',arrived:'待签收',received:'已签收'}
export function freightPanel(scene:Scenario,orders:Orders,commit:()=>void){
  const panel=el('freight') as HTMLDialogElement
  const source=select('origin'),target=select('destination')
  const cargo=select('cargo')
  const mode=select('mode')
  mode.value='road'
  const railCount=network[scene.map].roads.filter(r=>r.rail>0).length
  el('mode-note').textContent='既有铁路 '+railCount+' 段 · 铺轨需'+network.rail.requires.map(t=>t.name).join('、')+'及施工许可'
  cargo.value='supply'
  const quantity=el('units') as HTMLInputElement
  const note=el('freight-note')
  const name=(id:string)=>cityAt(scene.map,id)?.name??orders.towns().find(t=>t.id===id)?.name??id
  const maritimePanel=el('sea-info')
  maritimePanel.hidden=scene.map!==1096
  const ports=maritime(scene.map,1,scene.actor).routes.flatMap(r=>r.ports)
  const sites=atlas[scene.map].cities.filter(t=>(t.isCity||ports.includes(t.id))&&canInspect(scene,t))
  function showChart(turn:number){
    const chart=maritime(scene.map,turn,scene.actor,orders.network())
    const box=el('sea-list')
    box.replaceChildren()
    for(const entry of [...chart.routes,...chart.layers]){
      const row=document.createElement('p')
      const title='ports' in entry?entry.ports.map(name).join(' ↔ ')+' · '+entry.days+' 天':entry.via.map(name).join('、')+' · '+entry.scope
      row.textContent=title+' · '+(entry.missing.length?entry.missing.join('、'):'已开放')
      box.append(row)
    }
  }
  for(const box of [source,target])box.replaceChildren(...sites.map(t=>new Option(t.name,t.id)))
  source.value=orders.view().account
  target.value=sites.find(t=>t.id!==source.value)?.id??source.value
  quantity.value='1'
  function submit(request:Order){
    const result=orders.submit(request)
    if(result.accepted)commit()
    note.textContent=result.accepted?'已办理 · 回执 '+result.receipt.revision:reasons[result.reason]??result.reason
    render()
  }
  function action(parent:HTMLElement,label:string,kind:string,body:object){
    const b=document.createElement('button')
    const r=orders.operation(kind,body)
    b.textContent=label
    b.dataset.action=kind
    b.onclick=()=>submit(r)
    parent.append(b)
  }
  const address=select('address')
  address.value='mobile'
  const via=select('via-gate')
  let activePreview:Record<string,unknown>|null=null
  const mapPreviewBtn=button('freight-map')
  const emitPreview=(focus:boolean)=>{
    document.dispatchEvent(new CustomEvent('freight-preview',{detail:activePreview?{...activePreview,focus}:null}))
  }
  via.onchange=address.onchange=preview
  function preview(){
    const mobileTarget=options(scene.map).includes(target.value)
    el('binding').hidden=!mobileTarget
    const selectable=mode.value==='road'&&cargo.value!=='supply'&&via.options.length>1
    el('gate-stop').hidden=!selectable
    const body={...(selectable&&via.value?{via:via.value}:{}),address:mobileTarget?address.value:'mobile',mode:mode.value,cargo:cargo.value,source:source.value,target:target.value,quantity:quantity.valueAsNumber}
    const plan=orders.preview(body) as ReturnType<Orders['preview']> & {
      segments?:{roadId:string,from:string,to:string,length:number,capacity:number,rail:boolean,closed:boolean,path:number[][]}[],
      path?:number[][]
    }
    const send=button('send')
    send.disabled=!plan.ok||orders.view().locked
    const request=orders.operation('Send',body)
    send.onclick=()=>submit(request)
    const stock=orders.inventory(source.value)
    const siteCoord=(id:string)=>{
      const m=orders.motion(id)
      if(m?.position)return m.position
      const t=cityAt(scene.map,id)??orders.towns().find(x=>x.id===id)
      return t?[t.col,t.row]:null
    }
    const waypointIds=[source.value,...(selectable&&via.value?[via.value]:[]),target.value]
    const waypoints=waypointIds.map(id=>{
      const pos=siteCoord(id)
      return pos?{id,name:name(id),col:pos[0],row:pos[1]}:null
    }).filter((x):x is {id:string,name:string,col:number,row:number}=>!!x)
    if(plan.ok){
      const segs=(plan.segments??[]).map(s=>({...s,fromName:name(s.from),toName:name(s.to)}))
      const path=plan.path?.length?plan.path:waypoints.map(w=>[w.col,w.row])
      const summary=name(source.value)+' → '+name(target.value)+' · '+plan.distance+' 格 · 至少 '+plan.rounds+' 回合'
      activePreview={
        title:summary,
        summary,
        mode:mode.value,
        distance:plan.distance,
        rounds:plan.rounds,
        parts:plan.parts,
        blocked:segs.some(s=>s.closed),
        reason:'',
        waypoints,
        segments:segs,
        path
      }
      el('trip').textContent='在库 '+(stock?.[cargo.value]??0)+' · '+
        (plan.purpose?plan.purpose+' · ':'')+(plan.days?plan.days+' 天 · ':'')+plan.distance+' 格'+(plan.railTiles?' · 其中铁路 '+plan.railTiles+' 格，含装卸':'')+' · 至少 '+plan.rounds+' 回合 · 运力 '+plan.capacity+' · 分批 '+plan.parts.join(' / ')+(segs.length>1?' · 经 '+segs.length+' 段':'')
    }else{
      const reasonText=reasons[plan.reason]??plan.reason
      activePreview=waypoints.length>=2?{
        title:name(source.value)+' → '+name(target.value)+' · 受阻',
        summary:name(source.value)+' → '+name(target.value)+' · '+reasonText,
        mode:mode.value,
        distance:0,
        rounds:0,
        parts:[],
        blocked:true,
        reason:reasonText,
        waypoints,
        segments:[],
        path:waypoints.map(w=>[w.col,w.row])
      }:null
      el('trip').textContent='在库 '+(stock?.[cargo.value]??0)+' · '+reasonText
    }
    mapPreviewBtn.disabled=!activePreview
    if(panel.open)emitPreview(false)
  }
  mapPreviewBtn.onclick=()=>{
    if(!activePreview)return
    emitPreview(true)
    panel.close()
  }
  const mobile=select('mobile')
  const people=el('people') as HTMLInputElement
  const movable=options(scene.map).filter((id:string)=>cityAt(scene.map,id)?.legal===scene.actor)
  mobile.replaceChildren(...movable.map((id:string)=>new Option(name(id),id)))
  el('relocate').hidden=!movable.length
  people.value='100'
  function showMove(){
    const city=mobile.value
    if(!city)return
    const body={city,station:select('dock').value,percent:people.valueAsNumber}
    const plan=el('move-plan'),actions=el('move-actions')
    const m=orders.motion(city)
    actions.replaceChildren()
    el('move-input').hidden=!!m
    if(!m){
      const q=orders.moveQuote(body)
      if(!q.ok){plan.textContent=reasons[q.reason]??q.reason;return}
      plan.textContent='经'+name(q.via)+' → '+q.stop.join(',')+' · '+q.length+' 格 · '+q.rounds+' 回合。能源 '+q.fuel+'（启动 '+q.load+'），可用 '+q.available+'。随行 '+q.population+' 人，留守 '+q.left+' 人。固定仓站留在旧址，启动后不可取消。'
      if(q.available>=q.fuel)action(actions,'开始准备','Move',body)
      else plan.textContent+=' 能源不足。'
      return
    }
    const phases:Record<string,string>={preparing:'准备',driving:'行驶',docking:'接驳',docked:'已接驳'}
    plan.textContent=phases[m.phase]+(m.remaining?' · 余 '+m.remaining+' 回合':'')+' · '+m.pathIndex+' / '+m.length+' 格 · '+m.position.join(',')+
      ' · 已耗 '+m.spent+' 能源 · 在库 '+m.energy+' · 随行 '+m.manifest.population+' 人 · 留守 '+m.old.population+' 人 · '+(m.link?'连接 '+name(m.link):'仓站待重联')+' '+m.wait
    if(m.phase!=='preparing')plan.textContent+=' · 旧址库存 '+Object.values(m.oldStock).reduce((a,b)=>a+b,0)
    if(m.phase==='preparing')action(actions,'取消准备','CancelMove',{city})
  }
  const dock=select('dock')
  el('dock-pick').hidden=scene.map!==1096
  function chooseDock(){
    const ids=[...new Set<string>([...candidates(scene.map,mobile.value),...Object.keys(orders.network().stations)])]
    dock.replaceChildren(...ids.map((id:string)=>new Option(name(id),id)))
    showMove()
  }
  mobile.onchange=chooseDock
  dock.onchange=people.oninput=showMove
  chooseDock()
  function render(){
    const view=orders.freight()
    const {locked,pending}=orders.view()
    const sky=orders.weather()
    el('road-alert').textContent=sky.events.map(e=>e.name+' · '+e.kind+' · 第 '+e.start+'–'+e.end+' 回合'+(e.road?' · '+e.road+' 受阻':'')).join(' / ')
    showChart(view.turn)
    showMove()
    el('freight-summary').textContent='第 '+view.turn+' 回合 · 在途 '+view.inTransit+' · 累计签收 '+view.received
    const holds=el('holds'),list=el('dispatches')
    list.replaceChildren()
    holds.replaceChildren()
    for(const hold of view.held)action(holds,'发运已锁定的 '+hold.quantity+' 份军需','Dispatch',{commandId:hold.commandId})
    for(const item of view.shipments.slice().reverse()){
      const row=document.createElement('article')
      row.dataset.id=item.shipmentId
      const title=document.createElement('strong')
      const names:Record<string,string>={food:'民粮',energy:'能源',supply:'军需',med:'药品',ore:'矿石'}
      title.textContent=name(item.source)+' → '+name(item.target)+' · '+(names[item.cargo]??item.cargo)+' '+item.quantity+' 份'
      const status=document.createElement('div')
      status.textContent=item.shipmentId+' · '+(labels[item.status]??'全损')+' · '+item.pathIndex+' / '+item.distance+' 格 '+item.wait+(item.totalTravel>item.pathIndex?' · 累计 '+item.totalTravel+' 格':'')
      if(item.via)status.textContent+=' · 经 '+item.via+(item.expedited?' · 已提速':'')
      if(item.position)status.textContent+=' · 位置 '+item.position.join(',')
      if(item.address==='site')status.textContent+=' · 旧址'
      else if(item.station!==item.target)status.textContent+=' · 接驳 '+name(item.station)
      if(item.mode==='sea')status.textContent+=' · 余 '+item.daysLeft+' 天'
      if(item.mode==='rail')status.textContent+=' · '+(item.stage==='loaded'?'已装车':item.stage==='unload'?'待卸车':'已卸车或公路接驳')
      row.append(title,status)
      const ref={shipmentId:item.shipmentId}
      list.append(row)
      if(item.trade){title.textContent=name(item.source)+' → '+name(item.target)+' · 贸易 '+item.trade+' · '+item.quantity+' 份，前往城市账本签收';continue}
      if(locked)continue
      if(item.status==='moving')action(row,'暂停','Pause',ref)
      if(item.status==='paused')action(row,'续行','Resume',ref)
      if(item.mode!=='sea'&&['moving','paused'].includes(item.status))action(row,'改道','Reroute',ref)
      if(item.status==='arrived')action(row,'签收','Receive',ref)
    }
    preview()
    if(locked&&!note.textContent)note.textContent='本回合已锁定，下一回合可操作运单。'
    button('freight-next').disabled=!!pending
  }
  mode.onchange=cargo.onchange=source.onchange=target.onchange=quantity.oninput=preview
  button('freight-open').onclick=()=>{
    via.replaceChildren(new Option('自动选路',''),...(orders.freight().civilGates??[]).map(k=>new Option(k==='BOL01'?'双区核税 · 多索雷斯与拉乌尼达':k==='SIR02'?'双城传唤 · 随车护送证人':name(k)+' · '+k,k)))
    for(const t of orders.towns())for(const box of [source,target]){
      if(!Array.from(box.options).some(o=>o.value===t.id))box.add(new Option(t.name,t.id))
    }
    ;(el('stock-panel') as HTMLDialogElement).close()
    note.textContent=orders.view().pending?'请先在军需仓锁定或撤回预留':''
    render()
    panel.showModal()
  }
  button('freight-next').onclick=()=>{button('advance').click();note.textContent='';render()}
  panel.addEventListener('cancel',()=>{
    document.dispatchEvent(new CustomEvent('freight-preview',{detail:null}))
  })
  button('freight-close').onclick=()=>{
    document.dispatchEvent(new CustomEvent('freight-preview',{detail:null}))
    panel.close()
  }
}
